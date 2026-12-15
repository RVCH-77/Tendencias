// "Tendencias ahora" de Google Trends: búsquedas que se dispararon en las últimas horas
// en un país o un estado (geo=MX, geo=MX-JAL…), con tráfico aproximado y las notas de medios
// que las explican. Llega como RSS a través del intermediario.
import { api } from '../../api/api.js'
import { regionFor } from '../../utils/geo/countries.js'
import { fetchedAt, fetchOk } from '../../api/http.js'
import { safeUrl } from '../../utils/safeUrl.js'
import { parseTraffic, topicKey } from '../trendKeys.js'
import { mapLimit } from '../../utils/async.js'
import { fetchTopStories } from './googleNews.js'

// parseTraffic vive en trendKeys.js (también lo usa el servidor); se reexporta aquí.
export { parseTraffic }

// Panel representativo de varios continentes/idiomas para armar las tendencias globales reales,
// ya que el RSS de Google Trends sin `geo` devuelve únicamente el país de la IP local.
const GLOBAL_PANEL = ['US', 'GB', 'ES', 'BR', 'MX']

// Lee el RSS de Google Trends (texto XML) y devuelve los temas ordenados por tráfico.
export function parseTrendingRss(text) {
  const xml = new DOMParser().parseFromString(text, 'text/xml')
  const items = [...xml.getElementsByTagName('item')].map((item) => {
    const get = (tag, el = item) => el.getElementsByTagName(tag)[0]?.textContent?.trim() ?? ''
    const trafficLabel = get('ht:approx_traffic')
    const news = [...item.getElementsByTagName('ht:news_item')].map((n) => ({
      title: get('ht:news_item_title', n),
      url: safeUrl(get('ht:news_item_url', n)),
      source: get('ht:news_item_source', n),
    }))
    return {
      title: get('title'),
      traffic: parseTraffic(trafficLabel),
      trafficLabel,
      started: new Date(get('pubDate')),
      picture: get('ht:picture') || null,
      news, // notas que explican por qué es tendencia (puede venir vacío)
      url: `https://www.google.com/search?q=${encodeURIComponent(get('title'))}&tbm=nws`,
    }
  })
  return items.sort((a, b) => b.traffic - a.traffic)
}

// Extrae un tema corto y legible de un titular de noticias.
export function topicFromHeadline(headline = '') {
  const clean = headline
    .split(/\s+[|–—:]\s+/)[0]
    .replace(/^["«“']+|["»”']+$/g, '')
    .trim()
  const words = clean.split(/\s+/)
  return words.length > 6 ? words.slice(0, 5).join(' ') : clean
}

// region: { id: 'MX' | 'US' | '' | …, hl: 'es' }
export async function fetchTrendingNow(region, signal) {
  const res = await fetchOk(api(`/api/gtrends?geo=${region.id}&hl=${region.hl}`), { signal, source: 'Google Trends' })
  return { items: parseTrendingRss(await res.text()), updated: fetchedAt(res) }
}

// Combina las tendencias actuales de varios países clave y prioriza los temas que se repiten
// internacionalmente (hasta `maxItems`, por omisión 35).
async function fetchWorldPanel(signal, maxItems = 35) {
  const results = await mapLimit(GLOBAL_PANEL, 2, async (code) => {
    try {
      return await fetchTrendingNow({ id: code, hl: 'es' }, signal)
    } catch (e) {
      if (e.name === 'AbortError') throw e
      return null
    }
  })
  const valid = results.filter((r) => r?.items?.length)
  if (!valid.length) return null

  const byKey = new Map()
  for (const feed of valid) {
    for (const it of feed.items) {
      const k = topicKey(it.title)
      if (!k) continue
      const prev = byKey.get(k)
      if (!prev) {
        byKey.set(k, { ...it, spread: 1 })
      } else {
        prev.spread += 1
        prev.traffic = (prev.traffic ?? 0) + (it.traffic ?? 0)
        if (!prev.news?.length && it.news?.length) prev.news = it.news
        if (!prev.picture && it.picture) prev.picture = it.picture
      }
    }
  }

  const merged = [...byKey.values()]
    .sort((a, b) => b.spread - a.spread || (b.traffic ?? 0) - (a.traffic ?? 0))
    .slice(0, maxItems)
  const oldest = new Date(Math.min(...valid.map((v) => v.updated?.getTime?.() ?? Date.now())))
  return { items: merged, updated: oldest }
}

// Trae hasta `minItems` (por omisión 30) tendencias del país o del mundo:
// Google Trends RSS solo entrega ~10 temas por país, así que complementa automáticamente hasta 30
// con los temas principales de Google Noticias del mismo país sin perder los de mayor volumen arriba.
export async function fetchTrendingResilient(region, signal, { minItems = 30 } = {}) {
  const fullRegion = region?.edition ? region : regionFor(region?.id ?? '')
  let baseItems = []
  let updated = null
  let hadGtrends = false

  try {
    if (!region?.id) {
      const world = await fetchWorldPanel(signal, Math.max(minItems, 35))
      if (world?.items?.length) {
        baseItems = world.items
        updated = world.updated
        hadGtrends = true
      }
    } else {
      const res = await fetchTrendingNow(region, signal)
      if (res.items.length > 0) {
        baseItems = res.items
        updated = res.updated
        hadGtrends = true
      }
    }
  } catch (e) {
    if (e.name === 'AbortError') throw e
  }

  if (baseItems.length >= minItems) {
    return { items: baseItems, updated: updated ?? new Date() }
  }

  try {
    const stories = await fetchTopStories(signal, fullRegion)
    const seen = new Set(baseItems.map((it) => topicKey(it.title) || it.title.toLowerCase()))
    const combined = [...baseItems]
    for (const s of stories.items) {
      const topic = topicFromHeadline(s.title)
      const key = topicKey(topic) || topic.toLowerCase()
      if (!topic || seen.has(key)) continue
      seen.add(key)
      combined.push({
        title: topic,
        traffic: null,
        trafficLabel: '',
        started: s.published,
        picture: null,
        news: [{ title: s.title, url: s.url, source: s.outlet }],
        url: s.url || `https://www.google.com/search?q=${encodeURIComponent(topic)}&tbm=nws`,
        fromNews: true,
      })
      if (combined.length >= minItems) break
    }
    return {
      items: combined,
      updated: updated ?? stories.updated,
      ...(hadGtrends ? { enriched: true } : { fallback: 'gnews' }),
    }
  } catch (e) {
    if (e.name === 'AbortError') throw e
    if (baseItems.length > 0) return { items: baseItems, updated: updated ?? new Date() }
    throw e
  }
}
