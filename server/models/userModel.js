// Modelo de la tabla users. Solo acceso a datos: aquí no hay reglas de negocio (validar,
// bloquear, decidir permisos); eso vive en services/. Convierte cada fila a un objeto con
// nombres en camelCase, GUID en minúsculas y números como números, para que el resto del
// código no dependa de los nombres de columna ni de cómo los devuelve cada gestor.

import { randomUUID } from 'node:crypto'
import { query } from '../db/connection.js'
import { guid, num } from './helpers.js'

function toUser(row) {
  if (!row) return null
  return {
    id: guid(row.id),
    intId: num(row.int_id), // id entero (consecutivo)
    username: row.username,
    email: row.email ?? null,
    displayName: row.display_name ?? null, // "Nombres Apellidos"
    firstName: row.first_name ?? null,
    lastName: row.last_name ?? null,
    normalizedName: row.normalized_name ?? '', // nombres y apellidos sin acentos y en minúsculas
    passwordHash: row.password_hash,
    roleId: guid(row.role_id),
    role: row.role ?? undefined, // nombre del rol, solo en las consultas que hacen JOIN
    isActive: Boolean(row.is_active),
    failedAttempts: num(row.failed_attempts) ?? 0,
    lockedUntil: num(row.locked_until),
    lastLoginAt: num(row.last_login_at),
    emailVerifiedAt: num(row.email_verified_at), // null = correo sin confirmar
    approvedAt: num(row.approved_at), // null = solicitud pendiente (o rechazada)
    rejectedAt: num(row.rejected_at), // solicitud rechazada: cuándo
    reviewedBy: guid(row.reviewed_by), // quién aprobó o rechazó la solicitud
    createdAt: row.created_at ? new Date(row.created_at).getTime() : null, // cuándo se creó (o pidió) la cuenta
    recoveryHash: row.recovery_hash ?? null, // null = aún no tiene código de recuperación
    isDeleted: Boolean(row.is_deleted), // eliminación lógica: no entra y no aparece en las listas
    deletedAt: num(row.deleted_at), // cuándo se eliminó (null si no está eliminada)
    licenseUntil: num(row.license_until), // null = sin vencimiento
    dailyLimit: num(row.daily_limit), // null = sin límite de consultas
    roleIsSystem: Boolean(row.role_is_system), // rol admin: sin vencimiento ni límite
  }
}

const COLUMNS =
  'u.id, u.int_id, u.username, u.email, u.display_name, u.first_name, u.last_name, u.normalized_name, u.password_hash, u.role_id, u.is_active, u.failed_attempts, u.locked_until, u.last_login_at, u.email_verified_at, u.approved_at, u.rejected_at, u.reviewed_by, u.created_at, u.recovery_hash, u.is_deleted, u.deleted_at, u.license_until, u.daily_limit'
const WITH_ROLE = `SELECT ${COLUMNS}, r.name AS role, r.is_system AS role_is_system FROM users u JOIN roles r ON r.id = u.role_id`

export async function findById(id) {
  const [row] = await query(`${WITH_ROLE} WHERE u.id = ?`, [id])
  return toUser(row)
}

export async function findByUsername(username) {
  const [row] = await query(`${WITH_ROLE} WHERE u.username = ?`, [username])
  return toUser(row)
}

export async function findByEmail(email) {
  const [row] = await query(`${WITH_ROLE} WHERE u.email = ?`, [email])
  return toUser(row)
}

export async function list() {
  return (await query(`${WITH_ROLE} ORDER BY u.username`)).map(toUser)
}

// Usuarios activos y aprobados con un permiso y correo confirmado (p. ej. a quién avisar de
// un registro nuevo).
export async function listWithPermission(code) {
  const rows = await query(
    `${WITH_ROLE}
       JOIN role_permissions rp ON rp.role_id = u.role_id
       JOIN permissions p ON p.id = rp.permission_id
      WHERE p.code = ? AND u.is_active = 1 AND u.is_deleted = 0 AND u.approved_at IS NOT NULL AND u.email IS NOT NULL AND u.email_verified_at IS NOT NULL`,
    [code],
  )
  return rows.map(toUser)
}

export async function countByRole(roleId) {
  const [row] = await query('SELECT COUNT(*) AS n FROM users WHERE role_id = ?', [roleId])
  return Number(row.n)
}

// approvedAt / emailVerifiedAt: null para un registro desde la página (queda pendiente).
// displayName y normalizedName los calcula el servicio a partir de los nombres (validNames).
export async function create({
  username,
  email = null,
  firstName,
  lastName = null,
  displayName,
  normalizedName,
  passwordHash,
  roleId,
  approvedAt = null,
  emailVerifiedAt = null,
  licenseUntil = null,
  dailyLimit = null,
}) {
  const id = randomUUID()
  await query(
    'INSERT INTO users (id, username, email, first_name, last_name, display_name, normalized_name, password_hash, role_id, approved_at, email_verified_at, license_until, daily_limit) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)',
    [id, username, email, firstName, lastName, displayName, normalizedName, passwordHash, roleId, approvedAt, emailVerifiedAt, licenseUntil, dailyLimit],
  )
  return id
}

export const setNames = (id, { firstName, lastName, displayName, normalizedName }) =>
  query('UPDATE users SET first_name = ?, last_name = ?, display_name = ?, normalized_name = ? WHERE id = ?', [firstName, lastName, displayName, normalizedName, id])

export const setLicense = (id, licenseUntil) => query('UPDATE users SET license_until = ? WHERE id = ?', [licenseUntil, id])
export const setDailyLimit = (id, dailyLimit) => query('UPDATE users SET daily_limit = ? WHERE id = ?', [dailyLimit, id])

// verifiedAt: cuándo se dio por bueno el correo (null si hay que confirmarlo).
export const setEmail = (id, email, verifiedAt = null) => query('UPDATE users SET email = ?, email_verified_at = ? WHERE id = ?', [email, verifiedAt, id])
export const markEmailVerified = (id, at) => query('UPDATE users SET email_verified_at = ? WHERE id = ?', [at, id])
// Revisión de una solicitud. Aprobar también borra un rechazo anterior (se puede aprobar después).
export const approve = (id, at, reviewerId = null) => query('UPDATE users SET approved_at = ?, rejected_at = NULL, reviewed_by = ? WHERE id = ?', [at, reviewerId, id])
export const reject = (id, at, reviewerId = null) => query('UPDATE users SET rejected_at = ?, reviewed_by = ? WHERE id = ?', [at, reviewerId, id])

// Solicitudes que esperan revisión (para el tope y el aviso del panel).
export async function countPending() {
  const [row] = await query('SELECT COUNT(*) AS n FROM users WHERE approved_at IS NULL AND rejected_at IS NULL AND is_deleted = 0')
  return Number(row.n)
}
export const remove = (id) => query('DELETE FROM users WHERE id = ?', [id])
// Eliminación lógica: at = cuándo, o null para restaurarla. is_deleted y deleted_at van juntos.
export const setDeleted = (id, at) => query('UPDATE users SET is_deleted = ?, deleted_at = ? WHERE id = ?', [at == null ? 0 : 1, at, id])
export const setUsername = (id, username) => query('UPDATE users SET username = ? WHERE id = ?', [username, id])
export const setRole = (id, roleId) => query('UPDATE users SET role_id = ? WHERE id = ?', [roleId, id])
export const setActive = (id, active) => query('UPDATE users SET is_active = ? WHERE id = ?', [active ? 1 : 0, id])

// Contraseña nueva: también limpia el bloqueo por intentos fallidos.
export const setPassword = (id, passwordHash) =>
  query('UPDATE users SET password_hash = ?, failed_attempts = 0, locked_until = NULL WHERE id = ?', [passwordHash, id])

// Código de recuperación nuevo (su hash), o null para quitarlo.
export const setRecoveryHash = (id, hash) => query('UPDATE users SET recovery_hash = ? WHERE id = ?', [hash, id])

// Gasta el código solo si sigue siendo el mismo; .affected = 0 si otra petición lo usó antes.
export const consumeRecoveryHash = (id, hash) => query('UPDATE users SET recovery_hash = NULL WHERE id = ? AND recovery_hash = ?', [id, hash])

export const unlock = (id) => query('UPDATE users SET failed_attempts = 0, locked_until = NULL WHERE id = ?', [id])

// Un intento fallido más, sumado en la base (dos intentos al mismo tiempo cuentan dos). Al llegar a
// `max` se bloquea hasta `lockUntil` y el contador vuelve a 0. Devuelve true si quedó bloqueada.
export async function recordFailedLogin(id, max, lockUntil) {
  await query('UPDATE users SET failed_attempts = failed_attempts + 1 WHERE id = ?', [id])
  const { affected } = await query('UPDATE users SET failed_attempts = 0, locked_until = ? WHERE id = ? AND failed_attempts >= ?', [lockUntil, id, max])
  return affected > 0
}

export const recordLogin = (id, at, passwordHash) =>
  query('UPDATE users SET failed_attempts = 0, locked_until = NULL, last_login_at = ?, password_hash = ? WHERE id = ?', [at, passwordHash, id])
