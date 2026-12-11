import { api } from './api.js'

// Cliente del inicio de sesión (server/controllers/authController.js). La sesión vive en una cookie HttpOnly
// que pone el servidor: este código nunca ve ni guarda el token.

// Aviso global cuando una consulta responde 401 (la sesión caducó o se cerró en otro lado).
export const SESSION_EXPIRED = 'auth:expired'

async function call(path, body) {
  const res = await fetch(api(path), {
    method: body ? 'POST' : 'GET',
    headers: body ? { 'Content-Type': 'application/json' } : undefined,
    body: body ? JSON.stringify(body) : undefined,
    credentials: 'same-origin',
  })
  const data = await res.json().catch(() => ({}))
  return { status: res.status, ok: res.ok, data }
}

// Usuario de la sesión actual, o null si no hay.
export async function currentUser() {
  const { ok, status, data } = await call('/api/auth/me')
  if (ok) return data.user
  if (status === 401) return null
  throw new Error(data.error ?? `El servidor respondió ${status}`)
}

// `identifier`: nombre de usuario o correo; el servidor distingue por la "@".
export async function login(identifier, password) {
  const { ok, status, data } = await call('/api/auth/login', { login: identifier, password })
  if (!ok) throw new Error(data.error ?? `El servidor respondió ${status}`)
  // La primera vez llega también su código de recuperación (se muestra una sola vez).
  return data.recoveryCode ? { ...data.user, firstRecoveryCode: data.recoveryCode } : data.user
}

export const logout = () => call('/api/auth/logout', {})

// POST que devuelve el cuerpo de la respuesta o lanza un Error con el mensaje del servidor (en
// error.data, lo demás que mandó; p. ej. la sugerencia de usuario al registrarse).
async function post(path, body) {
  const { ok, status, data } = await call(path, body)
  if (!ok) throw Object.assign(new Error(data.error ?? `El servidor respondió ${status}`), { data })
  return data
}

// Opciones de la pantalla de inicio de sesión (p. ej. si se permite registrarse).
export async function authConfig() {
  const { ok, data } = await call('/api/auth/config')
  return ok ? data : { registration: false, recovery: 'code' }
}

// Todas devuelven { message } para mostrarlo tal cual.
export const register = (form) => post('/api/auth/register', form)
export const verifyEmail = (token) => post('/api/auth/verify', { token })
export const forgotPassword = (identifier) => post('/api/auth/forgot', { login: identifier }) // correo o usuario
export const resetPassword = (token, password) => post('/api/auth/reset', { token, password })
export const recoverPassword = (identifier, code, password) => post('/api/auth/recover', { login: identifier, code, password })

// Código de recuperación nuevo de la cuenta con sesión → { code }. Si ya tenía uno, el servidor
// pide la contraseña actual.
export const newRecoveryCode = (password) => post('/api/auth/recovery-code', { password })
