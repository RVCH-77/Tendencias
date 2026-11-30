// Controlador del panel de administración: usuarios, roles y permisos desde la página. Traduce
// HTTP ↔ services/userService.js y roleService.js; las reglas viven allá (las mismas que usa la
// CLI). Los permisos se revisan antes, en routes/index.js:
//
//   GET  /api/admin/users                       usuarios.ver       → { users, roles, canEdit }
//   POST /api/admin/users/create   { username, firstName, lastName, email, role, password, licenseUntil, dailyLimit }
//   POST /api/admin/users/update   { username, newUsername, firstName, lastName, email, role, active, licenseUntil, dailyLimit }
//        licenseUntil: 'AAAA-MM-DD' (vence al final de ese día, hora de México) o '' = sin vencimiento
//        dailyLimit: consultas por día, o '' = sin límite
//   POST /api/admin/users/password { username, password }        (cierra sus sesiones)
//   POST /api/admin/users/unlock   { username }
//   POST /api/admin/users/recovery-code { username }             → { code } (para quien perdió el suyo)
//   POST /api/admin/users/delete   { username }                  (eliminación lógica)
//   POST /api/admin/users/restore  { username }
//        ↑ todas las POST de usuarios: usuarios.administrar. Una cuenta eliminada solo se restaura.
//   GET  /api/admin/requests                    usuarios.ver       → { pending, rejected, roles, defaults, canEdit }
//   GET  /api/admin/requests/count              usuarios.ver       → { pending }
//   POST /api/admin/requests/approve { username, role, licenseUntil, dailyLimit }   usuarios.administrar
//   POST /api/admin/requests/reject  { username }                                   (no borra: la marca)
//   POST /api/admin/requests/delete  { username }                                   (solo rechazadas)
//   GET  /api/admin/roles                       roles.administrar  → { roles, permissions }
//   POST /api/admin/roles/create   { name, description, permissions }
//   POST /api/admin/roles/update   { name, description, permissions }
//   POST /api/admin/roles/delete   { name }

import { config } from '../config/index.js'
import * as accountService from '../services/accountService.js'
import { can } from '../services/authService.js'
import * as roleService from '../services/roleService.js'
import * as usageService from '../services/usageService.js'
import * as userService from '../services/userService.js'
import { badRequest, forbidden } from '../utils/errors.js'
import { readJson, sendJson } from '../utils/http.js'
import { mxDay } from '../utils/mxTime.js'

const str = (value, max = 300) => (typeof value === 'string' ? value.slice(0, max) : '')

async function body(req) {
  try {
    return await readJson(req)
  } catch {
    throw badRequest('Solicitud no válida')
  }
}

// Lo que el panel ve de cada usuario: sin hashes ni tokens. licenseUntil va como 'AAAA-MM-DD'
// (el día en que vence, hora de México), listo para un <input type="date">.
const toAdminUser = (u, actorId, usedToday) => ({
  username: u.username,
  displayName: u.displayName, // "Nombres Apellidos"
  firstName: u.firstName,
  lastName: u.lastName,
  normalizedName: u.normalizedName, // nombres y apellidos sin acentos y en minúsculas (para el buscador)
  email: u.email,
  role: u.role,
  status: userService.accountStatus(u),
  lastLoginAt: u.lastLoginAt,
  hasRecoveryCode: Boolean(u.recoveryHash),
  isDeleted: u.isDeleted,
  deletedAt: u.deletedAt, // cuándo se eliminó
  exempt: u.roleIsSystem, // administrador: sin vencimiento ni límite
  licenseUntil: u.licenseUntil == null ? null : mxDay(u.licenseUntil),
  dailyLimit: u.dailyLimit,
  usedToday: usedToday.get(u.id) ?? 0,
  isSelf: u.id === actorId,
})

// Licencia y límite del cuerpo: '' o null = sin vencimiento / sin límite; ausente = no cambia.
const licenseField = (b) => (typeof b.licenseUntil === 'string' || b.licenseUntil === null ? str(b.licenseUntil ?? '', 10) : undefined)
function limitField(b) {
  if (b.dailyLimit === null || b.dailyLimit === '') return ''
  if (typeof b.dailyLimit === 'number') return b.dailyLimit
  if (typeof b.dailyLimit === 'string') return /^\d+$/.test(b.dailyLimit) ? Number(b.dailyLimit) : b.dailyLimit.slice(0, 20) // lo rechaza validDailyLimit
  return undefined
}

// ---------------------------------------------------------------- usuarios
// Solo cuentas aprobadas: las solicitudes (pendientes o rechazadas) van en su propia pestaña.
export async function listUsers(req, res) {
  const now = Date.now()
  const [users, roles, usedToday] = await Promise.all([userService.list(), roleService.listRoles(), usageService.countsToday(now)])
  const { defaultLicenseDays: days, defaultDailyLimit: limit } = config.accounts
  sendJson(res, 200, {
    users: users.filter((u) => u.approvedAt).map((u) => toAdminUser(u, req.user.id, usedToday)),
    roles: roles.map((r) => ({ name: r.name, description: r.description, isSystem: r.isSystem })),
    canEdit: can(req.user, 'usuarios.administrar'),
    // Lo que propone el formulario "Nuevo usuario".
    defaults: { licenseUntil: days > 0 ? mxDay(now + days * 86_400_000) : null, dailyLimit: limit > 0 ? limit : null },
  })
}

// ---------------------------------------------------------------- quién puede tocar a quién
// usuarios.administrar y roles.administrar sirven para gestionar a los demás, no para volverse
// administrador: si el rol de quien actúa no es el de sistema (admin), no puede dar ese rol, ni
// cambiar nada de una cuenta de administrador, ni darle a un rol permisos que él no tiene, ni
// editar su propio rol. Un administrador puede todo.
const isAdmin = (req) => Boolean(req.user.exempt)

async function guardRole(req, roleName) {
  if (!roleName || isAdmin(req)) return
  if ((await userService.roleByName(roleName)).isSystem) throw forbidden('Solo un administrador puede dar el rol de administrador.')
}

function guardTarget(req, user) {
  if (user.roleIsSystem && !isAdmin(req)) throw forbidden('Solo un administrador puede modificar la cuenta de otro administrador.')
}

function guardPermissions(req, roleName, permissions) {
  if (isAdmin(req)) return
  if (roleName && roleName.toLowerCase() === String(req.user.role).toLowerCase()) throw forbidden('No puedes modificar tu propio rol.')
  const missing = permissions.filter((p) => !req.user.permissions.includes(p))
  if (missing.length) throw forbidden(`No puedes dar permisos que tu rol no tiene: ${missing.join(', ')}`)
}

export async function createUser(req, res) {
  const b = await body(req)
  await guardRole(req, str(b.role, 30))
  const email = str(b.email, 260).trim()
  const data = await userService.createUser({
    username: str(b.username, 60),
    email: email || null,
    role: str(b.role, 30),
    firstName: str(b.firstName, 100),
    lastName: str(b.lastName, 100),
    password: str(b.password, 200),
    licenseUntil: licenseField(b) ?? null,
    dailyLimit: limitField(b) ?? null,
  })
  sendJson(res, 201, { message: `Usuario «${data.username}» creado` })
}

// Aplica solo lo que cambió. Primero se valida lo que puede venir mal escrito (fecha, límite) y
// luego van rol y estado, que pueden rechazarse (propia cuenta, último administrador): así no
// queda un cambio a medias.
export async function updateUser(req, res) {
  const b = await body(req)
  const user = await userService.getEditable(str(b.username, 60))
  guardTarget(req, user)
  if (typeof b.role === 'string') await guardRole(req, str(b.role, 30))
  const { username } = user
  const opts = { actorId: req.user.id }
  const license = licenseField(b)
  const limit = limitField(b)
  const newName = typeof b.newUsername === 'string' ? str(b.newUsername, 60) : undefined
  // Nombres y apellidos van juntos: si llega solo uno, el otro se queda como estaba.
  const names =
    typeof b.firstName === 'string' || typeof b.lastName === 'string'
      ? [typeof b.firstName === 'string' ? str(b.firstName, 100) : user.firstName, typeof b.lastName === 'string' ? str(b.lastName, 100) : user.lastName]
      : undefined
  if (license !== undefined) userService.validLicenseDate(license)
  if (limit !== undefined) userService.validDailyLimit(limit)
  if (names) userService.validNames(...names)
  if (newName !== undefined) await userService.checkRename(username, newName)
  if (typeof b.role === 'string') await userService.setRole(username, str(b.role, 30), opts)
  if (typeof b.active === 'boolean') await userService.setActive(username, b.active, opts)
  if (typeof b.email === 'string') await userService.setEmail(username, str(b.email, 260).trim() || null)
  if (names) await userService.setNames(username, ...names)
  if (license !== undefined) await userService.setLicense(username, license)
  if (limit !== undefined) await userService.setDailyLimit(username, limit)
  if (newName !== undefined) await userService.rename(username, newName) // al final: lo de arriba usa el nombre actual
  sendJson(res, 200, { message: 'Cambios guardados' })
}

export async function setPassword(req, res) {
  const b = await body(req)
  const target = await userService.getEditable(str(b.username, 60))
  guardTarget(req, target)
  await userService.changePassword(target.username, str(b.password, 200))
  sendJson(res, 200, { message: 'Contraseña cambiada' })
}

export async function unlockUser(req, res) {
  const b = await body(req)
  await userService.unlock((await userService.getEditable(str(b.username, 60))).username)
  sendJson(res, 200, { message: 'Cuenta desbloqueada' })
}

// Desde el panel se aprueba aunque no haya confirmado su correo: lo decide un administrador.
// ---------------------------------------------------------------- solicitudes de cuenta
// Lo que el panel ve de una solicitud: quién la pidió, cuándo y (si se revisó) quién y cuándo.
const toRequest = (u, names) => ({
  username: u.username,
  firstName: u.firstName,
  lastName: u.lastName,
  displayName: u.displayName,
  email: u.email,
  status: userService.accountStatus(u), // 'por aprobar' | 'sin confirmar correo' | 'rechazado'
  requestedAt: u.createdAt,
  rejectedAt: u.rejectedAt,
  reviewedBy: u.reviewedBy ? (names.get(u.reviewedBy) ?? null) : null,
})

const isRequest = (u) => !u.approvedAt && !u.isDeleted

export async function listRequests(req, res) {
  const [users, roles] = await Promise.all([userService.list(), roleService.listRoles()])
  const names = new Map(users.map((u) => [u.id, u.displayName || u.username]))
  const requests = users.filter(isRequest).sort((a, b) => (b.createdAt ?? 0) - (a.createdAt ?? 0))
  sendJson(res, 200, {
    pending: requests.filter((u) => !u.rejectedAt).map((u) => toRequest(u, names)),
    rejected: requests.filter((u) => u.rejectedAt).map((u) => toRequest(u, names)),
    roles: roles.map((r) => ({ name: r.name, description: r.description, isSystem: r.isSystem })),
    defaults: accountService.defaultAccess(),
    canEdit: can(req.user, 'usuarios.administrar'),
  })
}

// Cuántas esperan revisión (el aviso del menú y de la pestaña).
export async function countRequests(req, res) {
  sendJson(res, 200, { pending: (await userService.list()).filter((u) => isRequest(u) && !u.rejectedAt).length })
}

// { username, role, licenseUntil, dailyLimit }: con qué rol y licencia entra.
export async function approveRequest(req, res) {
  const b = await body(req)
  await guardRole(req, str(b.role, 30))
  const { user, role } = await accountService.approve(
    str(b.username, 60),
    { role: str(b.role, 30) || undefined, licenseUntil: licenseField(b), dailyLimit: limitField(b) },
    { actorId: req.user.id },
  )
  sendJson(res, 200, { message: `«${user.username}» aprobado como ${role.name}` })
}

export async function rejectRequest(req, res) {
  const b = await body(req)
  await accountService.reject(str(b.username, 60), { actorId: req.user.id })
  sendJson(res, 200, { message: 'Solicitud rechazada' })
}

export async function deleteRequest(req, res) {
  const b = await body(req)
  await accountService.deleteRequest(str(b.username, 60))
  sendJson(res, 200, { message: 'Solicitud borrada' })
}

export async function recoveryCode(req, res) {
  const b = await body(req)
  const user = await userService.getEditable(str(b.username, 60))
  guardTarget(req, user)
  sendJson(res, 200, { code: await accountService.issueRecoveryCode(user.id) })
}

export async function deleteUser(req, res) {
  const b = await body(req)
  guardTarget(req, await userService.getByUsername(str(b.username, 60)))
  const user = await userService.removeUser(str(b.username, 60), { actorId: req.user.id })
  sendJson(res, 200, { message: `«${user.username}» eliminado` })
}

export async function restoreUser(req, res) {
  const b = await body(req)
  guardTarget(req, await userService.getByUsername(str(b.username, 60)))
  const user = await userService.restoreUser(str(b.username, 60))
  sendJson(res, 200, { message: `«${user.username}» restaurado` })
}

// ---------------------------------------------------------------- roles
export async function listRoles(req, res) {
  const [roles, permissions] = await Promise.all([roleService.listRoles(), roleService.listPermissions()])
  sendJson(res, 200, {
    roles: roles.map((r) => ({ name: r.name, description: r.description, isSystem: r.isSystem, users: r.users, permissions: r.permissions })),
    permissions: permissions.map((p) => ({ code: p.code, description: p.description })),
  })
}

const codes = (value) => (Array.isArray(value) ? value.filter((c) => typeof c === 'string').slice(0, 100) : [])

export async function createRole(req, res) {
  const b = await body(req)
  guardPermissions(req, null, codes(b.permissions))
  const name = await roleService.createRoleWith({ name: str(b.name, 30), description: str(b.description, 200), permissions: codes(b.permissions) })
  sendJson(res, 201, { message: `Rol «${name}» creado` })
}

export async function updateRole(req, res) {
  const b = await body(req)
  guardPermissions(req, str(b.name, 30), codes(b.permissions))
  await roleService.updateRole({ name: str(b.name, 30), description: str(b.description, 200), permissions: codes(b.permissions) })
  sendJson(res, 200, { message: 'Rol guardado' })
}

export async function deleteRole(req, res) {
  const b = await body(req)
  await roleService.deleteRole(str(b.name, 30))
  sendJson(res, 200, { message: 'Rol borrado' })
}
