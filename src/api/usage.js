import { api } from './api.js'

// Límite de consultas por día (server/controllers/usageController.js). Antes de analizar un
// tema o una búsqueda, la pantalla la registra con registerQuery: si ya llegó a su límite lanza
// un Error con el mensaje para mostrar. El mismo tema el mismo día cuenta una sola vez.

// Aviso global para que la barra lateral actualice "12 de 100 hoy".
export const USAGE_CHANGED = 'usage:changed'

async function call(body) {
  const res = await fetch(api('/api/usage'), {
    method: body ? 'POST' : 'GET',
    headers: body ? { 'Content-Type': 'application/json' } : undefined,
    body: body ? JSON.stringify(body) : undefined,
    credentials: 'same-origin',
  })
  const data = await res.json().catch(() => ({}))
  if (!res.ok) throw new Error(data.error ?? `El servidor respondió ${res.status}`)
  return data
}

// → { limit, used, resetsAt }  (limit null = sin límite)
export const usageStatus = () => call()

// kind: 'tema' | 'busqueda'
export async function registerQuery(kind, subject) {
  const usage = await call({ kind, subject })
  window.dispatchEvent(new CustomEvent(USAGE_CHANGED, { detail: usage }))
  return usage
}
