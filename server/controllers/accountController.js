// Controlador de cuentas desde la página: registro, confirmación de correo y recuperación de
// contraseña. Traduce HTTP ↔ services/accountService.js; las reglas viven allá.
//
//   GET  /api/auth/config                                  → { registration, recovery: 'code'|'email', mail }
//   POST /api/auth/register { username, email, firstName, lastName, password } → { status, message }
//   POST /api/auth/verify   { token }
//   POST /api/auth/forgot   { login }   (correo o nombre de usuario; `email` se acepta por compatibilidad)
//   POST /api/auth/reset    { token, password }
//   POST /api/auth/recover  { login, code, password }      (recuperar con el código, sin correo)
//   POST /api/auth/recovery-code { password? }             (con sesión) → { code } nuevo

import * as accountService from '../services/accountService.js'
import { mailEnabled } from '../services/mailService.js'
import { badRequest, unauthorized } from '../utils/errors.js'
import { clientIp, readJson, sendJson } from '../utils/http.js'

const str = (value, max = 300) => (typeof value === 'string' ? value.slice(0, max) : '')

async function body(req) {
  try {
    return await readJson(req)
  } catch {
    throw badRequest('Solicitud no válida')
  }
}

// Qué opciones mostrar en la pantalla de inicio de sesión.
export async function authConfig(req, res) {
  // mail: si hay correo (con correo, el registro lo pide y lo confirma; sin él es opcional).
  sendJson(res, 200, { registration: accountService.registrationEnabled(), recovery: accountService.recoveryMode(), mail: mailEnabled() })
}

export async function register(req, res) {
  const b = await body(req)
  const status = await accountService.register({
    username: str(b.username, 60),
    email: str(b.email, 260),
    firstName: str(b.firstName, 100),
    lastName: str(b.lastName, 100),
    password: str(b.password, 200),
    website: str(b.website, 100), // campo trampa
    ip: clientIp(req),
  })
  // Con correo, misma respuesta se haya creado la cuenta o no (correo repetido, bot…).
  const messages = {
    verify: 'Te enviamos un correo con un enlace para confirmar tu cuenta. Revisa también la carpeta de spam.',
    pending: 'Tu solicitud fue enviada. Podrás entrar cuando un administrador la apruebe.',
    approved: 'Tu cuenta está lista. Ya puedes iniciar sesión.',
  }
  sendJson(res, 202, { status, message: messages[status] })
}

export async function verify(req, res) {
  const b = await body(req)
  const status = await accountService.verifyEmail({ token: str(b.token, 120), ip: clientIp(req) })
  sendJson(res, 200, {
    status,
    message:
      status === 'approved'
        ? 'Tu correo quedó confirmado. Ya puedes iniciar sesión.'
        : 'Tu correo quedó confirmado. Un administrador revisará tu solicitud y te avisaremos por correo cuando puedas entrar.',
  })
}

export async function forgot(req, res) {
  const b = await body(req)
  await accountService.requestPasswordReset({ identifier: str(b.login ?? b.email, 260), ip: clientIp(req) })
  // No se dice a qué correo se envió (ni en parte): eso confirmaría que la cuenta existe.
  sendJson(res, 202, {
    message: 'Si la cuenta existe y tiene un correo confirmado, te enviamos a ese correo un enlace para restablecer tu contraseña. Vale 30 minutos.',
  })
}

export async function reset(req, res) {
  const b = await body(req)
  await accountService.resetPassword({ token: str(b.token, 120), password: str(b.password, 200), ip: clientIp(req) })
  sendJson(res, 200, { message: 'Tu contraseña se cambió y se cerraron tus sesiones abiertas. Ya puedes iniciar sesión con la nueva.' })
}

export async function recover(req, res) {
  const b = await body(req)
  await accountService.recoverWithCode({ identifier: str(b.login, 260), code: str(b.code, 40), password: str(b.password, 200), ip: clientIp(req) })
  sendJson(res, 200, { message: 'Listo. Ya puedes entrar con tu nueva contraseña.' })
}

// req.user lo pone el middleware loadSession.
export async function recoveryCode(req, res) {
  if (!req.user) throw unauthorized('Sin sesión')
  const b = await body(req)
  const code = await accountService.newRecoveryCode({ userId: req.user.id, password: str(b.password, 200) })
  res.setHeader('Cache-Control', 'no-store')
  sendJson(res, 200, { code })
}
