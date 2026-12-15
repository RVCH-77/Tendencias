// Cliente del navegador para consultar Meta Ad Library API (/api/meta/*).
import { api } from './api.js'
import { SESSION_EXPIRED } from './auth.js'

async function request(path, options = {}) {
  const res = await fetch(api(path), { credentials: 'same-origin', ...options })
  if (res.status === 401) window.dispatchEvent(new Event(SESSION_EXPIRED))
  const data = await res.json().catch(() => ({}))
  if (!res.ok) {
    const err = new Error(data.error ?? `El servidor respondió ${res.status}`)
    err.code = data.code
    err.status = res.status
    throw err
  }
  return data
}

export function metaAdLibraryUrl(query, country = 'MX') {
  const c = /^[A-Z]{2}$/i.test(String(country ?? '').trim()) ? String(country).trim().toUpperCase() : 'MX'
  return `https://www.facebook.com/ads/library/?active_status=active&ad_type=all&country=${encodeURIComponent(c)}&q=${encodeURIComponent(String(query ?? '').trim())}`
}

export function fetchMetaStatus(signal) {
  return request('/api/meta/status', { signal })
}

export function fetchMetaAds({ query, country = 'MX', limit = 8 }, signal) {
  const params = new URLSearchParams({
    q: String(query ?? '').trim(),
    country: String(country || 'MX').trim().toUpperCase(),
    limit: String(limit),
  })
  return request(`/api/meta/ads?${params}`, { signal })
}
