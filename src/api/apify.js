// Cliente del navegador para búsquedas públicas en redes vía Apify (/api/apify/*).
import { api } from './api.js'
import { SESSION_EXPIRED } from './auth.js'

async function request(path, options = {}) {
  const res = await fetch(api(path), { credentials: 'same-origin', ...options })
  if (res.status === 401) window.dispatchEvent(new Event(SESSION_EXPIRED))
  const data = await res.json().catch(() => ({}))
  if (!res.ok) {
    const err = new Error(data.error ?? `El servidor respondió ${res.status}`)
    err.status = res.status
    throw err
  }
  return data
}

export function fetchApifyStatus(signal) {
  return request('/api/apify/status', { signal })
}

export function searchApifyPlatform({ platform, keyword, limit = 12 }, signal) {
  return request('/api/apify/search', {
    method: 'POST',
    signal,
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ platform, keyword, limit }),
  })
}

export function searchApifyPlaces({ keyword, location, limit = 20 }, signal) {
  return request('/api/apify/places', {
    method: 'POST',
    signal,
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ keyword, location, limit }),
  })
}
