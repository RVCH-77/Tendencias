// Utilidades HTTP sobre el módulo http de Node (sin frameworks): respuestas JSON, lectura del
// cuerpo, cookies e IP del cliente. Las usan controladores y middlewares.

import { config } from '../config/index.js'

// Cabeceras de seguridad de todas las respuestas de la API: el navegador no adivina el tipo de
// contenido, no se puede mostrar dentro de un marco de otro sitio y no se manda la dirección
// completa a otros sitios.
export function securityHeaders(res) {
  res.setHeader('X-Content-Type-Options', 'nosniff')
  res.setHeader('X-Frame-Options', 'DENY')
  res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin')
}

export function sendJson(res, status, data) {
  res.statusCode = status
  res.setHeader('Content-Type', 'application/json')
  res.setHeader('Cache-Control', 'no-store')
  res.end(JSON.stringify(data))
}

// Lee un cuerpo JSON pequeño. Exigir application/json también frena formularios de otros sitios
// (un <form> no puede mandar ese tipo sin que el navegador pida permiso antes).
export async function readJson(req, limit = 4096) {
  if (!String(req.headers['content-type'] ?? '').startsWith('application/json')) throw new Error('content-type')
  let size = 0
  const chunks = []
  for await (const chunk of req) {
    size += chunk.length
    if (size > limit) throw new Error('too-large')
    chunks.push(chunk)
  }
  const data = JSON.parse(Buffer.concat(chunks).toString('utf8') || '{}')
  // Siempre un objeto: con "null", "3" o "[…]" los controladores fallarían al leer sus campos.
  if (!data || typeof data !== 'object' || Array.isArray(data)) throw new Error('shape')
  return data
}

export function readCookie(req, name) {
  for (const part of (req.headers.cookie ?? '').split(';')) {
    const [k, ...v] = part.trim().split('=')
    if (k !== name) continue
    try {
      return decodeURIComponent(v.join('='))
    } catch {
      return null // cookie mal formada: como si no hubiera
    }
  }
  return null
}

// Cookie de sesión: HttpOnly (el JavaScript de la página no la lee), SameSite=Strict (otro sitio
// no puede usarla) y, con COOKIE_SECURE=true, solo por HTTPS. maxAgeSeconds = 0 la borra.
export function setSessionCookie(res, token, maxAgeSeconds) {
  const attrs = [`${config.session.cookie}=${token}`, `Path=${config.session.path}`, 'HttpOnly', 'SameSite=Strict', `Max-Age=${maxAgeSeconds}`]
  if (config.session.secure) attrs.push('Secure')
  const cookies = [attrs.join('; ')]
  // Con una ruta propia (COOKIE_PATH=/tendencias/), se borra la cookie que antes se guardaba en "/":
  // si no, el navegador mandaría las dos y al cerrar sesión seguiría la vieja.
  if (config.session.path !== '/') cookies.push(`${config.session.cookie}=; Path=/; HttpOnly; SameSite=Strict; Max-Age=0`)
  res.setHeader('Set-Cookie', cookies)
}

// Detrás de Apache o IIS (proxy en el mismo equipo) la IP real llega en X-Forwarded-For. Solo se
// le cree si la petición viene de localhost, y se toma el ÚLTIMO valor: el proxy agrega la IP
// real al final de lo que haya mandado el cliente, así que los primeros los puede inventar
// cualquiera ("X-Forwarded-For: 1.2.3.4" para saltarse los límites por IP).
export function clientIp(req) {
  const direct = req.socket.remoteAddress ?? ''
  const forwarded = req.headers['x-forwarded-for']
  const fromLocalProxy = ['127.0.0.1', '::1', '::ffff:127.0.0.1'].includes(direct)
  return (fromLocalProxy && forwarded ? String(forwarded).split(',').at(-1).trim() : direct).slice(0, 45)
}

export const pathOf = (req) => req.url.split('?')[0]
