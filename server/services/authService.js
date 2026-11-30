// Lógica del inicio de sesión: verificar credenciales, bloquear por intentos fallidos, abrir y
// cerrar sesiones y saber quién es el usuario de una sesión. No sabe nada de HTTP (cookies,
// req, res): eso lo hace controllers/authController.js. Lanza AppError cuando algo no procede.
//
// Protecciones:
//   · Con la contraseña equivocada el mensaje es el mismo exista o no la cuenta (no revela qué
//     usuarios existen), y si no existe se verifica contra un hash de mentira para que tarde lo
//     mismo. Con la contraseña correcta se dice el motivo real (deshabilitada, eliminada,
//     licencia vencida…): ver services/accountState.js.
//   · Tras config.security.maxFails contraseñas equivocadas la cuenta se bloquea; el contador
//     va por cuenta (en la base, sumado ahí para que los intentos simultáneos cuenten todos), así
//     que alternar entre usuario y correo no da intentos extra.
//   · También se cuentan los fallos por lo que se escribió (exista o no la cuenta): al llegar al
//     tope el aviso es el mismo para todos, así un bloqueo no revela qué cuentas existen.
//   · Cada IP tiene un tope de intentos por ventana de tiempo.
//   · En la base se guarda el SHA-256 del token de sesión, no el token.

import { createHash, randomBytes } from 'node:crypto'
import { config } from '../config/index.js'
import * as LoginLog from '../models/loginLogModel.js'
import * as Permission from '../models/permissionModel.js'
import * as Session from '../models/sessionModel.js'
import * as User from '../models/userModel.js'
import { AppError, badRequest, forbidden, unauthorized } from '../utils/errors.js'
import { EMAIL_MAX, isEmail, normalize } from '../utils/identity.js'
import { dummyHash, hashPassword, needsRehash, verifyPassword } from '../utils/password.js'
import { createFailureCounter, createLimiter } from '../utils/rateLimit.js'
import { cleanupTokens, issueRecoveryCode, sendVerification } from './accountService.js'
import { accountBlock, licenseExpired } from './accountState.js'
import * as SessionCache from './sessionCache.js'

const { security, session } = config
const sha256 = (s) => createHash('sha256').update(s).digest('hex')
const INVALID = 'Usuario, correo o contraseña incorrectos.'

// Fallos por usuario o correo escrito, aunque la cuenta no exista (ver arriba).
const failsByIdentifier = createFailureCounter({ windowMs: security.lockMs, max: security.maxFails })
const tooMany = (ms) => new AppError(429, `Demasiados intentos fallidos. Intenta de nuevo en ${Math.max(1, Math.ceil(ms / 60_000))} min.`)

const checkIpLimit = createLimiter({
  windowMs: security.ipWindowMs,
  max: security.ipMaxAttempts,
  message: 'Demasiados intentos desde esta conexión. Espera unos minutos.',
})

// ---------------------------------------------------------------- cuenta pública
// Lo único del usuario que sale hacia la página: sin hash, sin correo, con sus permisos.
export async function getAccount(userId) {
  const user = await User.findById(userId)
  return {
    id: user.id,
    username: user.username,
    displayName: user.displayName || user.username,
    role: user.role,
    permissions: await Permission.codesForUser(userId),
    // Sin correo, el código es la única forma de recuperar la cuenta: la página lo pide al entrar.
    needsRecoveryCode: config.accounts.recovery === 'code' && !user.recoveryHash,
    // Licencia: los administradores (rol de sistema) no tienen vencimiento ni límite.
    exempt: user.roleIsSystem,
    licenseUntil: user.roleIsSystem ? null : user.licenseUntil,
    dailyLimit: user.roleIsSystem ? null : user.dailyLimit,
  }
}

export const can = (account, permission) => Boolean(account?.permissions.includes(permission))

// ---------------------------------------------------------------- login / logout
// identifier: nombre de usuario o correo (con "@" es correo; los usuarios nunca la llevan).
// Devuelve { token, maxAgeSeconds, account, recoveryCode? }. recoveryCode: si la cuenta aún no
// tenía (y se recupera con código), el primero se genera aquí, con la contraseña recién
// comprobada; la página lo muestra una sola vez. Lanza AppError 400/401/403/429.
export async function login({ identifier, password, ip, userAgent }) {
  const now = Date.now()
  checkIpLimit(ip, now)

  const value = normalize(identifier).slice(0, EMAIL_MAX)
  if (!value || !password) throw badRequest('Escribe tu usuario o correo y tu contraseña.')
  const wait = failsByIdentifier.wait(value, now)
  if (wait) throw tooMany(wait)

  const user = isEmail(value) ? await User.findByEmail(value) : await User.findByUsername(value)
  // En la bitácora va el nombre de usuario de la cuenta; si no existe, lo que se escribió.
  const logAs = (success, reason) => LoginLog.add({ username: user?.username ?? value.slice(0, 50), ip, success, reason }).catch(() => {})

  if (!user) {
    await verifyPassword(password, await dummyHash()) // misma demora que con un usuario real
    failsByIdentifier.fail(value, now)
    await logAs(false, 'no-user')
    throw unauthorized(INVALID)
  }
  if (user.lockedUntil > now) {
    // Mismo aviso y misma demora que el tope por usuario escrito: no confirma que la cuenta existe.
    await verifyPassword(password, await dummyHash())
    await logAs(false, 'locked')
    throw tooMany(user.lockedUntil - now)
  }

  const ok = await verifyPassword(password, user.passwordHash)
  if (!ok) {
    failsByIdentifier.fail(value, now)
    await User.recordFailedLogin(user.id, security.maxFails, now + security.lockMs)
    await logAs(false, 'bad-password')
    throw unauthorized(INVALID)
  }
  failsByIdentifier.reset(value)
  // La contraseña es correcta: si la cuenta no puede entrar, se le dice por qué (eliminada,
  // deshabilitada, en revisión, sin confirmar correo, licencia vencida).
  const block = accountBlock(user, now)
  if (block) {
    await logAs(false, block.reason)
    if (block.reason === 'unverified' && (await sendVerification(user, ip))) throw forbidden(`${block.message} Te lo acabamos de reenviar.`)
    throw forbidden(block.message)
  }

  // Correcto: se limpia el contador (y se recalcula el hash si sus parámetros cambiaron).
  const hash = needsRehash(user.passwordHash) ? await hashPassword(password) : user.passwordHash
  await User.recordLogin(user.id, now, hash)
  await Session.removeExpired(now)
  cleanupTokens()

  const token = randomBytes(32).toString('base64url')
  const maxAgeSeconds = session.hours * 3600
  await Session.create({ tokenHash: sha256(token), userId: user.id, createdAt: now, expiresAt: now + maxAgeSeconds * 1000, ip, userAgent })
  await logAs(true, null)
  const recoveryCode = config.accounts.recovery === 'code' && !user.recoveryHash ? await issueRecoveryCode(user.id) : undefined
  return { token, maxAgeSeconds, account: await getAccount(user.id), recoveryCode }
}

export async function logout(token) {
  if (!token) return
  const key = sha256(token)
  SessionCache.remove(key)
  await Session.remove(key)
}

// ---------------------------------------------------------------- sesión → cuenta
// Con caché corta (sessionCache.js): un cambio de permisos de un rol tarda hasta
// config.session.cacheMs en aplicarse; los cambios a un usuario concreto, al instante.

// Al abrir una pantalla llegan decenas de peticiones con la misma sesión casi a la vez: la primera
// consulta la base y las demás esperan esa respuesta (loading), en lugar de consultar cada una.
const loading = new Map() // token_hash → promesa de la cuenta (o null)

async function loadAccount(key, now) {
  const active = await Session.findActive(key, now)
  if (!active) {
    SessionCache.remove(key)
    return null
  }
  const account = await getAccount(active.userId)
  SessionCache.set(key, account, active.expiresAt, now)
  return account
}

export async function accountFromToken(token) {
  if (!token || token.length > 100) return null
  const key = sha256(token)
  const now = Date.now()
  let account = SessionCache.get(key, now)
  if (!account) {
    if (!loading.has(key)) loading.set(key, loadAccount(key, now).finally(() => loading.delete(key)))
    account = await loading.get(key)
    if (!account) return null
  }
  // La licencia venció con la sesión abierta: se cierra (al volver a entrar verá el motivo).
  if (licenseExpired(account, now)) {
    await logout(token)
    return null
  }
  return account
}
