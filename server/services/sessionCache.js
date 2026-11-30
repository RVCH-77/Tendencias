// Caché corta de sesiones → cuenta, para no consultar la base en cada petición de datos.
// Vive aparte para que cualquier servicio pueda olvidar a un usuario al instante (al cambiar
// su contraseña, desactivarlo o cambiar su rol) sin esperar a que caduque.

import { config } from '../config/index.js'

const cache = new Map() // token_hash → { account, until }

export function get(tokenHash, now = Date.now()) {
  const hit = cache.get(tokenHash)
  return hit && hit.until > now ? hit.account : null
}

const MAX = 5000
export function set(tokenHash, account, expiresAt, now = Date.now()) {
  // Que no crezca sin fin: se quitan las vencidas y, si aun así son muchas, las más viejas.
  if (cache.size >= MAX) {
    for (const [key, entry] of cache) if (entry.until <= now) cache.delete(key)
    for (const key of cache.keys()) {
      if (cache.size < MAX * 0.9) break
      cache.delete(key)
    }
  }
  cache.set(tokenHash, { account, until: Math.min(now + config.session.cacheMs, expiresAt) })
}

export const remove = (tokenHash) => cache.delete(tokenHash)

// Olvida todo (p. ej. cambiaron los permisos de un rol: afecta a todos sus usuarios).
export const clear = () => cache.clear()

// Olvida todas las sesiones en caché de un usuario.
export function forgetUser(userId) {
  for (const [key, entry] of cache) if (entry.account.id === userId) cache.delete(key)
}
