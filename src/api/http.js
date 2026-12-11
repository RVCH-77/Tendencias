import { SESSION_EXPIRED } from './auth.js'

// Error cuando una fuente limita las consultas (el intermediario responde 429).
export class RateLimitError extends Error {
  constructor(source, retryAfter) {
    super(`${source} limita las consultas sin cuenta. Reintento en ${retryAfter} s.`)
    this.name = 'RateLimitError'
    this.retryAfter = retryAfter
  }
}

// fetch que lanza errores legibles. Devuelve la respuesta ya validada.
export async function fetchOk(url, { signal, source = 'La fuente' } = {}) {
  const res = await fetch(url, { signal })
  // Las rutas /api/ exigen sesión: un 401 significa que caducó o se cerró. Root.jsx escucha
  // este aviso y regresa a la pantalla de inicio de sesión.
  if (res.status === 401 && url.includes('/api/')) {
    window.dispatchEvent(new Event(SESSION_EXPIRED))
    throw new Error('Tu sesión terminó. Vuelve a iniciar sesión.')
  }
  if (res.status === 403 && url.includes('/api/')) throw new Error('Tu rol no tiene permiso para consultar estos datos.')
  if (res.status === 429) {
    const data = await res.json().catch(() => ({}))
    // Límite diario de la cuenta (trae resetsAt), no el de la fuente.
    if (data.resetsAt) throw new Error(data.error)
    throw new RateLimitError(source, data.retryAfter ?? 60)
  }
  if (!res.ok) throw new Error(`${source} respondió ${res.status}`)
  // Las rutas /api/ las atiende el intermediario que vive en el servidor de Vite. Si en su
  // lugar llega la página HTML de la app, el servidor que está corriendo no lo tiene
  // (servidor viejo, o la app se abrió sin `npm run dev`).
  if (url.includes('/api/') && (res.headers.get('content-type') ?? '').includes('text/html')) {
    throw new Error('El servidor no tiene activo el intermediario de datos. Detén el servidor (Ctrl+C) y vuelve a correr "pnpm run dev".')
  }
  return res
}

// Fecha en que el intermediario obtuvo el dato (puede venir de caché).
export const fetchedAt = (res) => {
  const h = res.headers.get('X-Fetched-At')
  return h ? new Date(h) : new Date()
}
