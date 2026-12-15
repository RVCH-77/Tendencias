// Servicio de integración con Meta Ad Library API (https://graph.facebook.com/<ver>/ads_archive).
// Si META_ACCESS_TOKEN no está configurado, devuelve configured: false con el enlace público a
// Meta Ad Library para no romper el flujo ni requerir pago.

import { config } from '../config/index.js'
import { AppError, badRequest } from '../utils/errors.js'

const CACHE_TTL = 6 * 60 * 60_000
const MAX_CACHE_ENTRIES = 300
const TIMEOUT_MS = 12_000

const adsCache = new Map() // `${country}|${queryLower}|${limit}` → { at, value }

function normalizeCountry(raw) {
  const code = String(raw ?? '').trim().toUpperCase()
  return /^[A-Z]{2}$/.test(code) ? code : 'MX'
}

export function metaLibraryUrl(query, country = 'MX') {
  const c = normalizeCountry(country)
  const q = String(query ?? '').trim()
  return `https://www.facebook.com/ads/library/?active_status=active&ad_type=all&country=${encodeURIComponent(c)}&q=${encodeURIComponent(q)}`
}

export function isConfigured() {
  return Boolean(config.meta?.accessToken)
}

export function getStatus() {
  return {
    configured: isConfigured(),
    apiVersion: config.meta?.apiVersion || 'v21.0',
  }
}

function pruneCache() {
  if (adsCache.size <= MAX_CACHE_ENTRIES) return
  const oldestKey = adsCache.keys().next().value
  if (oldestKey !== undefined) adsCache.delete(oldestKey)
}

function clipText(raw, max = 180) {
  const s = String(raw ?? '').replace(/\s+/g, ' ').trim()
  if (!s) return ''
  return s.length > max ? `${s.slice(0, max - 1).trimEnd()}…` : s
}

export async function searchAds({ query, country = 'MX', limit = 8 } = {}) {
  const q = String(query ?? '').trim().slice(0, 120)
  if (!q) throw badRequest('Escribe un tema')

  const c = normalizeCountry(country)
  const lim = Math.min(Math.max(Number(limit) || 8, 1), 25)
  const libraryUrl = metaLibraryUrl(q, c)

  if (!isConfigured()) {
    return { configured: false, query: q, country: c, count: 0, items: [], libraryUrl }
  }

  const cacheKey = `${c}|${q.toLowerCase()}|${lim}`
  const cached = adsCache.get(cacheKey)
  if (cached && Date.now() - cached.at < CACHE_TTL) {
    return cached.value
  }

  const apiVersion = config.meta?.apiVersion || 'v21.0'
  const params = new URLSearchParams({
    access_token: config.meta.accessToken,
    ad_reached_countries: JSON.stringify([c]),
    ad_active_status: 'ACTIVE',
    ad_type: 'ALL',
    search_terms: q,
    limit: String(lim),
    fields: 'id,page_name,ad_creative_bodies,ad_snapshot_url,publisher_platforms,ad_delivery_start_time',
  })

  let res
  try {
    res = await fetch(`https://graph.facebook.com/${encodeURIComponent(apiVersion)}/ads_archive?${params}`, {
      signal: AbortSignal.timeout(TIMEOUT_MS),
      headers: { Accept: 'application/json' },
    })
  } catch (e) {
    throw new AppError(502, e.name === 'TimeoutError' ? 'Meta Ad Library tardó demasiado en responder' : `No se pudo conectar con Meta Ad Library (${e.message})`)
  }

  let data
  try {
    data = await res.json()
  } catch {
    throw new AppError(502, `Meta Ad Library devolvió una respuesta no legible (HTTP ${res.status})`)
  }

  if (!res.ok || data?.error) {
    const msg = data?.error?.message ?? `HTTP ${res.status}`
    throw new AppError(502, `Meta Ad Library respondió con error: ${msg}`)
  }

  const items = (Array.isArray(data?.data) ? data.data : []).map((ad) => ({
    id: String(ad.id ?? ''),
    pageName: String(ad.page_name ?? 'Anunciante'),
    text: clipText(Array.isArray(ad.ad_creative_bodies) ? ad.ad_creative_bodies[0] : '', 180),
    url: String(ad.ad_snapshot_url ?? libraryUrl),
    platforms: Array.isArray(ad.publisher_platforms) ? ad.publisher_platforms.map((p) => String(p)) : [],
    startedAt: ad.ad_delivery_start_time ?? null,
  }))

  const value = {
    configured: true,
    query: q,
    country: c,
    count: items.length,
    items,
    libraryUrl,
  }
  adsCache.set(cacheKey, { at: Date.now(), value })
  pruneCache()
  return value
}
