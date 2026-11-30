// Conexión a la base de datos. Funciona con SQL Server o con MySQL; se elige con DB_CLIENT en
// .env (ver .env.example). Solo los modelos (server/models) y la migración deberían usarla.
//
//   DB_CLIENT=mssql → SQL Server. Dos formas de conectarse:
//       · MSSQL_CONNECTION_STRING (cadena ODBC, driver nativo msnodesqlv8). Es la que sirve
//         para LocalDB y para "autenticación de Windows" (Trusted_Connection=yes).
//       · MSSQL_SERVER + MSSQL_USER + MSSQL_PASSWORD (TCP con usuario de SQL, driver tedious).
//   DB_CLIENT=mysql → MySQL / MariaDB con MYSQL_HOST, MYSQL_USER, MYSQL_PASSWORD…
//
// Las consultas se escriben una sola vez con `?` como marcador de parámetro (estilo MySQL);
// para SQL Server se traducen a @arg0, @arg1… Los valores SIEMPRE viajan como parámetros, nunca
// pegados al texto de la consulta: eso es lo que evita la inyección SQL.

import { config } from '../config/index.js'

export const DB_CLIENT = config.db.client
export const DB_NAME = config.db.name

if (!/^\w+$/.test(DB_NAME)) throw new Error(`DB_NAME no válido: "${DB_NAME}" (solo letras, números y _)`)

// query() devuelve las filas; en `.affected` va cuántas filas cambió (INSERT/UPDATE/DELETE).
// Sirve para operaciones de "solo si nadie lo hizo antes", como usar un token una sola vez.
const withAffected = (rows, affected) => Object.defineProperty(rows, 'affected', { value: affected })

const LOCALDB ='Driver={ODBC Driver 17 for SQL Server};Server=(localdb)\\MSSQLLocalDB;Trusted_Connection=yes;'

// Cambia (o agrega) "Database=…" en una cadena ODBC.
function withDatabase(connectionString, database) {
  const parts = connectionString.split(';').filter((p) => p.trim() && !/^\s*(database|initial catalog)\s*=/i.test(p))
  return [...parts, `Database=${database}`].join(';') + ';'
}

async function connectMssql(database) {
  const cs = process.env.MSSQL_CONNECTION_STRING || (process.env.MSSQL_SERVER ? '' : LOCALDB)
  let sql, pool
  if (cs) {
    // El driver nativo es opcional (solo Windows): se carga únicamente si hace falta.
    sql = (await import('mssql/msnodesqlv8.js')).default
    pool = new sql.ConnectionPool({ connectionString: withDatabase(cs, database) })
  } else {
    sql = (await import('mssql')).default
    pool = new sql.ConnectionPool({
      server: process.env.MSSQL_SERVER,
      port: Number(process.env.MSSQL_PORT ?? 1433),
      user: process.env.MSSQL_USER,
      password: process.env.MSSQL_PASSWORD,
      database,
      options: {
        encrypt: process.env.MSSQL_ENCRYPT !== 'false',
        trustServerCertificate: process.env.MSSQL_TRUST_CERT === 'true',
      },
    })
  }
  await pool.connect()

  return {
    client: 'mssql',
    async query(text, params = []) {
      const request = pool.request()
      params.forEach((value, i) => {
        // Las fechas se guardan como milisegundos (BIGINT); sin tipo explícito mssql los
        // mandaría como INT de 32 bits y se desbordarían.
        if (Number.isInteger(value) && Math.abs(value) > 2 ** 31 - 1) request.input(`arg${i}`, sql.BigInt, value)
        else request.input(`arg${i}`, value)
      })
      let i = 0
      const result = await request.query(text.replace(/\?/g, () => `@arg${i++}`))
      return withAffected(result.recordset ?? [], (result.rowsAffected ?? []).reduce((a, b) => a + b, 0))
    },
    // Lote de T-SQL tal cual (para crear tablas). No acepta parámetros.
    batch: (text) => pool.request().batch(text),
    close: () => pool.close(),
  }
}

async function connectMysql(database) {
  const mysql = (await import('mysql2/promise')).default
  const pool = mysql.createPool({
    host: process.env.MYSQL_HOST ?? 'localhost',
    port: Number(process.env.MYSQL_PORT ?? 3306),
    user: process.env.MYSQL_USER ?? 'root',
    password: process.env.MYSQL_PASSWORD ?? '',
    database: database || undefined,
    connectionLimit: 5,
    supportBigNumbers: true,
    charset: 'utf8mb4',
  })
  await pool.query('SELECT 1')

  return {
    client: 'mysql',
    async query(text, params = []) {
      const [rows] = await pool.execute(text, params)
      return Array.isArray(rows) ? withAffected(rows, rows.length) : withAffected([], rows.affectedRows ?? 0)
    },
    batch: (text) => pool.query(text),
    close: () => pool.end(),
  }
}

// Abre una conexión nueva. `database` permite conectarse a otra base (p. ej. master al crearla).
export function connect(database = DB_NAME) {
  if (DB_CLIENT === 'mssql') return connectMssql(database)
  if (DB_CLIENT === 'mysql') return connectMysql(database)
  throw new Error(`DB_CLIENT debe ser "mssql" o "mysql" (vale "${DB_CLIENT}")`)
}

// Conexión compartida del servidor: se abre la primera vez que se necesita y se reintenta
// si falla (por ejemplo, si la base aún no estaba encendida).
let shared = null
export function getDb() {
  shared ??= connect().catch((e) => {
    shared = null
    throw e
  })
  return shared
}

// Atajo que usan los modelos: consulta parametrizada sobre la conexión compartida.
export const query = async (text, params) => (await getDb()).query(text, params)

// Cierra la conexión compartida (la CLI lo llama al terminar para que el proceso salga).
export async function closeDb() {
  if (!shared) return
  const db = await shared.catch(() => null)
  shared = null
  await db?.close()
}
