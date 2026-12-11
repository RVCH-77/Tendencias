// "Comparar términos": interés de 1 a 5 términos en el tiempo y por estado, de Google Trends.
//
// Usa las mismas consultas que la página trends.google.com/trends/explore (no hay API oficial):
//   1. explore      → describe los "widgets" de la comparación y da un token para cada uno
//   2. multiline    → interés en el tiempo (0–100: 100 = el punto más alto de todos los términos)
//   3. comparedgeo  → en todo México, por estado; dentro de un estado, por ciudad. Con un término: su interés en cada estado (0–100). Con varios:
//                     cómo se reparten las búsquedas entre ellos en cada estado (suman 100).
// Google exige la cookie que pone su página principal; sin ella responde 429.
//
// Google limita mucho estas consultas y, si son muchas, bloquea la dirección por horas (redirige
// a su captcha, google.com/sorry). Para gastar poco y aguantar los bloqueos:
//   · cada resultado se usa 6 horas (Google Trends no cambia más rápido que eso) y se guarda hasta
//     7 días: si Google no responde, se entrega el último resultado marcado como "stale",
//   · las llamadas a Google van de una en una, con una pausa entre ellas,
//   · si Google responde 429 se renueva la cookie y se reintenta una vez; si sigue, se deja de
//     preguntar 10 minutos. Si pide captcha, 1 hora (insistir solo alarga el bloqueo).

import { COMPARE_PERIODS, comparePeriod, MAX_TERMS, TERM_MAX } from '../../src/lib/comparePeriods.js'
import { isGtCategory } from '../../src/lib/categories.js'
import { STATE_BY_CODE } from '../../src/utils/geo/states.js'
import { config } from '../config/index.js'
import { AppError, badRequest } from '../utils/errors.js'
import * as dataforseoService from './dataforseoService.js'

const BASE = 'https://trends.google.com/trends'
const UA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/140.0 Safari/537.36'
const HL = 'es-419'
const TZ = 360 // minutos al oeste de UTC: hora del centro de México (UTC−6)
const MINUTE = 60_000
const CACHE_TTL = 6 * 60 * MINUTE
const STALE_MAX = 7 * 24 * 60 * MINUTE // hasta cuándo se ofrece un resultado viejo si Google no responde
const CACHE_MAX = 300
const COOKIE_TTL = 30 * MINUTE
const GAP = 1_000 // pausa entre llamadas a Google
const BACKOFF = 10 * MINUTE // si Google sigue limitando (429), cuánto se espera antes de volver a preguntar
const CAPTCHA_BACKOFF = 60 * MINUTE // si Google pide captcha (bloqueó la dirección del servidor)
const GEO_RE = /^([A-Z]{2}(-[A-Z0-9]{1,3})?)?$/
const MAX_PENDING = 20 // comparaciones distintas esperando a Google a la vez (cada una hace 2-3 llamadas)

// ---------------------------------------------------------------- validación
const clean = (raw) => (typeof raw === 'string' ? raw.trim().replace(/\s+/g, ' ') : '')

// Términos limpios, sin repetidos (sin importar mayúsculas), en el orden en que llegaron.
export function cleanTerms(raw) {
  const list = (Array.isArray(raw) ? raw : [raw]).map(clean).filter(Boolean)
  const seen = new Set()
  const terms = list.filter((t) => {
    const k = t.toLowerCase()
    if (seen.has(k)) return false
    seen.add(k)
    return true
  })
  if (!terms.length) throw badRequest('Escribe al menos un término')
  if (terms.length > MAX_TERMS) throw badRequest(`Se comparan como máximo ${MAX_TERMS} términos a la vez`)
  const long = terms.find((t) => t.length > TERM_MAX)
  if (long) throw badRequest(`«${long.slice(0, 20)}…» es muy largo (máximo ${TERM_MAX} letras)`)
  return terms
}

export function cleanPeriod(raw) {
  const p = comparePeriod(raw)
  if (!p) throw badRequest(`Periodo no válido (${COMPARE_PERIODS.map((x) => x.value).join(', ')})`)
  return p
}

export function cleanGeo(raw) {
  if (raw === '' || raw === 'WORLD' || raw === 'GLOBAL') return ''
  const geo = raw || 'MX'
  if (!GEO_RE.test(geo)) throw badRequest('Lugar no válido')
  if (geo.startsWith('MX-') && !STATE_BY_CODE[geo]) throw badRequest('Estado no válido')
  return geo
}

// Categoría de Google Trends (src/lib/categories.js → GT_CATEGORIES); 0 = todas.
export function cleanCategory(raw) {
  const cat = raw == null || raw === '' ? 0 : Number(raw)
  if (!Number.isInteger(cat) || !isGtCategory(cat)) throw badRequest('Categoría no válida')
  return cat
}

// ---------------------------------------------------------------- Google
const LIMITED = 'Google Trends está limitando las consultas en este momento. Intenta de nuevo en unos minutos.'
const BLOCKED = 'Google Trends bloqueó por un rato las consultas desde este servidor. Suele durar unas horas; mientras, puedes verlo directo en Google Trends.'

let cookie = null
let cookieAt = 0
let blockedUntil = 0
let blockedMessage = LIMITED
let queue = Promise.resolve()

const limited = (retryAfter, message = LIMITED) => new AppError(503, message, { retryAfter })
const block = (ms, message) => {
  blockedUntil = Date.now() + ms
  blockedMessage = message
  return limited(ms / 1000, message)
}

// Las llamadas a Google, de una en una y con una pausa entre ellas.
function serial(fn) {
  const run = queue.then(fn)
  queue = run.catch(() => {}).then(() => new Promise((r) => setTimeout(r, GAP)))
  return run
}

async function freshCookie() {
  const res = await fetch(`${BASE}/?geo=MX`, { headers: { 'User-Agent': UA, 'Accept-Language': 'es-MX,es;q=0.9' }, redirect: 'manual' })
  cookie = res.headers.getSetCookie().map((c) => c.split(';')[0]).join('; ')
  cookieAt = Date.now()
}

// GET a Google con la cookie; devuelve el JSON (Google lo antepone con ")]}'," para que no se
// pueda usar como script). soft: para datos extra (por ciudad): un 429 no se reintenta ni frena las
// demás consultas (Google lo responde siempre en algunos estados); el captcha sí bloquea.
async function google(path, params, { soft = false } = {}) {
  if (Date.now() < blockedUntil) throw limited(Math.ceil((blockedUntil - Date.now()) / 1000), blockedMessage)
  const url = `${BASE}/api/${path}?${new URLSearchParams({ hl: HL, tz: String(TZ), ...params })}`
  for (let attempt = 0; attempt < 2; attempt++) {
    if (!cookie || Date.now() - cookieAt > COOKIE_TTL || attempt > 0) await freshCookie()
    let res
    try {
      res = await fetch(url, { headers: { 'User-Agent': UA, 'Accept-Language': 'es-MX,es;q=0.9', Cookie: cookie }, redirect: 'manual' })
    } catch (e) {
      throw new AppError(502, `No se pudo conectar con Google Trends (${e.message})`)
    }
    // Redirige a su captcha: bloqueó la dirección de este servidor.
    if (res.status >= 300 && res.status < 400 && /\/sorry\//.test(res.headers.get('location') ?? '')) throw block(CAPTCHA_BACKOFF, BLOCKED)
    if (res.status === 429) {
      if (soft) throw new AppError(503, 'Google Trends no entregó este dato')
      continue
    }
    if (!res.ok) throw new AppError(502, `Google Trends respondió ${res.status}`)
    const text = await res.text()
    try {
      return JSON.parse(text.slice(text.indexOf('{')))
    } catch {
      throw new AppError(502, 'Google Trends respondió algo que no se pudo leer')
    }
  }
  throw block(BACKOFF, LIMITED)
}

// ---------------------------------------------------------------- comparación
// Lee la respuesta de Google y la deja en la forma que usa la página.
export function shapeResult({ terms, period, geo, timelineData, geoMapData, cityMapData }) {
  const timeline = (timelineData ?? []).map((p) => ({
    at: Number(p.time) * 1000,
    // Sin datos suficientes: Google lo marca con hasData=false y valor 0, y así lo dibuja.
    values: terms.map((_, i) => Number(p.value?.[i] ?? 0)),
    ...(p.isPartial && { partial: true }),
  }))
  const full = timeline.filter((p) => !p.partial)
  const averages = terms.map((_, i) => {
    const vals = full.map((p) => p.values[i]).filter((v) => v != null)
    return vals.length ? Math.round((vals.reduce((a, b) => a + b, 0) / vals.length) * 10) / 10 : null
  })
  // Muchos puntos sin datos (pocas búsquedas, sobre todo dentro de un estado): la página lo avisa.
  const gaps = (timelineData ?? []).reduce((n, p) => n + terms.filter((_, i) => p.hasData?.[i] === false).length, 0)
  const sparse = timeline.length > 0 && gaps / (timeline.length * terms.length) > 0.25
  const isWorld = !geo
  const states =
    !isWorld && geo === 'MX' && geoMapData
      ? geoMapData
          .filter((s) => STATE_BY_CODE[s.geoCode])
          .map((s) => ({ code: s.geoCode, values: terms.map((_, i) => (s.hasData?.[i] === false ? null : Number(s.value?.[i] ?? 0))) }))
      : null
  const countries =
    isWorld && geoMapData
      ? geoMapData
          .filter((c) => c.geoCode && c.geoName)
          .map((c) => ({
            code: c.geoCode,
            name: c.geoName,
            values: terms.map((_, i) => (c.hasData?.[i] === false ? null : Number(c.value?.[i] ?? 0))),
          }))
          .filter((c) => c.values.some((v) => v > 0))
          .sort((a, b) => {
            const sumA = a.values.reduce((s, v) => s + (v ?? 0), 0)
            const sumB = b.values.reduce((s, v) => s + (v ?? 0), 0)
            return sumB - sumA
          })
      : null
  // Subdivisiones (estados, provincias…) de cualquier país que no sea México: código ISO 3166-2 y nombre.
  const isOtherCountry = /^[A-Z]{2}$/.test(geo ?? '') && geo !== 'MX'
  const regions =
    isOtherCountry && geoMapData
      ? geoMapData
          .filter((c) => c.geoCode && c.geoName)
          .map((c) => ({
            code: c.geoCode,
            name: c.geoName,
            values: terms.map((_, i) => (c.hasData?.[i] === false ? null : Number(c.value?.[i] ?? 0))),
          }))
          .filter((c) => c.values.some((v) => v > 0))
          .sort((a, b) => (b.values[0] ?? 0) - (a.values[0] ?? 0))
      : null
  // Por ciudad: nombre y coordenadas que da Google (la página ubica el estado con el mapa).
  const cities =
    cityMapData &&
    cityMapData
      .filter((c) => c.coordinates && Number.isFinite(c.coordinates.lat) && Number.isFinite(c.coordinates.lng))
      .map((c) => ({
        name: String(c.geoName ?? '').slice(0, 100),
        lat: c.coordinates.lat,
        lng: c.coordinates.lng,
        ...(c.approxCoords && { approx: true }),
        values: terms.map((_, i) => (c.hasData?.[i] === false ? null : Number(c.value?.[i] ?? 0))),
      }))
      .filter((c) => c.name && c.values.some((v) => v > 0))
  return {
    terms,
    period: period.value,
    step: period.step,
    geo,
    timeline,
    averages,
    // Qué significan los números por estado: interés (un término) o reparto (varios).
    states: states ?? null,
    statesMode: states ? (terms.length === 1 ? 'interes' : 'reparto') : null,
    countries: countries ?? null,
    countriesMode: countries ? (terms.length === 1 ? 'interes' : 'reparto') : null,
    regions: regions ?? null,
    regionsMode: regions ? (terms.length === 1 ? 'interes' : 'reparto') : null,
    // Por ciudad (alcance 2.1): mismo significado que por estado. null = Google no la dio.
    cities: cities ?? null,
    citiesMode: cities ? (terms.length === 1 ? 'interes' : 'reparto') : null,
    hasData: timeline.some((p) => p.values.some((v) => v > 0)),
    sparse,
  }
}

async function fetchCompare(terms, period, geo, cat = 0, { allowPaidFallback = false, forceDfs = false } = {}) {
  const byCityHint = Boolean(geo && geo.includes('-'))
  const isMexicoGeo = geo === 'MX' || geo.startsWith('MX-')
  const preferDfs = forceDfs || (isMexicoGeo && config.dataforseo.trendsPrimaryMx)

  if (preferDfs && dataforseoService.isConfigured()) {
    try {
      const dfs = await dataforseoService.exploreGoogleTrends({ terms, periodValue: period.value, geo, cat })
      if (dfs?.timelineData?.length) {
        return {
          ...shapeResult({
            terms,
            period,
            geo,
            timelineData: dfs.timelineData,
            geoMapData: byCityHint ? null : dfs.geoMapData,
            cityMapData: byCityHint ? dfs.cityMapData : null,
          }),
          ...(dfs.relatedQueries && { relatedQueries: dfs.relatedQueries }),
          cat,
          source: 'dataforseo',
        }
      }
    } catch (dfsErr) {
      if (forceDfs) throw dfsErr
      console.warn('[comparar] DataForSEO falló, intentando Google directo:', dfsErr.message)
    }
  }

  let widgets = []
  let timeline = null
  try {
    const req = { comparisonItem: terms.map((keyword) => ({ keyword, geo, time: period.time })), category: cat, property: '' }
    const exp = await serial(() => google('explore', { req: JSON.stringify(req) }))
    widgets = exp.widgets ?? []
    const ts = widgets.find((w) => w.id === 'TIMESERIES')
    if (!ts) throw new AppError(502, 'Google Trends no devolvió la serie de tiempo')
    timeline = await serial(() => google('widgetdata/multiline', { req: JSON.stringify(ts.request), token: ts.token }))
  } catch (googleErr) {
    if (allowPaidFallback && dataforseoService.isConfigured()) {
      try {
        const dfs = await dataforseoService.exploreGoogleTrends({ terms, periodValue: period.value, geo, cat })
        if (dfs?.timelineData?.length) {
          return {
            ...shapeResult({
              terms,
              period,
              geo,
              timelineData: dfs.timelineData,
              geoMapData: byCityHint ? null : dfs.geoMapData,
              cityMapData: byCityHint ? dfs.cityMapData : null,
            }),
            ...(dfs.relatedQueries && { relatedQueries: dfs.relatedQueries }),
            cat,
            source: 'dataforseo',
          }
        }
      } catch {
        // Si DataForSEO tampoco pudo responder (p. ej. falta verificación), conservamos el aviso original.
      }
    }
    throw googleErr
  }

  // Mapa: en todo México Google lo da por estado; dentro de un estado, por ciudad (resolution CITY,
  // así viene en el widget). Google ya no acepta cambiar la resolución con el mismo token (responde
  // 429), así que las ciudades de todo el país no se pueden pedir: se eligen por estado.
  const map = widgets.find((w) => w.id === 'GEO_MAP')
  const byCity = map?.request?.resolution === 'CITY' || byCityHint
  let geoData = null
  if (map) {
    try {
      geoData = await serial(() => google('widgetdata/comparedgeo', { req: JSON.stringify(map.request), token: map.token }, { soft: byCity }))
    } catch (e) {
      // Por ciudad es un extra: si falla, la comparación sale igual (sin ciudades).
      if (!byCity) throw e
      console.warn('[comparar] Sin datos por ciudad:', e.message)
    }
  }
  const citiesMissing = byCity && !geoData
  return {
    ...shapeResult({
      terms,
      period,
      geo,
      timelineData: timeline.default?.timelineData,
      geoMapData: byCity ? null : geoData?.default?.geoMapData,
      cityMapData: byCity ? geoData?.default?.geoMapData : null,
    }),
    // Dentro de un estado Google no entregó el mapa por ciudad (la página lo avisa).
    ...(citiesMissing && { citiesMissing: true }),
    cat,
  }
}

const cache = new Map() // llave → { time, result }
const pending = new Map() // llave → promesa (dos personas pidiendo lo mismo a la vez: una sola consulta)

// → { terms, period, step, geo, timeline: [{ at, values, partial? }], averages, states, statesMode,
//     hasData, sparse, updatedAt, stale? }
export async function compare({ terms: rawTerms, period: rawPeriod, geo: rawGeo, cat: rawCat, allowPaidFallback = false, forceDfs = false }, now = Date.now()) {
  const terms = cleanTerms(rawTerms)
  const period = cleanPeriod(rawPeriod)
  const geo = cleanGeo(rawGeo)
  const cat = cleanCategory(rawCat)
  const key = JSON.stringify([terms.map((t) => t.toLowerCase()), period.value, geo, cat])

  const hit = cache.get(key)
  if (!forceDfs && hit && now - hit.time < CACHE_TTL) return { ...hit.result, terms, updatedAt: hit.time }
  if (forceDfs && hit && hit.result.cities?.length && now - hit.time < CACHE_TTL) return { ...hit.result, terms, updatedAt: hit.time }
  if (hit && now - hit.time >= STALE_MAX) cache.delete(key)
  const pendingKey = forceDfs ? `${key}:dfs` : key
  if (!pending.has(pendingKey)) {
    // Muchas en espera: la cola de Google tardaría minutos y Google acabaría bloqueando al servidor.
    if (pending.size >= MAX_PENDING) throw limited(60, 'Hay muchas comparaciones en curso. Intenta de nuevo en un minuto.')
    pending.set(
      pendingKey,
      fetchCompare(terms, period, geo, cat, { allowPaidFallback, forceDfs })
        .then((result) => {
          if (cache.size >= CACHE_MAX) cache.delete(cache.keys().next().value)
          cache.set(key, { time: Date.now(), result })
          return result
        })
        .finally(() => pending.delete(pendingKey)),
    )
  }
  let result
  try {
    result = await pending.get(pendingKey)
  } catch (e) {
    // Google no responde: el último resultado de la semana, marcado como viejo.
    const old = cache.get(key)
    if (old && e.status >= 500) return { ...old.result, terms, updatedAt: old.time, stale: true }
    throw e
  }
  return { ...result, terms, updatedAt: cache.get(key)?.time ?? Date.now() }
}
