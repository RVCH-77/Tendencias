// Integración segura con Apify (solo servidor — APIFY_TOKEN nunca llega al navegador).
// Permite buscar publicaciones públicas reales de TikTok, Instagram, Facebook y X (Twitter)
// con caché en memoria (24 h por omisión) para cuidar el saldo de Apify.

import { config } from '../config/index.js'
import { AppError } from '../utils/errors.js'

const SUPPORTED_PLATFORMS = ['tiktok', 'instagram', 'facebook', 'x']
const cache = new Map() // key → { expiresAt, payload }

export const isConfigured = () => Boolean(config.apify.token)

export function getStatus() {
  return {
    configured: isConfigured(),
    platforms: SUPPORTED_PLATFORMS,
    actors: config.apify.actors,
  }
}

function buildActorInput(platform, keyword, limit) {
  const clean = String(keyword ?? '').trim()
  const hashtag = clean
    .replace(/^#+/, '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^\p{L}\p{N}]/gu, '')
    .toLowerCase()
  const max = Math.max(1, Math.min(50, Number(limit) || 25))

  if (platform === 'tiktok') {
    return {
      searchQueries: [clean],
      resultsPerPage: max,
      shouldDownloadVideos: false,
      shouldDownloadCovers: false,
    }
  }
  if (platform === 'instagram') {
    if (config.apify.actors.instagram.includes('search-scraper')) {
      return {
        search: clean,
        searchType: 'hashtag',
        searchLimit: max,
        enhanceUserSearchWithFacebookPage: false,
      }
    }
    return {
      hashtags: [hashtag || clean],
      resultsLimit: max,
    }
  }
  if (platform === 'facebook') {
    return {
      startUrls: [{ url: `https://www.facebook.com/search/posts/?q=${encodeURIComponent(clean)}` }],
      resultsLimit: max,
    }
  }
  // X (Twitter)
  return {
    searchTerms: [clean],
    maxItems: max,
    sort: 'Latest',
    tweetLanguage: 'es',
  }
}

function normalizeItem(platform, raw) {
  if (!raw || typeof raw !== 'object') return null
  if (platform === 'tiktok') {
    const url = raw.webVideoUrl || raw.url || ''
    if (!url) return null
    return {
      platform,
      title: String(raw.text || raw.desc || raw.title || 'Video en TikTok').slice(0, 220),
      outlet: raw.authorMeta?.nickName || raw.authorMeta?.name || raw.author || 'TikTok',
      url,
      published: raw.createTimeISO || (raw.createTime ? new Date(raw.createTime * 1000).toISOString() : null),
      thumbnail: raw.videoMeta?.coverUrl || raw.covers?.default || null,
      views: Number(raw.playCount ?? raw.stats?.playCount ?? 0) || null,
      likes: Number(raw.diggCount ?? raw.stats?.diggCount ?? 0) || null,
      comments: Number(raw.commentCount ?? raw.stats?.commentCount ?? 0) || null,
      isApifyDirect: true,
    }
  }
  if (platform === 'instagram') {
    // Soporta tanto apify/instagram-search-scraper (hashtags/lugares/usuarios/reels)
    // como apify/instagram-hashtag-scraper (posts).
    if (raw.name && !raw.caption && (raw.postsCount != null || raw.url?.includes('/explore/tags/'))) {
      const url = raw.url || `https://www.instagram.com/explore/tags/${encodeURIComponent(raw.name)}/`
      return {
        platform,
        title: `#${raw.name}${raw.postsCount ? ` · ${Number(raw.postsCount).toLocaleString('es-MX')} publicaciones` : ''}`,
        outlet: 'Instagram Hashtag',
        url,
        published: null,
        thumbnail: raw.profilePicUrl || null,
        views: Number(raw.postsCount ?? 0) || null,
        likes: null,
        comments: null,
        isApifyDirect: true,
      }
    }
    const url = raw.url || (raw.shortCode ? `https://www.instagram.com/p/${raw.shortCode}/` : raw.username ? `https://www.instagram.com/${raw.username}/` : '')
    if (!url) return null
    return {
      platform,
      title: String(raw.caption || raw.biography || raw.fullName || raw.alt || raw.name || 'Resultado en Instagram').slice(0, 220),
      outlet: raw.ownerUsername || raw.username || raw.ownerFullName || 'Instagram',
      url,
      published: raw.timestamp || raw.takenAt || null,
      thumbnail: raw.displayUrl || raw.thumbnailUrl || raw.profilePicUrl || null,
      views: Number(raw.videoViewCount ?? raw.videoPlayCount ?? raw.followersCount ?? 0) || null,
      likes: Number(raw.likesCount ?? 0) || null,
      comments: Number(raw.commentsCount ?? 0) || null,
      isApifyDirect: true,
    }
  }
  if (platform === 'facebook') {
    const url = raw.url || raw.postUrl || raw.topLevelUrl || ''
    if (!url) return null
    return {
      platform,
      title: String(raw.text || raw.message || raw.title || 'Publicación en Facebook').slice(0, 220),
      outlet: raw.pageName || raw.user?.name || raw.author || 'Facebook',
      url,
      published: raw.time || raw.timestamp || null,
      thumbnail: raw.media?.[0]?.thumbnail || raw.thumbnail || null,
      views: Number(raw.views ?? 0) || null,
      likes: Number(raw.likes ?? raw.reactionsCount ?? 0) || null,
      comments: Number(raw.comments ?? raw.commentsCount ?? 0) || null,
      isApifyDirect: true,
    }
  }
  // X (Twitter)
  const url = raw.url || raw.twitterUrl || (raw.id ? `https://x.com/i/web/status/${raw.id}` : '')
  if (!url) return null
  return {
    platform,
    title: String(raw.text || raw.fullText || 'Post en X').slice(0, 220),
    outlet: raw.author?.userName ? `@${raw.author.userName}` : raw.author?.name || 'X',
    url,
    published: raw.createdAt || null,
    thumbnail: raw.media?.[0]?.media_url_https || null,
    views: Number(raw.viewCount ?? 0) || null,
    likes: Number(raw.likeCount ?? raw.favoriteCount ?? 0) || null,
    comments: Number(raw.replyCount ?? 0) || null,
    isApifyDirect: true,
  }
}

export async function searchPlatform({ platform, keyword, limit = 12 }) {
  const cleanPlatform = String(platform ?? '').toLowerCase().trim()
  if (!SUPPORTED_PLATFORMS.includes(cleanPlatform)) {
    throw new AppError(400, 'Plataforma no soportada. Usa: tiktok, instagram, facebook o x.')
  }
  const cleanKeyword = String(keyword ?? '').trim()
  if (!cleanKeyword) {
    throw new AppError(400, 'Escribe un tema o palabra clave para buscar.')
  }
  if (!isConfigured()) {
    throw new AppError(503, 'APIFY_TOKEN no está configurado en el archivo .env del servidor.')
  }

  const max = Math.max(1, Math.min(50, Number(limit) || 25))
  const cacheKey = `${cleanPlatform}|${cleanKeyword.toLowerCase()}|${max}`
  const hit = cache.get(cacheKey)
  if (hit && hit.expiresAt > Date.now()) {
    return { ...hit.payload, cached: true }
  }

  const actor = config.apify.actors[cleanPlatform]
  const actorInput = buildActorInput(cleanPlatform, cleanKeyword, max)
  const endpoint = `https://api.apify.com/v2/acts/${encodeURIComponent(actor)}/run-sync-get-dataset-items?token=${encodeURIComponent(config.apify.token)}&format=json&clean=true`

  const controller = new AbortController()
  const timer = setTimeout(() => controller.abort(), 90_000)

  let res
  try {
    res = await fetch(endpoint, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(actorInput),
      signal: controller.signal,
    })
  } catch (err) {
    if (err.name === 'AbortError') {
      throw new AppError(504, `Apify tardó demasiado en responder para ${cleanPlatform}. Intenta de nuevo en unos segundos.`)
    }
    throw new AppError(502, `No se pudo conectar con Apify: ${err.message}`)
  } finally {
    clearTimeout(timer)
  }

  if (!res.ok) {
    const text = await res.text().catch(() => '')
    const detail = text.slice(0, 180)
    throw new AppError(res.status === 401 ? 401 : 502, `Apify respondió ${res.status}${detail ? `: ${detail}` : ''}`)
  }

  const rawItems = await res.json().catch(() => [])
  const items = (Array.isArray(rawItems) ? rawItems : [])
    .map((raw) => normalizeItem(cleanPlatform, raw))
    .filter(Boolean)
    .slice(0, max)

  const payload = {
    platform: cleanPlatform,
    keyword: cleanKeyword,
    actor,
    items,
    fetchedAt: new Date().toISOString(),
    cached: false,
  }
  cache.set(cacheKey, { expiresAt: Date.now() + config.apify.cacheMs, payload })
  return payload
}

// Búsqueda hiperlocal real con coordenadas lat/lng usando compass/crawler-google-places.
// Permite clasificar resultados reales en Zona Norte, Sur, Este y Oeste de un municipio.
export async function searchPlaces({ keyword, location, limit = 20 }) {
  const cleanKeyword = String(keyword ?? '').trim()
  const cleanLocation = String(location ?? '').trim()
  if (!cleanKeyword || !cleanLocation) {
    throw new AppError(400, 'Se requieren keyword y location para buscar lugares por zona.')
  }
  if (!isConfigured()) {
    throw new AppError(503, 'APIFY_TOKEN no está configurado en el archivo .env del servidor.')
  }

  const max = Math.max(4, Math.min(40, Number(limit) || 20))
  const cacheKey = `places|${cleanLocation.toLowerCase()}|${cleanKeyword.toLowerCase()}|${max}`
  const hit = cache.get(cacheKey)
  if (hit && hit.expiresAt > Date.now()) {
    return { ...hit.payload, cached: true }
  }

  const actor = config.apify.actors.places
  const endpoint = `https://api.apify.com/v2/acts/${encodeURIComponent(actor)}/run-sync-get-dataset-items?token=${encodeURIComponent(config.apify.token)}&format=json&clean=true`

  const controller = new AbortController()
  const timer = setTimeout(() => controller.abort(), 90_000)

  let res
  try {
    res = await fetch(endpoint, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        searchStringsArray: [cleanKeyword],
        locationQuery: cleanLocation,
        maxCrawledPlacesPerSearch: max,
        language: 'es',
      }),
      signal: controller.signal,
    })
  } catch (err) {
    if (err.name === 'AbortError') {
      throw new AppError(504, 'Apify Google Places tardó demasiado en responder. Intenta de nuevo.')
    }
    throw new AppError(502, `No se pudo conectar con Apify Google Places: ${err.message}`)
  } finally {
    clearTimeout(timer)
  }

  if (!res.ok) {
    const text = await res.text().catch(() => '')
    const detail = text.slice(0, 180)
    throw new AppError(res.status === 401 ? 401 : 502, `Apify Places respondió ${res.status}${detail ? `: ${detail}` : ''}`)
  }

  const rawItems = await res.json().catch(() => [])
  const places = (Array.isArray(rawItems) ? rawItems : [])
    .map((p) => {
      const lat = Number(p?.location?.lat ?? p?.lat)
      const lng = Number(p?.location?.lng ?? p?.lng)
      if (!Number.isFinite(lat) || !Number.isFinite(lng)) return null
      return {
        title: String(p.title || p.name || 'Lugar').trim(),
        category: p.categoryName || p.categories?.[0] || '',
        address: p.address || p.street || '',
        neighborhood: p.neighborhood || '',
        lat,
        lng,
        rating: Number(p.totalScore ?? 0) || null,
        reviews: Number(p.reviewsCount ?? 0) || 0,
        url: p.url || '',
      }
    })
    .filter(Boolean)

  // Clasifica cada lugar en cuadrante cardinal respecto al centro promedio de los puntos reales.
  let center = null
  const zones = { norte: [], sur: [], este: [], oeste: [] }
  if (places.length > 0) {
    const avgLat = places.reduce((a, p) => a + p.lat, 0) / places.length
    const avgLng = places.reduce((a, p) => a + p.lng, 0) / places.length
    center = { lat: avgLat, lng: avgLng }
    for (const p of places) {
      const dLat = p.lat - avgLat
      const dLng = p.lng - avgLng
      let zone = 'norte'
      if (Math.abs(dLat) >= Math.abs(dLng)) zone = dLat >= 0 ? 'norte' : 'sur'
      else zone = dLng >= 0 ? 'este' : 'oeste'
      zones[zone].push({ ...p, zone })
    }
  }

  const payload = {
    keyword: cleanKeyword,
    location: cleanLocation,
    actor,
    center,
    places,
    zones,
    fetchedAt: new Date().toISOString(),
    cached: false,
  }
  cache.set(cacheKey, { expiresAt: Date.now() + config.apify.cacheMs, payload })
  return payload
}
