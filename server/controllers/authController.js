// Controlador del inicio de sesión: traduce HTTP ↔ servicio. Lee el cuerpo y la cookie, llama
// a services/authService.js y responde. Las reglas (bloqueo, permisos…) no viven aquí.
//
//   POST /api/auth/login   { login, password } → abre sesión (cookie HttpOnly). `login` es el
//                                               nombre de usuario o el correo
//   POST /api/auth/logout                     → cierra la sesión actual
//   GET  /api/auth/me                         → cuenta de la sesión (rol y permisos), o 401

import { config } from '../config/index.js'
import * as authService from '../services/authService.js'
import { badRequest, unauthorized } from '../utils/errors.js'
import { clientIp, readCookie, readJson, sendJson, setSessionCookie } from '../utils/http.js'

export async function login(req, res) {
  let body
  try {
    body = await readJson(req)
  } catch {
    throw badRequest('Solicitud no válida')
  }
  const identifier = body.login ?? body.username // `username` se acepta por compatibilidad
  const { token, maxAgeSeconds, account, recoveryCode } = await authService.login({
    identifier: typeof identifier === 'string' ? identifier : '',
    password: typeof body.password === 'string' ? body.password.slice(0, 200) : '',
    ip: clientIp(req),
    userAgent: String(req.headers['user-agent'] ?? '').slice(0, 255),
  })
  setSessionCookie(res, token, maxAgeSeconds)
  sendJson(res, 200, { user: account, ...(recoveryCode && { recoveryCode }) })
}

export async function logout(req, res) {
  await authService.logout(readCookie(req, config.session.cookie))
  setSessionCookie(res, '', 0)
  sendJson(res, 200, { ok: true })
}

// req.user lo pone el middleware loadSession.
export async function me(req, res) {
  if (!req.user) throw unauthorized('Sin sesión')
  sendJson(res, 200, { user: req.user })
}
