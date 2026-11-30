// Cuentas creadas desde la página: solicitudes de registro, su revisión (aprobar / rechazar),
// confirmación de correo y recuperación de contraseña. Lanza AppError cuando algo no procede.
//
// Registro (REGISTRATION_MODE=approval), según haya correo (mailService.mailEnabled):
//   sin correo → register → solicitud pendiente → un admin la aprueba en el panel eligiendo
//                rol, vigencia y consultas (approve) o la rechaza (reject) → entra o no
//   con correo → register → correo con enlace → verifyEmail → pendiente → igual que arriba,
//                y se le avisa por correo cuando se aprueba o rechaza
//   "open" entra sin aprobación (con correo, al confirmarlo) con el rol y la licencia por
//   omisión; "closed" no hay registro desde la página.
//
// Rechazar no borra: la solicitud queda "rechazada" (al intentar entrar se le dice) y se puede
// aprobar después o borrar del todo (deleteRequest) para liberar el usuario.
//
// Recuperación (config.accounts.recovery):
//   code  → la página le da a cada usuario un código de recuperación (issueRecoveryCode) que él
//           guarda; con su usuario + código + contraseña nueva la restablece (recoverWithCode).
//           El código sirve una vez; al volver a entrar se le da otro. No necesita correo.
//   email → requestPasswordReset (con correo o usuario) → correo con enlace (30 min, un solo
//           uso) → resetPassword.
//
// Privacidad: con correo, registro con un correo ya usado y "olvidé mi contraseña" responden
// siempre lo mismo, exista o no la cuenta; el aviso real llega por correo a quien sí es dueño.
// Sin correo no hay a quién avisar, así que un correo repetido se rechaza (igual que un usuario
// repetido).

import { createHash, randomBytes } from 'node:crypto'
import { config } from '../config/index.js'
import { DEFAULT_ROLE } from '../config/permissions.js'
import * as LoginLog from '../models/loginLogModel.js'
import * as Role from '../models/roleModel.js'
import * as Session from '../models/sessionModel.js'
import * as Token from '../models/tokenModel.js'
import * as User from '../models/userModel.js'
import { AppError, badRequest, conflict, forbidden } from '../utils/errors.js'
import { USERNAME_RE, emailProblem, isEmail, normalize } from '../utils/identity.js'
import { mxDay } from '../utils/mxTime.js'
import { hashPassword, verifyPassword } from '../utils/password.js'
import { createLimiter } from '../utils/rateLimit.js'
import { codeMatches, generateCode, hashCode } from '../utils/recoveryCode.js'
import { accountBlock } from './accountState.js'
import { appLink, mailEnabled, sendInBackground } from './mailService.js'
import * as SessionCache from './sessionCache.js'
import { availableUsername, getByUsername, roleByName, validDailyLimit, validLicenseDate, validNames, validPassword, validUsername } from './userService.js'

const { accounts } = config
const HOUR = 3_600_000
const sha256 = (s) => createHash('sha256').update(s).digest('hex')
const INVALID_LINK = 'El enlace no es válido, ya se usó o venció. Pide uno nuevo.'

const limitRegister = createLimiter({ windowMs: HOUR, max: 5, message: 'Demasiados registros desde esta conexión. Intenta más tarde.' })
// Tope para todos juntos: frena a quien cambie de conexión para revisar qué usuarios o correos
// existen (el registro dice si un usuario está ocupado) o para llenar la lista de solicitudes.
const limitRegisterAll = createLimiter({ windowMs: HOUR, max: 60, message: 'Hay demasiados registros en este momento. Intenta más tarde.' })
const limitForgot = createLimiter({ windowMs: HOUR, max: 10, message: 'Demasiadas solicitudes desde esta conexión. Intenta más tarde.' })
const limitTokenUse = createLimiter({ windowMs: 15 * 60_000, max: 20, message: 'Demasiados intentos desde esta conexión. Espera unos minutos.' })
const limitRecover = createLimiter({ windowMs: 15 * 60_000, max: 10, message: 'Demasiados intentos desde esta conexión. Espera unos minutos.' })

export const registrationEnabled = () => accounts.registration === 'approval' || accounts.registration === 'open'
// Por enlace solo si hay correo; si no, siempre con el código de recuperación.
export const recoveryMode = () => (accounts.recovery === 'email' && mailEnabled() ? 'email' : 'code')

// ---------------------------------------------------------------- tokens por correo
async function issueToken(userId, purpose, ttlMs, ip) {
  const token = randomBytes(32).toString('base64url')
  const now = Date.now()
  await Token.create({ userId, purpose, tokenHash: sha256(token), createdAt: now, expiresAt: now + ttlMs, ip })
  return token
}

// Usuario dueño de un token vigente, sin gastarlo todavía; falla con 400 si no sirve.
async function tokenOwner(token, purpose) {
  if (typeof token !== 'string' || token.length < 20 || token.length > 100) throw badRequest(INVALID_LINK)
  const found = await Token.findValid(sha256(token), purpose, Date.now())
  if (!found) throw badRequest(INVALID_LINK)
  return User.findById(found.userId)
}

// ¿Se puede mandar otro correo de este tipo? (límite por cuenta, guardado en la base)
const underEmailLimit = async (userId, purpose) => (await Token.countSince(userId, purpose, Date.now() - HOUR)) < accounts.maxEmailsPerHour

// ---------------------------------------------------------------- registro
// Envía (o reenvía) el enlace para confirmar el correo. Devuelve false si se alcanzó el límite.
export async function sendVerification(user, ip) {
  if (!user.email || !(await underEmailLimit(user.id, 'verify'))) return false
  const token = await issueToken(user.id, 'verify', accounts.verifyTtlMs, ip)
  sendInBackground({
    to: user.email,
    subject: 'Confirma tu correo · Radar de tendencias',
    text:
      `Hola ${user.displayName || user.username}:\n\n` +
      `Para confirmar tu correo y continuar con tu registro, abre este enlace (vale 24 horas):\n\n` +
      `${appLink('confirmar', { token })}\n\n` +
      `Si no fuiste tú, ignora este mensaje: sin confirmar, la cuenta no se puede usar.`,
  })
  return true
}

// Rol y licencia por omisión (config.accounts): los que recibe quien entra sin aprobación
// ("open") y los que el panel propone al aprobar una solicitud.
export function defaultAccess(now = Date.now()) {
  const days = accounts.defaultLicenseDays
  return {
    role: DEFAULT_ROLE,
    licenseUntil: days > 0 ? mxDay(now + days * 86_400_000) : null,
    dailyLimit: accounts.defaultDailyLimit > 0 ? accounts.defaultDailyLimit : null,
  }
}

// Deja la cuenta aprobada con ese rol, vigencia ('AAAA-MM-DD' o '' = sin vencimiento) y
// consultas por día ('' = sin límite). Todo se valida antes de escribir.
async function grantAccess(user, { role, licenseUntil, dailyLimit }, reviewerId = null, now = Date.now()) {
  const r = await roleByName(role)
  const until = validLicenseDate(licenseUntil)
  const limit = validDailyLimit(dailyLimit)
  await User.setRole(user.id, r.id)
  await User.setLicense(user.id, until)
  await User.setDailyLimit(user.id, limit)
  await User.approve(user.id, now, reviewerId)
  return r
}

// Devuelve en qué quedó: 'verify' (debe confirmar su correo), 'pending' (espera revisión) o
// 'approved' (ya puede entrar).
export async function register({ username, email, firstName, lastName, password, website, ip }) {
  if (!registrationEnabled()) throw forbidden('El registro desde la página está desactivado. Pide una cuenta al administrador.')
  limitRegister(ip)
  limitRegisterAll('todos')
  const withMail = mailEnabled()
  // Campo trampa: invisible para personas, los bots lo llenan. Se finge éxito sin crear nada.
  if (website) return withMail ? 'verify' : 'pending'

  // Pausado por muchas solicitudes: se dice antes que nada (y no se revisa qué usuarios existen).
  const open = accounts.registration === 'open'
  if (!open && (await User.countPending()) >= accounts.maxPendingRequests) {
    throw new AppError(503, 'Por ahora hay muchas solicitudes en espera. Intenta más tarde o pide tu cuenta al administrador.')
  }

  const name = validUsername(username)
  // Sin correo es solo un dato de contacto (opcional); con correo se confirma, así que se pide.
  const mail = normalize(email) || null
  if (withMail && !mail) throw badRequest('Escribe tu correo: te enviaremos un enlace para confirmarlo.')
  if (mail) {
    const problem = emailProblem(mail)
    if (problem) throw badRequest(`Correo: ${problem}`)
  }
  const names = validNames(firstName, lastName)
  validPassword(password, name)

  // Ocupado: se propone uno libre (la página lo pone en el campo).
  if (await User.findByUsername(name)) {
    const suggestion = await availableUsername(name)
    throw new AppError(409, `El usuario «${name}» ya está ocupado.${suggestion ? ` Te proponemos «${suggestion}».` : ' Elige otro.'}`, { suggestion })
  }

  const owner = mail ? await User.findByEmail(mail) : null
  if (owner && !withMail) throw conflict('Ese correo ya tiene una cuenta. Si es tuya, inicia sesión o pide ayuda al administrador.')
  if (owner) {
    // Con correo: misma respuesta que un registro normal, y aviso a su dueño real.
    sendInBackground({
      to: owner.email,
      subject: 'Intento de registro con tu correo · Radar de tendencias',
      text:
        `Hola ${owner.displayName || owner.username}:\n\n` +
        `Alguien intentó crear una cuenta nueva con este correo. Tu cuenta ya existe (usuario: ${owner.username}); no cambió nada.\n\n` +
        `Si olvidaste tu contraseña, puedes restablecerla aquí:\n${appLink('recuperar')}\n\n` +
        `Si no fuiste tú, puedes ignorar este mensaje.`,
    })
    return 'verify'
  }

  const role = await Role.findByName(DEFAULT_ROLE)
  if (!role) throw new AppError(500, `No existe el rol "${DEFAULT_ROLE}" (corre npm run db:init)`)
  const id = await User.create({ username: name, email: mail, ...names, passwordHash: await hashPassword(password), roleId: role.id })
  const user = await User.findById(id)

  if (withMail) {
    await sendVerification(user, ip)
    return 'verify'
  }
  if (open) {
    await grantAccess(user, defaultAccess())
    return 'approved'
  }
  await notifyAdmins(user)
  return 'pending'
}

// Confirma el correo con el token del enlace. Devuelve 'approved' si ya puede entrar o
// 'pending' si falta la aprobación de un administrador.
export async function verifyEmail({ token, ip }) {
  limitTokenUse(ip)
  const user = await tokenOwner(token, 'verify')
  const now = Date.now()
  if (!(await Token.consume(sha256(token), 'verify', now))) throw badRequest(INVALID_LINK)
  await User.markEmailVerified(user.id, now)
  await Token.invalidateAll(user.id, 'verify', now)

  if (user.approvedAt) return 'approved' // p. ej. confirmó un correo nuevo de una cuenta ya activa
  if (accounts.registration === 'open') {
    await grantAccess(user, defaultAccess(now), null, now)
    return 'approved'
  }
  await notifyAdmins(user)
  return 'pending'
}

// Avisa a quien puede aprobar (permiso usuarios.administrar) que hay una solicitud nueva. En el
// panel aparece sola (pestaña "Solicitudes"); con correo, además se les escribe.
async function notifyAdmins(user) {
  console.log(`[registro] Solicitud nueva: "${user.username}". Revísala en Administración → Solicitudes.`)
  if (!mailEnabled()) return
  for (const admin of await User.listWithPermission('usuarios.administrar')) {
    sendInBackground({
      to: admin.email,
      subject: `Solicitud de cuenta: ${user.username} · Radar de tendencias`,
      text:
        `Hola ${admin.displayName || admin.username}:\n\n` +
        `${user.displayName || user.username} (usuario: ${user.username}${user.email ? `, correo: ${user.email}` : ''}) pidió una cuenta.\n\n` +
        `Revísala en Administración → Solicitudes:\n${appLink('admin/solicitudes')}`,
    })
  }
}

// ---------------------------------------------------------------- revisión de solicitudes
// Lo usan el panel (pestaña Solicitudes) y la CLI. `access`: { role, licenseUntil, dailyLimit };
// lo que falte se toma de defaultAccess. Sirve también para una solicitud rechazada antes.
export async function approve(username, access = {}, { actorId = null } = {}) {
  const user = await getByUsername(username)
  if (user.isDeleted) throw badRequest(`La cuenta "${user.username}" está eliminada.`)
  if (user.approvedAt) throw conflict(`"${user.username}" ya estaba aprobado`)
  const defaults = defaultAccess()
  const role = await grantAccess(user, {
    role: access.role || defaults.role,
    licenseUntil: access.licenseUntil === undefined ? defaults.licenseUntil : access.licenseUntil,
    dailyLimit: access.dailyLimit === undefined ? defaults.dailyLimit : access.dailyLimit,
  }, actorId)
  if (mailEnabled() && user.email) {
    sendInBackground({
      to: user.email,
      subject: 'Tu cuenta fue aprobada · Radar de tendencias',
      text: `Hola ${user.displayName || user.username}:\n\nTu cuenta fue aprobada. Ya puedes iniciar sesión con tu usuario (${user.username}):\n\n${appLink('')}`,
    })
  }
  return { user, role }
}

// Marca la solicitud como rechazada (no la borra): al intentar entrar se le dice, y se puede
// aprobar después o borrar con deleteRequest.
export async function reject(username, { actorId = null } = {}) {
  const user = await getByUsername(username)
  if (user.approvedAt) throw badRequest(`"${user.username}" ya es una cuenta aprobada; para impedirle entrar, deshabilítala`)
  if (user.rejectedAt) throw conflict(`La solicitud de "${user.username}" ya estaba rechazada`)
  await User.reject(user.id, Date.now(), actorId)
  if (mailEnabled() && user.email && user.emailVerifiedAt) {
    sendInBackground({
      to: user.email,
      subject: 'Tu solicitud de cuenta · Radar de tendencias',
      text: `Hola ${user.displayName || user.username}:\n\nTu solicitud de cuenta no fue aprobada. Si crees que es un error, contacta al administrador del sitio.`,
    })
  }
  return user
}

// Borra del todo una solicitud rechazada (libera el usuario y el correo).
export async function deleteRequest(username) {
  const user = await getByUsername(username)
  if (!user.rejectedAt || user.approvedAt) throw badRequest('Solo se pueden borrar solicitudes rechazadas.')
  await User.remove(user.id)
  return user
}

// ---------------------------------------------------------------- recuperar contraseña
// identifier: correo o nombre de usuario (con "@" es correo, como en el login). Sea cual sea,
// el enlace va SOLO al correo confirmado de la cuenta, y nunca se dice a qué correo se mandó.
// Siempre termina igual (sin error) exista o no la cuenta; solo se manda correo si procede.
export async function requestPasswordReset({ identifier, ip }) {
  if (recoveryMode() !== 'email') throw forbidden('La recuperación por correo está desactivada. Usa tu código de recuperación.')
  limitForgot(ip)
  const user = await findByIdentifier(identifier)
  // Solo cuentas que pueden entrar y cuyo correo está confirmado: si no, alguien podría
  // registrar el correo de otra persona y usarlo para tomar la cuenta.
  if (!user || !user.isActive || user.isDeleted || !user.approvedAt || !user.emailVerifiedAt) return
  if (!(await underEmailLimit(user.id, 'reset'))) return

  const token = await issueToken(user.id, 'reset', accounts.resetTtlMs, ip)
  sendInBackground({
    to: user.email,
    subject: 'Restablecer tu contraseña · Radar de tendencias',
    text:
      `Hola ${user.displayName || user.username}:\n\n` +
      `Recibimos una solicitud para restablecer tu contraseña. Abre este enlace (vale 30 minutos y se puede usar una sola vez):\n\n` +
      `${appLink('restablecer', { token })}\n\n` +
      `Si no la pediste, ignora este mensaje: tu contraseña no cambia.`,
  })
}

// Cambia la contraseña con el token del enlace. La contraseña se valida ANTES de gastar el
// token, para que una contraseña rechazada no inutilice el enlace.
export async function resetPassword({ token, password, ip }) {
  limitTokenUse(ip)
  const user = await tokenOwner(token, 'reset')
  validPassword(password, user.username)
  const now = Date.now()
  if (!(await Token.consume(sha256(token), 'reset', now))) throw badRequest(INVALID_LINK)

  await User.setPassword(user.id, await hashPassword(password)) // también quita el bloqueo
  await Token.invalidateAll(user.id, 'reset', now) // otros enlaces que hubiera pedido
  await Session.removeByUser(user.id) // cierra sus sesiones abiertas en todos lados
  SessionCache.forgetUser(user.id)
  sendInBackground({
    to: user.email,
    subject: 'Tu contraseña cambió · Radar de tendencias',
    text:
      `Hola ${user.displayName || user.username}:\n\n` +
      `La contraseña de tu cuenta se acaba de cambiar y se cerraron tus sesiones abiertas.\n\n` +
      `Si no fuiste tú, restablécela de inmediato aquí y avisa al administrador:\n${appLink('recuperar')}`,
  })
}

// ---------------------------------------------------------------- código de recuperación
const INVALID_RECOVERY = 'Usuario o código de recuperación incorrectos.'

// Cuenta por correo o nombre de usuario (con "@" es correo, como en el login), o null.
async function findByIdentifier(identifier) {
  const value = normalize(identifier)
  if (isEmail(value)) return emailProblem(value) ? null : User.findByEmail(value)
  return USERNAME_RE.test(value) ? User.findByUsername(value) : null
}

// Código nuevo para la cuenta (reemplaza al anterior). Se devuelve en claro: es la única vez
// que existe así; en la base queda solo su hash. Lo usan la página y la CLI.
export async function issueRecoveryCode(userId) {
  const code = generateCode()
  await User.setRecoveryHash(userId, hashCode(code))
  SessionCache.forgetUser(userId) // cambió needsRecoveryCode de su cuenta
  return code
}

// Desde la página, con sesión. Siempre pide la contraseña actual: una sesión robada o que alguien
// dejó abierta no debe bastar para quedarse con la forma de recuperar la cuenta (y con ella, la
// cuenta). El primer código se da al iniciar sesión (authService.login).
export async function newRecoveryCode({ userId, password }) {
  if (recoveryMode() !== 'code') throw forbidden('Los códigos de recuperación están desactivados.')
  limitRecover(`user:${userId}`)
  const user = await User.findById(userId)
  if (!password || !(await verifyPassword(password, user.passwordHash))) throw badRequest('La contraseña no es correcta.')
  return issueRecoveryCode(user.id)
}

// Contraseña nueva con usuario (o correo) + código. Mismo error si la cuenta no existe, no está
// activa o el código no corresponde. La contraseña se valida ANTES de gastar el código, para
// que una contraseña rechazada no lo inutilice.
export async function recoverWithCode({ identifier, code, password, ip }) {
  if (recoveryMode() !== 'code') throw forbidden('La recuperación con código está desactivada.')
  limitRecover(ip)
  const user = await findByIdentifier(identifier)
  const log = (success, reason) => LoginLog.add({ username: user?.username ?? normalize(identifier).slice(0, 50), ip, success, reason }).catch(() => {})

  if (!user || !codeMatches(code, user.recoveryHash)) {
    await log(false, 'recovery-bad-code')
    throw badRequest(INVALID_RECOVERY)
  }
  // El código es correcto: si la cuenta no puede entrar, se dice por qué (y el código no se
  // gasta). Con la licencia vencida sí se deja cambiar la contraseña; al entrar verá el aviso.
  const block = accountBlock(user)
  if (block && block.reason !== 'expired') {
    await log(false, `recovery-${block.reason}`)
    throw forbidden(block.message)
  }
  validPassword(password, user.username)
  if (!(await User.consumeRecoveryHash(user.id, user.recoveryHash)).affected) throw badRequest(INVALID_RECOVERY)

  await User.setPassword(user.id, await hashPassword(password)) // también quita el bloqueo
  await Session.removeByUser(user.id) // cierra sus sesiones abiertas en todos lados
  SessionCache.forgetUser(user.id)
  await log(true, 'recovery')
}

// Limpieza periódica de tokens vencidos (la llama el login, como con las sesiones).
export const cleanupTokens = () => Token.removeExpired(Date.now()).catch(() => {})
