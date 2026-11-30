// Administración de usuarios: reglas de negocio (validar, evitar duplicados, cerrar sesiones al
// cambiar la contraseña…). Lo usan la CLI (cli/users.js) y el panel de administración
// (controllers/adminController.js), sin duplicar estas reglas. Lanza AppError cuando algo no procede.
//
// `actorId` (desde el panel): quién hace el cambio. Nadie puede quitarse su propio rol ni
// desactivarse, y siempre queda al menos un administrador activo: si no, nadie podría
// administrar la página.

import { DEFAULT_ROLE } from '../config/permissions.js'
import * as Role from '../models/roleModel.js'
import * as Session from '../models/sessionModel.js'
import * as User from '../models/userModel.js'
import { badRequest, conflict, notFound } from '../utils/errors.js'
import { USERNAME_RE, emailProblem, normalize } from '../utils/identity.js'
import { mxEndOfDay } from '../utils/mxTime.js'
import { cleanName, fullName, normalizedName, splitFullName } from '../utils/names.js'
import { hashPassword, passwordProblem } from '../utils/password.js'
import { mailEnabled } from './mailService.js'
import * as SessionCache from './sessionCache.js'

export function validUsername(raw) {
  const username = normalize(raw)
  if (!USERNAME_RE.test(username)) throw badRequest('El usuario debe tener de 3 a 50 caracteres: letras, números, punto, guion y guion bajo (sin "@").')
  return username
}

// Primer usuario libre a partir de `base` (ya válido): base2, base3… (también cuenta las cuentas
// eliminadas y las solicitudes, que conservan su nombre). null si no encuentra uno cerca.
export async function availableUsername(base) {
  const root = base.replace(/\d+$/, '').slice(0, 47) || base.slice(0, 47)
  for (let n = 2; n < 100; n++) {
    const name = `${root}${n}`
    if (USERNAME_RE.test(name) && !(await User.findByUsername(name))) return name
  }
  return null
}

export async function getByUsername(raw) {
  const user = await User.findByUsername(normalize(raw))
  if (!user) throw notFound(`No existe el usuario "${raw}"`)
  return user
}

export async function roleByName(raw) {
  const role = await Role.findByName(normalize(raw))
  if (role) return role
  const names = (await Role.list()).map((r) => r.name)
  throw notFound(`No existe el rol "${raw}". Roles: ${names.join(', ') || '(ninguno: corre npm run db:init)'}`)
}

// Correo normalizado y validado; falla si ya lo usa otra cuenta distinta de `exceptUserId`.
export async function validEmail(raw, exceptUserId = null) {
  const email = normalize(raw)
  const problem = emailProblem(email)
  if (problem) throw badRequest(`Correo "${raw ?? ''}": ${problem}`)
  const owner = await User.findByEmail(email)
  if (owner && owner.id !== exceptUserId) throw conflict(`El correo ${email} ya lo usa el usuario "${owner.username}"`)
  return email
}

export function validPassword(password, username) {
  const problem = passwordProblem(password, username)
  if (problem) throw badRequest(problem)
}

// Revisa todo lo de un usuario nuevo excepto la contraseña. La CLI lo llama antes de pedirla,
// para no pedirla en vano si el usuario ya existe o el rol/correo no sirven.
export async function checkNewUser({ username, email, role = DEFAULT_ROLE }) {
  const name = validUsername(username)
  const taken = await User.findByUsername(name)
  if (taken?.isDeleted) throw conflict(`El usuario "${name}" pertenece a una cuenta eliminada. Restáurala o elige otro nombre.`)
  if (taken) throw conflict(`El usuario "${name}" ya existe. Elige otro nombre.`)
  return {
    username: name,
    email: email == null ? null : await validEmail(email),
    role: await roleByName(role),
  }
}

// Fecha de vencimiento 'AAAA-MM-DD' → fin de ese día en México (ms); '' o null = sin vencimiento.
export function validLicenseDate(raw) {
  if (raw == null || raw === '') return null
  const until = mxEndOfDay(raw)
  if (until == null) throw badRequest('La fecha de vencimiento no es válida')
  return until
}

// Consultas por día: entero de 1 a 100 000; '' o null = sin límite.
export function validDailyLimit(raw) {
  if (raw == null || raw === '') return null
  const n = Number(raw)
  if (!Number.isInteger(n) || n < 1 || n > 100_000) throw badRequest('Las consultas por día deben ser un número entero mayor que 0')
  return n
}

// Cuenta creada por un admin: queda aprobada y su correo se da por bueno (lo escribió el admin).
// Nombres (obligatorio) y apellidos (opcional) ya limpios, con el nombre completo para mostrar y
// el normalizado para buscar (solo nombres y apellidos).
export function validNames(rawFirst, rawLast) {
  const firstName = cleanName(rawFirst)
  if (!firstName) throw badRequest('Escribe el nombre')
  const lastName = cleanName(rawLast) || null
  return { firstName, lastName, displayName: fullName(firstName, lastName), normalizedName: normalizedName(firstName, lastName) }
}

// firstName/lastName; desde la CLI puede venir solo `displayName` ("Ana López"), que se reparte.
// Sin ninguno, el nombre es el usuario.
export async function createUser({ username, email = null, role = DEFAULT_ROLE, firstName, lastName, displayName = null, password, licenseUntil = null, dailyLimit = null }) {
  const data = await checkNewUser({ username, email, role })
  const split = firstName === undefined ? splitFullName(displayName || data.username) : { first: firstName, last: lastName }
  const names = validNames(split.first, split.last)
  validPassword(password, data.username)
  const license = validLicenseDate(licenseUntil)
  const limit = validDailyLimit(dailyLimit)
  const now = Date.now()
  await User.create({
    username: data.username,
    email: data.email,
    ...names,
    passwordHash: await hashPassword(password),
    roleId: data.role.id,
    approvedAt: now,
    emailVerifiedAt: data.email ? now : null,
    licenseUntil: license,
    dailyLimit: limit,
  })
  return data
}

// Vencimiento de la licencia ('AAAA-MM-DD' o null). Aplica al instante a su sesión abierta.
export async function setLicense(username, raw) {
  const user = await getByUsername(username)
  await User.setLicense(user.id, validLicenseDate(raw))
  SessionCache.forgetUser(user.id)
}

export async function setDailyLimit(username, raw) {
  const user = await getByUsername(username)
  await User.setDailyLimit(user.id, validDailyLimit(raw))
  SessionCache.forgetUser(user.id)
}

export async function setEmail(username, rawEmail) {
  const user = await getByUsername(username)
  const email = rawEmail == null ? null : await validEmail(rawEmail, user.id)
  if (email === user.email) return email
  await User.setEmail(user.id, email, email ? Date.now() : null) // lo pone un admin: se da por verificado
  return email
}

// Falla si `user` es el último administrador activo (rol de sistema) y el cambio lo dejaría sin serlo.
async function keepOneAdmin(user, message) {
  const admin = (await Role.list()).find((r) => r.isSystem)
  if (!admin || user.roleId !== admin.id || !user.isActive || user.isDeleted) return
  const others = (await User.list()).filter((u) => u.id !== user.id && u.roleId === admin.id && u.isActive && !u.isDeleted && u.approvedAt)
  if (!others.length) throw badRequest(message)
}

// Nombre de usuario nuevo, ya validado y libre (también contra cuentas eliminadas, que lo
// conservan). Devuelve null si no cambia. No modifica nada: sirve para validar antes de aplicar.
export async function checkRename(username, raw) {
  const user = await getEditable(username)
  const name = validUsername(raw)
  if (name === user.username) return null
  const taken = await User.findByUsername(name)
  if (taken?.isDeleted) throw conflict(`El usuario "${name}" pertenece a una cuenta eliminada. Elige otro nombre.`)
  if (taken) throw conflict(`El usuario "${name}" ya existe. Elige otro nombre.`)
  return { user, name }
}

// Cambia el nombre con el que entra. Sesiones, rol, consultas y código de recuperación van
// ligados al id, así que no se pierden. La bitácora de accesos conserva el nombre anterior.
export async function rename(username, raw) {
  const change = await checkRename(username, raw)
  if (!change) return username
  await User.setUsername(change.user.id, change.name)
  SessionCache.forgetUser(change.user.id)
  return change.name
}

// Nombres y apellidos (el nombre completo y el normalizado se recalculan).
export async function setNames(username, rawFirst, rawLast) {
  const user = await getByUsername(username)
  await User.setNames(user.id, validNames(rawFirst, rawLast))
  SessionCache.forgetUser(user.id)
}

export async function setRole(username, roleName, { actorId } = {}) {
  const user = await getByUsername(username)
  const role = await roleByName(roleName)
  if (role.id === user.roleId) return role
  if (user.id === actorId) throw badRequest('No puedes cambiar tu propio rol. Pídeselo a otro administrador.')
  await keepOneAdmin(user, `"${user.username}" es el único administrador activo: asigna el rol a otra persona antes de quitárselo.`)
  await User.setRole(user.id, role.id)
  // Llamado dentro del servidor, aplica en su siguiente petición. Desde la CLI (otro proceso)
  // la caché del servidor no se entera y tarda hasta config.session.cacheMs.
  SessionCache.forgetUser(user.id)
  return role
}

// Cambia la contraseña y cierra todas sus sesiones abiertas.
export async function changePassword(username, password) {
  const user = await getByUsername(username)
  validPassword(password, user.username)
  await User.setPassword(user.id, await hashPassword(password))
  await Session.removeByUser(user.id)
  SessionCache.forgetUser(user.id)
}

export async function setActive(username, active, { actorId } = {}) {
  const user = await getByUsername(username)
  if (user.isActive === active) return
  if (!active && user.id === actorId) throw badRequest('No puedes desactivar tu propia cuenta.')
  if (!active) await keepOneAdmin(user, `"${user.username}" es el único administrador activo y no se puede desactivar.`)
  await User.setActive(user.id, active)
  if (!active) {
    await Session.removeByUser(user.id) // fuera de inmediato
    SessionCache.forgetUser(user.id)
  }
}

export async function unlock(username) {
  await User.unlock((await getByUsername(username)).id)
}

// Usuario que se puede modificar: una cuenta eliminada solo se puede restaurar.
export async function getEditable(username) {
  const user = await getByUsername(username)
  if (user.isDeleted) throw badRequest(`La cuenta "${user.username}" está eliminada. Restáurala para modificarla.`)
  return user
}

// Eliminación lógica: no puede entrar, se cierran sus sesiones y deja de aparecer en la lista
// normal, pero se conservan su historial y su nombre (no se puede reutilizar) y se puede restaurar.
export async function removeUser(username, { actorId } = {}) {
  const user = await getEditable(username)
  if (user.id === actorId) throw badRequest('No puedes eliminar tu propia cuenta.')
  await keepOneAdmin(user, `"${user.username}" es el único administrador activo y no se puede eliminar.`)
  await User.setDeleted(user.id, Date.now())
  await Session.removeByUser(user.id)
  SessionCache.forgetUser(user.id)
  return user
}

// Vuelve como estaba (activa o deshabilitada, con su rol y contraseña).
export async function restoreUser(username) {
  const user = await getByUsername(username)
  if (!user.isDeleted) throw badRequest(`La cuenta "${user.username}" no está eliminada.`)
  await User.setDeleted(user.id, null)
  return user
}

export const list = () => User.list()

// Estado de la cuenta en palabras, en el orden en que se revisa al iniciar sesión.
export function accountStatus(u, now = Date.now()) {
  if (u.isDeleted) return 'eliminado'
  if (!u.approvedAt) {
    if (u.rejectedAt) return 'rechazado'
    return mailEnabled() && !u.emailVerifiedAt ? 'sin confirmar correo' : 'por aprobar'
  }
  if (!u.isActive) return 'deshabilitado'
  if (!u.roleIsSystem && u.licenseUntil != null && u.licenseUntil < now) return 'licencia vencida'
  if (u.lockedUntil > now) return 'bloqueado'
  return 'activo'
}
