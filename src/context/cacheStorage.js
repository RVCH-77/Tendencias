// Almacén de caché cliente con TTL (memoria + respaldo opcional en localStorage)
// para respuestas de tendencias y catálogos en modo PWA / offline.

const STORAGE_PREFIX = 'radar:cache:'
const DEFAULT_TTL_MS = 10 * 60 * 1000 // 10 minutos

export function createClientCache(storage = typeof localStorage !== 'undefined' ? localStorage : null) {
  const memory = new Map()

  function get(key, now = Date.now()) {
    const memHit = memory.get(key)
    if (memHit) {
      if (memHit.expiresAt > now) return memHit.value
      memory.delete(key)
    }
    if (!storage) return null
    try {
      const raw = storage.getItem(`${STORAGE_PREFIX}${key}`)
      if (!raw) return null
      const parsed = JSON.parse(raw)
      if (parsed && parsed.expiresAt > now) {
        memory.set(key, parsed)
        return parsed.value
      }
      storage.removeItem(`${STORAGE_PREFIX}${key}`)
    } catch {
      return null
    }
    return null
  }

  function set(key, value, ttlMs = DEFAULT_TTL_MS, now = Date.now()) {
    const entry = { value, expiresAt: now + ttlMs }
    memory.set(key, entry)
    if (storage) {
      try {
        storage.setItem(`${STORAGE_PREFIX}${key}`, JSON.stringify(entry))
      } catch {
        // Cuota de almacenamiento llena o modo privado: conserva copia en memoria.
      }
    }
    return value
  }

  function remove(key) {
    memory.delete(key)
    if (storage) {
      try {
        storage.removeItem(`${STORAGE_PREFIX}${key}`)
      } catch {
        // noop
      }
    }
  }

  function clear() {
    memory.clear()
    if (!storage) return
    try {
      const keys = []
      for (let i = 0; i < storage.length; i += 1) {
        const k = storage.key(i)
        if (k && k.startsWith(STORAGE_PREFIX)) keys.push(k)
      }
      for (const k of keys) storage.removeItem(k)
    } catch {
      // noop
    }
  }

  return { get, set, remove, clear }
}
