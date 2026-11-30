// Limitador de intentos en memoria: "como máximo `max` veces por `windowMs` para una misma
// clave" (una IP, un correo…). Se pierde al reiniciar el servidor, lo cual está bien para
// frenar ráfagas; los límites que deben sobrevivir (correos por cuenta) se cuentan en la base.
//
//   const limit = createLimiter({ windowMs: 15 * 60_000, max: 20, message: 'Demasiados intentos' })
//   limit(ip)   // lanza AppError 429 si se pasó

import { AppError } from './errors.js'

const MAX_KEYS = 10_000

// Para que el mapa no crezca sin fin: se quitan las claves vencidas y, si aun así hay demasiadas,
// las más viejas (un Map conserva el orden en que se agregaron).
function prune(map, now, windowMs) {
  if (map.size <= MAX_KEYS) return
  for (const [k, times] of map) if (now - times[times.length - 1] > windowMs) map.delete(k)
  for (const k of map.keys()) {
    if (map.size <= MAX_KEYS * 0.9) break
    map.delete(k)
  }
}

export function createLimiter({ windowMs, max, message }) {
  const hits = new Map() // clave → [timestamps]
  return function check(key, now = Date.now()) {
    prune(hits, now, windowMs)
    const recent = (hits.get(key) ?? []).filter((t) => now - t < windowMs)
    if (recent.length >= max) throw new AppError(429, message)
    recent.push(now)
    hits.delete(key) // al final del orden: es la más reciente
    hits.set(key, recent)
  }
}

// Cuenta solo los fallos (p. ej. contraseñas equivocadas para un usuario o correo):
//   const fails = createFailureCounter({ windowMs, max })
//   fails.wait(key)   → ms que faltan si ya llegó a max fallos en la ventana; 0 si puede intentar
//   fails.fail(key)   · fails.reset(key)
export function createFailureCounter({ windowMs, max }) {
  const hits = new Map()
  const recent = (key, now) => (hits.get(key) ?? []).filter((t) => now - t < windowMs)
  return {
    wait(key, now = Date.now()) {
      const times = recent(key, now)
      return times.length >= max ? times[0] + windowMs - now : 0
    },
    fail(key, now = Date.now()) {
      prune(hits, now, windowMs)
      const times = recent(key, now)
      times.push(now)
      hits.delete(key)
      hits.set(key, times)
    },
    reset(key) {
      hits.delete(key)
    },
  }
}
