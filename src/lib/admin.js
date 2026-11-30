import { api } from './api.js'
import { SESSION_EXPIRED } from './auth.js'

// Cliente del panel de administración (server/controllers/adminController.js). Todas las
// funciones devuelven el cuerpo de la respuesta o lanzan un Error con el mensaje del servidor.

async function call(path, body) {
  const res = await fetch(api(path), {
    method: body ? 'POST' : 'GET',
    headers: body ? { 'Content-Type': 'application/json' } : undefined,
    body: body ? JSON.stringify(body) : undefined,
    credentials: 'same-origin',
  })
  const data = await res.json().catch(() => ({}))
  if (res.status === 401) window.dispatchEvent(new Event(SESSION_EXPIRED)) // Root.jsx regresa al login
  if (!res.ok) throw new Error(data.error ?? `El servidor respondió ${res.status}`)
  return data
}

// Usuarios
export const listUsers = () => call('/api/admin/users')
export const createUser = (form) => call('/api/admin/users/create', form)
export const updateUser = (changes) => call('/api/admin/users/update', changes) // { username, ...solo lo que cambió }
export const setUserPassword = (username, password) => call('/api/admin/users/password', { username, password })
export const unlockUser = (username) => call('/api/admin/users/unlock', { username })
export const userRecoveryCode = (username) => call('/api/admin/users/recovery-code', { username })
export const deleteUser = (username) => call('/api/admin/users/delete', { username })
export const restoreUser = (username) => call('/api/admin/users/restore', { username })

// Solicitudes de cuenta. Al revisar una se avisa (REQUESTS_CHANGED) para que el número del
// menú y de la pestaña se actualice.
export const REQUESTS_CHANGED = 'admin:requests-changed'
const reviewed = (data) => {
  window.dispatchEvent(new Event(REQUESTS_CHANGED))
  return data
}
export const listRequests = () => call('/api/admin/requests')
export const countRequests = () => call('/api/admin/requests/count') // → { pending }
export const approveRequest = (access) => call('/api/admin/requests/approve', access).then(reviewed) // { username, role, licenseUntil, dailyLimit }
export const rejectRequest = (username) => call('/api/admin/requests/reject', { username }).then(reviewed)
export const deleteRequest = (username) => call('/api/admin/requests/delete', { username }).then(reviewed)

// Roles
export const listRoles = () => call('/api/admin/roles')
export const createRole = (role) => call('/api/admin/roles/create', role)
export const updateRole = (role) => call('/api/admin/roles/update', role)
export const deleteRole = (name) => call('/api/admin/roles/delete', { name })
