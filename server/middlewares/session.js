// Middlewares de sesión y permisos. Se encadenan en routes/index.js antes del controlador:
//
//   loadSession                 → pone en req.user la cuenta de la cookie (o null) y sigue
//   requirePermission('x.y', 'qué intenta')  → 401 sin sesión, 403 si el rol no tiene el permiso
//
// Firma de todo middleware: (req, res, next). Llamar a next() pasa al siguiente eslabón.

import { config } from '../config/index.js'
import { accountFromToken, can } from '../services/authService.js'
import { forbidden, unauthorized } from '../utils/errors.js'
import { readCookie } from '../utils/http.js'

export async function loadSession(req, res, next) {
  req.user = await accountFromToken(readCookie(req, config.session.cookie))
  return next()
}

// `action` completa los mensajes: "Inicia sesión para …" / "Tu rol no tiene permiso para …".
export function requirePermission(permission, action = 'consultar los datos') {
  return async function checkPermission(req, res, next) {
    if (req.user === undefined) await loadSession(req, res, () => {})
    if (!req.user) throw unauthorized(`Inicia sesión para ${action}.`)
    if (!can(req.user, permission)) throw forbidden(`Tu rol no tiene permiso para ${action}.`)
    return next()
  }
}
