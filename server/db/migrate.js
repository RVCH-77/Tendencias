// Crea la base de datos (si no existe), las tablas del inicio de sesión y da de alta el
// catálogo de permisos y los roles predeterminados (server/config/permissions.js).
//
//   npm run db:init
//
// Usa el gestor y la conexión definidos en .env (DB_CLIENT, …). No borra datos: si las
// tablas ya existen, las deja como están; los permisos nuevos del catálogo se agregan.

import { readFile } from 'node:fs/promises'
import { PERMISSIONS } from '../config/permissions.js'
import * as roleService from '../services/roleService.js'
import { fullName, normalizedName, splitFullName } from '../utils/names.js'
import { DB_CLIENT, DB_NAME, closeDb, connect } from './connection.js'

const schemaFile = new URL(`./schema.${DB_CLIENT}.sql`, import.meta.url)

// Tipo de dato de una columna, o null si no existe (INFORMATION_SCHEMA existe en los dos gestores).
async function columnType(db, table, column) {
  const schema = DB_CLIENT === 'mssql' ? "'dbo'" : 'DATABASE()'
  const [row] = await db.query(`SELECT DATA_TYPE AS type FROM INFORMATION_SCHEMA.COLUMNS WHERE TABLE_SCHEMA = ${schema} AND TABLE_NAME = ? AND COLUMN_NAME = ?`, [table, column])
  return row ? String(row.type).toLowerCase() : null
}

async function indexExists(db, table, name) {
  const [row] =
    DB_CLIENT === 'mssql'
      ? await db.query('SELECT 1 AS x FROM sys.indexes WHERE name = ? AND object_id = OBJECT_ID(?)', [name, `dbo.${table}`])
      : await db.query('SELECT 1 AS x FROM INFORMATION_SCHEMA.STATISTICS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = ? AND INDEX_NAME = ?', [table, name])
  return Boolean(row)
}

// Índices para que las consultas sigan rápidas cuando las tablas crezcan (revisión de rendimiento).
// trend_samples: el índice de sampled_at pasa a llevar position y traffic (el resumen por periodo
// se lee solo del índice); el anterior sobra. Con mucha historia, crearlo tarda unos segundos.
async function ensureIndexes(db) {
  const wanted = [
    ['usage_log', 'ix_usage_log_day', 'usage_log(day, user_id)', null],
    ['trend_topics', 'ix_trend_topics_seen', 'trend_topics(last_seen)', null],
    ['trend_samples', 'ix_trend_samples_cov', 'trend_samples(sampled_at, position, traffic)', 'dbo.trend_samples(sampled_at) INCLUDE (position, traffic)'],
  ]
  let added = 0
  for (const [table, name, mysqlDef, mssqlDef] of wanted) {
    if (await indexExists(db, table, name)) continue
    const def = DB_CLIENT === 'mssql' ? (mssqlDef ?? `dbo.${mysqlDef}`) : mysqlDef
    await db.batch(`CREATE INDEX ${name} ON ${def}`)
    added++
  }
  if (await indexExists(db, 'trend_samples', 'ix_trend_samples_time')) {
    await db.batch(DB_CLIENT === 'mssql' ? 'DROP INDEX ix_trend_samples_time ON dbo.trend_samples' : 'DROP INDEX ix_trend_samples_time ON trend_samples')
  }
  if (added) console.log(`✓ ${added} índice(s) nuevo(s)`)
}

// Columna email (opcional, única) en tablas creadas antes de que existiera, y su índice.
async function ensureEmail(db) {
  if (!(await columnType(db, 'users', 'email'))) {
    await db.batch(DB_CLIENT === 'mssql' ? 'ALTER TABLE dbo.users ADD email NVARCHAR(254) NULL' : 'ALTER TABLE users ADD COLUMN email VARCHAR(254) NULL AFTER username')
    console.log('✓ Columna users.email agregada')
  }
  if (DB_CLIENT === 'mssql') {
    // Filtrado: un UNIQUE normal solo admitiría un usuario sin correo (un solo NULL).
    await db.batch(`IF NOT EXISTS (SELECT 1 FROM sys.indexes WHERE name = N'uq_users_email')
      CREATE UNIQUE INDEX uq_users_email ON dbo.users(email) WHERE email IS NOT NULL`)
  } else {
    const [idx] = await db.query("SELECT 1 AS x FROM INFORMATION_SCHEMA.STATISTICS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'users' AND INDEX_NAME = 'uq_users_email'")
    if (!idx) await db.batch('ALTER TABLE users ADD UNIQUE KEY uq_users_email (email)')
  }
}

// Columna del código de recuperación (sin correo) en tablas creadas antes de que existiera.
// Nadie tiene código todavía: la página se lo pide a cada usuario la próxima vez que entre.
async function ensureRecovery(db) {
  if (await columnType(db, 'users', 'recovery_hash')) return
  await db.batch(DB_CLIENT === 'mssql' ? 'ALTER TABLE dbo.users ADD recovery_hash CHAR(64) NULL' : 'ALTER TABLE users ADD COLUMN recovery_hash CHAR(64) NULL AFTER approved_at')
  console.log('✓ Columna users.recovery_hash agregada')
}

// Columnas de eliminación lógica (is_deleted + deleted_at) en tablas creadas antes de que
// existieran. Las cuentas que ya tenían fecha de eliminación quedan con is_deleted = 1.
async function ensureDeleted(db) {
  if (!(await columnType(db, 'users', 'deleted_at'))) {
    await db.batch(DB_CLIENT === 'mssql' ? 'ALTER TABLE dbo.users ADD deleted_at BIGINT NULL' : 'ALTER TABLE users ADD COLUMN deleted_at BIGINT NULL AFTER recovery_hash')
    console.log('✓ Columna users.deleted_at agregada')
  }
  if (!(await columnType(db, 'users', 'is_deleted'))) {
    await db.batch(
      DB_CLIENT === 'mssql'
        ? 'ALTER TABLE dbo.users ADD is_deleted BIT NOT NULL CONSTRAINT df_users_is_deleted DEFAULT 0'
        : 'ALTER TABLE users ADD COLUMN is_deleted TINYINT(1) NOT NULL DEFAULT 0 AFTER recovery_hash',
    )
    const done = await db.query('UPDATE users SET is_deleted = 1 WHERE deleted_at IS NOT NULL')
    console.log(`✓ Columna users.is_deleted agregada (${done.affected} cuenta(s) eliminada(s) marcadas)`)
  }
}

// Regla para todas las tablas: cada registro lleva `id` (GUID) e `int_id` (entero consecutivo
// que pone la base). Se agregan a las tablas creadas antes de la regla: a las filas que ya había
// se les asigna un GUID y su número. Las llaves que ya tenían (p. ej. el token de una sesión) se
// conservan; id e int_id quedan como únicos.
const ID_TABLES = ['roles', 'permissions', 'role_permissions', 'users', 'sessions', 'auth_tokens', 'login_log', 'usage_log', 'saved_queries', 'trend_samples', 'trend_topics', 'topic_categories']

async function ensureIds(db) {
  for (const t of ID_TABLES) {
    if (!(await columnType(db, t, 'id'))) {
      if (DB_CLIENT === 'mssql') {
        await db.batch(`ALTER TABLE dbo.${t} ADD id UNIQUEIDENTIFIER NOT NULL CONSTRAINT df_${t}_id DEFAULT NEWID() CONSTRAINT uq_${t}_id UNIQUE`)
      } else {
        await db.batch(`ALTER TABLE ${t} ADD COLUMN id CHAR(36) NULL FIRST`)
        await db.batch(`UPDATE ${t} SET id = UUID() WHERE id IS NULL`)
        await db.batch(`ALTER TABLE ${t} MODIFY id CHAR(36) NOT NULL, ADD UNIQUE KEY uq_${t}_id (id)`)
      }
      console.log(`✓ Columna ${t}.id (GUID) agregada`)
    }
    if (!(await columnType(db, t, 'int_id'))) {
      await db.batch(
        DB_CLIENT === 'mssql'
          ? `ALTER TABLE dbo.${t} ADD int_id INT IDENTITY(1,1) NOT NULL CONSTRAINT uq_${t}_int_id UNIQUE`
          : `ALTER TABLE ${t} ADD COLUMN int_id INT NOT NULL AUTO_INCREMENT UNIQUE AFTER id`,
      )
      console.log(`✓ Columna ${t}.int_id (entero) agregada`)
    }
  }
}

// Revisión de solicitudes (rechazada y por quién) en tablas creadas antes de que existiera.
async function ensureReview(db) {
  for (const [column, mssqlType, mysqlType] of [
    ['rejected_at', 'BIGINT', 'BIGINT'],
    ['reviewed_by', 'UNIQUEIDENTIFIER', 'CHAR(36)'],
  ]) {
    if (await columnType(db, 'users', column)) continue
    await db.batch(DB_CLIENT === 'mssql' ? `ALTER TABLE dbo.users ADD ${column} ${mssqlType} NULL` : `ALTER TABLE users ADD COLUMN ${column} ${mysqlType} NULL AFTER approved_at`)
    console.log(`✓ Columna users.${column} agregada`)
  }
}

// Nombres y apellidos por separado, y el texto normalizado para buscar, en tablas creadas antes
// de que existieran.
async function ensureNames(db) {
  for (const [column, size] of [
    ['first_name', 100],
    ['last_name', 100],
    ['normalized_name', 600],
  ]) {
    if (await columnType(db, 'users', column)) continue
    await db.batch(DB_CLIENT === 'mssql' ? `ALTER TABLE dbo.users ADD ${column} NVARCHAR(${size}) NULL` : `ALTER TABLE users ADD COLUMN ${column} VARCHAR(${size}) NULL AFTER display_name`)
    console.log(`✓ Columna users.${column} agregada`)
  }
  if (DB_CLIENT === 'mysql') {
    const [idx] = await db.query("SELECT 1 AS x FROM INFORMATION_SCHEMA.STATISTICS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'users' AND INDEX_NAME = 'ix_users_normalized'")
    if (!idx) await db.batch('ALTER TABLE users ADD KEY ix_users_normalized (normalized_name)')
  }
}

// Llena nombres y apellidos de las cuentas que no los tienen (el "nombre" que tenían, o el
// usuario, se reparte: primera palabra → nombres, resto → apellidos) y deja normalized_name
// como debe ser: solo nombres y apellidos normalizados. Corrige también los que no coinciden.
async function backfillNames(db) {
  const rows = await db.query('SELECT id, username, display_name, first_name, last_name, normalized_name FROM users')
  let split = 0
  let fixed = 0
  for (const r of rows) {
    const names = r.first_name == null ? splitFullName(r.display_name || r.username) : { first: r.first_name, last: r.last_name ?? '' }
    const normalized = normalizedName(names.first, names.last)
    if (r.first_name != null && r.normalized_name === normalized) continue
    if (r.first_name == null) split++
    else fixed++
    await db.query('UPDATE users SET first_name = ?, last_name = ?, display_name = ?, normalized_name = ? WHERE id = ?', [
      names.first,
      names.last || null,
      fullName(names.first, names.last),
      normalized,
      r.id,
    ])
  }
  if (split) console.log(`✓ Nombres y apellidos separados en ${split} cuenta(s): revísalos en el panel`)
  if (fixed) console.log(`✓ Nombre normalizado corregido en ${fixed} cuenta(s)`)
}

// Columnas de licencia y límite diario en tablas creadas antes de que existieran. Las cuentas
// que ya existían quedan sin vencimiento ni límite: el admin se los pone desde el panel.
async function ensureLicense(db) {
  for (const [column, type] of [
    ['license_until', 'BIGINT'],
    ['daily_limit', 'INT'],
  ]) {
    if (await columnType(db, 'users', column)) continue
    await db.batch(DB_CLIENT === 'mssql' ? `ALTER TABLE dbo.users ADD ${column} ${type} NULL` : `ALTER TABLE users ADD COLUMN ${column} ${type} NULL AFTER deleted_at`)
    console.log(`✓ Columna users.${column} agregada`)
  }
}

// Columnas de estado de la cuenta (registro con aprobación) en tablas creadas antes de que
// existieran. Las cuentas que ya existían las creó un admin: quedan aprobadas, y su correo
// (si tienen) se da por verificado. Si no, nadie podría entrar después de migrar.
async function ensureAccountStates(db) {
  const now = Date.now()
  if (!(await columnType(db, 'users', 'email_verified_at'))) {
    await db.batch(DB_CLIENT === 'mssql' ? 'ALTER TABLE dbo.users ADD email_verified_at BIGINT NULL' : 'ALTER TABLE users ADD COLUMN email_verified_at BIGINT NULL')
    await db.query('UPDATE users SET email_verified_at = ? WHERE email IS NOT NULL', [now])
    console.log('✓ Columna users.email_verified_at agregada')
  }
  if (!(await columnType(db, 'users', 'approved_at'))) {
    await db.batch(DB_CLIENT === 'mssql' ? 'ALTER TABLE dbo.users ADD approved_at BIGINT NULL' : 'ALTER TABLE users ADD COLUMN approved_at BIGINT NULL')
    const done = await db.query('UPDATE users SET approved_at = ? WHERE approved_at IS NULL', [now])
    console.log(`✓ Columna users.approved_at agregada (${done.affected} cuenta(s) existente(s) quedan aprobadas)`)
  }
}

async function main() {
  console.log(`Gestor: ${DB_CLIENT} · base de datos: ${DB_NAME}`)

  // 1. La base de datos se crea desde la base del sistema (master en SQL Server, ninguna en MySQL).
  const admin = await connect(DB_CLIENT === 'mssql' ? 'master' : '')
  if (DB_CLIENT === 'mssql') await admin.batch(`IF DB_ID(N'${DB_NAME}') IS NULL CREATE DATABASE [${DB_NAME}]`)
  else await admin.batch(`CREATE DATABASE IF NOT EXISTS \`${DB_NAME}\` CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci`)
  await admin.close()
  console.log('✓ Base de datos lista')

  const db = await connect()

  // 2. Las primeras tablas usaban id numéricos y una columna de texto "role". Ese formato no
  //    se puede convertir en el lugar a GUID + roles: hay que recrearlas.
  const idType = await columnType(db, 'users', 'id')
  if (idType && idType !== 'uniqueidentifier' && idType !== 'char') {
    await db.close()
    throw new Error(
      `La tabla users tiene id de tipo ${idType} (formato anterior). Respáldala si tiene datos, ` +
        'borra las tablas sessions, login_log y users, y vuelve a correr npm run db:init.',
    )
  }

  // 3. Tablas.
  const text = await readFile(schemaFile, 'utf8')
  const statements = (DB_CLIENT === 'mssql' ? text.split(/^\s*GO\s*$/im) : text.split(/;\s*$/m))
    .map((s) => s.trim())
    .filter((s) => s.replace(/--.*$/gm, '').trim())
  // Las columnas nuevas van antes del esquema: auth_tokens y otras tablas dependen de users.
  if (await columnType(db, 'users', 'id')) {
    await ensureEmail(db)
    await ensureAccountStates(db)
    await ensureRecovery(db)
    await ensureDeleted(db)
    await ensureLicense(db)
    await ensureNames(db)
    await ensureReview(db)
  }
  for (const s of statements) await db.batch(s)
  await ensureEmail(db)
  await backfillNames(db)
  await ensureIds(db)
  await ensureIndexes(db)
  console.log('✓ Tablas roles, permissions, role_permissions, users, auth_tokens, sessions, login_log, usage_log, saved_queries, trend_samples, trend_topics y topic_categories listas')

  await db.close()

  // 4. Catálogo de permisos y roles predeterminados (misma regla que usa la CLI de roles).
  await roleService.syncCatalog()
  const roles = await roleService.listRoles()
  console.log(`✓ ${PERMISSIONS.length} permisos · roles: ${roles.map((r) => `${r.name} (${r.permissions.length})`).join(', ')}`)
  await closeDb()
  console.log('\nSiguiente paso: crea tu primer usuario con  npm run user -- add <usuario> --role admin')
}

main().catch((e) => {
  console.error('✗ No se pudo preparar la base de datos:', e.message)
  process.exit(1)
})
