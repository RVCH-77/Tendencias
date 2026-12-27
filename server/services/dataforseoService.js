// Servicio de integración con DataForSEO v3 (https://api.dataforseo.com):
//   · Catálogo gratuito de estados, municipios y ciudades de México (/v3/keywords_data/google_ads/locations/mx).
//   · Volumen real mensual de búsqueda por país, estado o municipio (/v3/keywords_data/google_ads/search_volume/live).
//   · Descubrimiento de lo que más busca la gente en un municipio/estado (/v3/keywords_data/google_ads/keywords_for_keywords/live).
//   · Respaldo sin bloqueos 429/captcha para Google Trends y desglose por ciudad (/v3/keywords_data/google_trends/explore/live).
//
// Cuidado del saldo:
//   · Las credenciales viven solo en el servidor (.env → config.dataforseo).
//   · El catálogo geográfico cuesta $0.00 y se persiste en disco + memoria.
//   · Los volúmenes por palabra clave y localidad se guardan 24 horas en caché (Google Ads cambia una vez al mes).
//   · Las consultas en lote agrupan hasta 100 temas en una sola petición.

import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import {
  BUILTIN_MUNICIPALITIES,
  findCityCoords,
  matchStateCode,
  mergeMunicipalities,
  MEXICO_LOCATION_CODE,
  normLocKey,
  STATE_DFS_NAME,
  stateCentroid,
} from '../../src/utils/geo/mxLocations.js'
import {
  buildMunicipalityZones,
  cleanMunicipalityName,
  extractZoneTopics,
  matchNeighborhoodsForMunicipality,
} from '../../src/utils/geo/municipalityZones.js'
import { STATE_BY_CODE, STATES } from '../../src/utils/geo/states.js'
import { config } from '../config/index.js'
import { AppError, badRequest } from '../utils/errors.js'
import { getFeed } from './feedsService.js'

const MINUTE = 60_000
const HOUR = 60 * MINUTE
const VOL_TTL = 24 * HOUR
const DISCOVER_TTL = 24 * HOUR
const TRENDS_TTL = 6 * HOUR
const LOCS_TTL = 7 * 24 * HOUR
const STATUS_TTL = 2 * MINUTE
const TIMEOUT_MS = 25_000
const TRENDS_TIMEOUT_MS = 65_000

const DATA_DIR = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../data')
const LOCS_CACHE_FILE = path.join(DATA_DIR, 'mx-dfs-locations.json')

const volumeCache = new Map() // `${locKey}|${kwNorm}` → { at, item }
const discoverCache = new Map() // `${locKey}|${seedsKey}` → { at, result }
const trendsCache = new Map() // key → { at, result }
const demoCache = new Map() // `${locKey}|${kwNorm}` → { at, result }
const serpCache = new Map() // `${locKey}|${kwNorm}` → { at, result }
const autoCache = new Map() // `${locKey}|${kwNorm}` → { at, result }
const sentCache = new Map() // kwNorm → { at, result }
const inflight = new Map() // key → Promise

let statusCache = null // { at, value }
let locationsCache = null // { at, live, verifyRequired, stateCodes, byState, totalMunicipalities }

function authHeader() {
  const { basicAuth, login, password } = config.dataforseo
  if (basicAuth) return `Basic ${basicAuth.replace(/^Basic\s+/i, '')}`
  if (login && password) return `Basic ${Buffer.from(`${login}:${password}`).toString('base64')}`
  return null
}

export function isConfigured() {
  return Boolean(authHeader())
}

function hostUrl() {
  return config.dataforseo.sandbox ? 'https://sandbox.dataforseo.com' : 'https://api.dataforseo.com'
}

// Limpia un término para Google Ads (máx. 80 caracteres, máx. 10 palabras, sin signos que Google rechaza con 40501).
export function cleanAdsKeyword(raw) {
  const cleaned = String(raw ?? '')
    .replace(/[^\p{L}\p{N}\s\-+&']/gu, ' ')
    .replace(/\s+/g, ' ')
    .trim()
  if (!cleaned) return ''
  const words = cleaned.split(' ').slice(0, 10)
  let out = ''
  for (const w of words) {
    const next = out ? `${out} ${w}` : w
    if (next.length > 80) break
    out = next
  }
  return out.toLowerCase()
}

function mapDfsError(statusCode, statusMessage) {
  const code = Number(statusCode)
  const msg = String(statusMessage ?? 'Error en DataForSEO')
  if (code === 40104) {
    return new AppError(
      503,
      'Falta completar la verificación de tu cuenta en el panel de DataForSEO (https://app.dataforseo.com/) para desbloquear las consultas de datos. Tu acceso y tu saldo de $1.00 USD ya están reconocidos.',
      { code: 'DFS_VERIFY_REQUIRED' },
    )
  }
  if (code === 40100 || code === 40101 || code === 40102) {
    return new AppError(502, 'Credenciales de DataForSEO rechazadas. Verifica DATAFORSEO_LOGIN y DATAFORSEO_PASSWORD en .env.', {
      code: 'DFS_AUTH_ERROR',
    })
  }
  if (code === 40200 || code === 40201 || code === 40202) {
    return new AppError(402, 'Tu saldo de DataForSEO se agotó para esta consulta. Puedes recargar o activar DATAFORSEO_SANDBOX=true en .env.', {
      code: 'DFS_NO_BALANCE',
    })
  }
  if (code === 42900 || code === 42901) {
    return new AppError(429, 'DataForSEO alcanzó el límite temporal de peticiones por minuto. Intenta en unos segundos.', {
      retryAfter: 15,
    })
  }
  return new AppError(502, `DataForSEO respondió (${code}): ${msg}`)
}

async function dfsRequest(endpoint, { method = 'GET', body = null, timeoutMs = TIMEOUT_MS } = {}) {
  const auth = authHeader()
  if (!auth) {
    throw new AppError(503, 'DataForSEO no está configurado en .env (DATAFORSEO_LOGIN y DATAFORSEO_PASSWORD).', {
      code: 'DFS_NOT_CONFIGURED',
    })
  }
  let res
  try {
    res = await fetch(`${hostUrl()}${endpoint}`, {
      method,
      signal: AbortSignal.timeout(timeoutMs),
      headers: {
        Authorization: auth,
        Accept: 'application/json',
        ...(body ? { 'Content-Type': 'application/json' } : {}),
      },
      ...(body ? { body: JSON.stringify(body) } : {}),
    })
  } catch (e) {
    throw new AppError(502, e.name === 'TimeoutError' ? 'DataForSEO tardó demasiado en responder' : `No se pudo conectar con DataForSEO (${e.message})`)
  }

  let data
  try {
    data = await res.json()
  } catch {
    throw new AppError(502, `DataForSEO devolvió una respuesta no legible (HTTP ${res.status})`)
  }

  if (data?.status_code && data.status_code !== 20000) {
    throw mapDfsError(data.status_code, data.status_message)
  }
  const task = data?.tasks?.[0]
  if (task && task.status_code && task.status_code !== 20000) {
    throw mapDfsError(task.status_code, task.status_message)
  }
  return {
    cost: Number(data?.cost ?? task?.cost ?? 0),
    result: task?.result ?? [],
    rawTask: task ?? null,
  }
}

function dedupeInflight(key, fn) {
  if (inflight.has(key)) return inflight.get(key)
  const p = Promise.resolve().then(fn).finally(() => inflight.delete(key))
  inflight.set(key, p)
  return p
}

// ---------------------------------------------------------------- Estado de cuenta ($0.00)
export async function accountStatus(now = Date.now()) {
  if (!isConfigured()) {
    return { configured: false, sandbox: config.dataforseo.sandbox, balance: null, verifyRequired: false }
  }
  if (statusCache && now - statusCache.at < STATUS_TTL) return statusCache.value
  return dedupeInflight('status', async () => {
    const { result } = await dfsRequest('/v3/appendix/user_data')
    const info = result?.[0] ?? {}
    const value = {
      configured: true,
      sandbox: config.dataforseo.sandbox,
      balance: info?.money?.balance ?? null,
      totalDeposited: info?.money?.total ?? null,
      verifyRequired: Boolean(locationsCache?.verifyRequired),
    }
    statusCache = { at: Date.now(), value }
    return value
  })
}

// ---------------------------------------------------------------- Catálogo municipal de México ($0.00)
function parseRawMxLocations(rawItems) {
  const byCode = new Map()
  for (const it of rawItems) {
    if (it?.location_code) byCode.set(it.location_code, it)
  }

  const stateCodes = {} // 'MX-JAL' → location_code numérico
  const codeToState = new Map() // location_code estatal → 'MX-JAL'

  for (const it of rawItems) {
    const type = String(it.location_type ?? '')
    const parts = String(it.location_name ?? '').split(',').map((s) => s.trim())
    if (type === 'State' || type === 'Province' || (parts.length === 2 && normLocKey(parts[1]) === 'mexico')) {
      const st = matchStateCode(parts[0])
      if (st && !stateCodes[st]) {
        stateCodes[st] = it.location_code
        codeToState.set(it.location_code, st)
      }
    }
  }

  const liveByState = Object.fromEntries(STATES.map((s) => [s.code, []]))
  const neighborhoodsByState = Object.fromEntries(STATES.map((s) => [s.code, []]))
  const postalCodesCountByState = Object.fromEntries(STATES.map((s) => [s.code, 0]))
  for (const it of rawItems) {
    const type = String(it.location_type ?? '')
    if (type === 'Country' || type === 'State' || type === 'Province') continue
    let st = codeToState.get(it.location_code_parent) ?? null
    if (!st && it.location_code_parent && byCode.has(it.location_code_parent)) {
      const parent = byCode.get(it.location_code_parent)
      st = codeToState.get(parent.location_code_parent) ?? matchStateCode(String(parent.location_name ?? '').split(',')[0])
    }
    const parts = String(it.location_name ?? '').split(',').map((s) => s.trim())
    if (!st && parts.length >= 3) {
      st = matchStateCode(parts[parts.length - 2])
    }
    if (!st && parts.length >= 2) {
      st = matchStateCode(parts[parts.length - 2])
    }
    if (!st || !liveByState[st]) continue
    if (type === 'Postal Code') {
      postalCodesCountByState[st] = (postalCodesCountByState[st] ?? 0) + 1
      continue
    }
    const entry = {
      name: parts[0],
      locationName: it.location_name,
      locationCode: it.location_code,
      locationType: type,
      stateCode: st,
    }
    if (type === 'Neighborhood' || type === 'Borough') {
      neighborhoodsByState[st].push(entry)
    }
    liveByState[st].push(entry)
  }

  const byState = Object.fromEntries(STATES.map((s) => [s.code, mergeMunicipalities(s.code, liveByState[s.code])]))
  const totalMunicipalities = Object.values(byState).reduce((n, list) => n + list.length, 0)
  return { stateCodes, byState, neighborhoodsByState, postalCodesCountByState, totalMunicipalities }
}

function loadDiskLocations() {
  try {
    if (!fs.existsSync(LOCS_CACHE_FILE)) return null
    const raw = JSON.parse(fs.readFileSync(LOCS_CACHE_FILE, 'utf8'))
    if (Array.isArray(raw?.items) && raw.items.length > 0) return raw
  } catch {
    // Si el archivo caché está corrupto se ignora y se vuelve a pedir.
  }
  return null
}

function saveDiskLocations(items) {
  try {
    fs.mkdirSync(DATA_DIR, { recursive: true })
    fs.writeFileSync(LOCS_CACHE_FILE, JSON.stringify({ savedAt: Date.now(), items }))
  } catch {
    // En entornos de solo lectura continúa en memoria.
  }
}

export async function getMxLocations(now = Date.now()) {
  if (locationsCache && locationsCache.live && now - locationsCache.at < LOCS_TTL) return locationsCache
  if (locationsCache && !locationsCache.live && now - locationsCache.at < 60_000) return locationsCache

  const disk = !locationsCache ? loadDiskLocations() : null
  if (disk && now - (disk.savedAt ?? 0) < LOCS_TTL) {
    const parsed = parseRawMxLocations(disk.items)
    locationsCache = { at: disk.savedAt, live: true, verifyRequired: false, ...parsed }
    return locationsCache
  }

  if (!isConfigured()) {
    const fallbackByState = Object.fromEntries(STATES.map((s) => [s.code, mergeMunicipalities(s.code, [])]))
    const totalMunicipalities = Object.values(fallbackByState).reduce((n, l) => n + l.length, 0)
    return { at: now, live: false, configured: false, verifyRequired: false, stateCodes: {}, byState: fallbackByState, totalMunicipalities }
  }

  return dedupeInflight('mx-locations', async () => {
    try {
      const { result } = await dfsRequest('/v3/keywords_data/google_ads/locations/mx')
      if (Array.isArray(result) && result.length > 0) {
        saveDiskLocations(result)
        const parsed = parseRawMxLocations(result)
        locationsCache = { at: Date.now(), live: true, configured: true, verifyRequired: false, ...parsed }
        if (statusCache) statusCache.value.verifyRequired = false
        return locationsCache
      }
    } catch (e) {
      const verifyRequired = e.code === 'DFS_VERIFY_REQUIRED'
      const fallbackByState = Object.fromEntries(STATES.map((s) => [s.code, mergeMunicipalities(s.code, [])]))
      const totalMunicipalities = Object.values(fallbackByState).reduce((n, l) => n + l.length, 0)
      locationsCache = {
        at: Date.now(),
        live: false,
        configured: true,
        verifyRequired,
        warning: e.message,
        stateCodes: {},
        byState: fallbackByState,
        totalMunicipalities,
      }
      if (statusCache) statusCache.value.verifyRequired = verifyRequired
      return locationsCache
    }
    const fallbackByState = Object.fromEntries(STATES.map((s) => [s.code, mergeMunicipalities(s.code, [])]))
    const totalMunicipalities = Object.values(fallbackByState).reduce((n, l) => n + l.length, 0)
    locationsCache = { at: Date.now(), live: false, configured: true, verifyRequired: false, stateCodes: {}, byState: fallbackByState, totalMunicipalities }
    return locationsCache
  })
}

// Resuelve el destino geográfico exacto (País, Estado o Municipio) para enviar a Google Ads / DataForSEO.
async function resolveTargetLocation({ stateCode, municipalityId, locationCode, locationName }) {
  const locs = await getMxLocations()
  if (locs.verifyRequired) {
    throw mapDfsError(40104, 'Verification required')
  }

  // 1. Municipio específico seleccionado por ID o código
  if (municipalityId || locationCode || locationName) {
    if (stateCode && !STATE_BY_CODE[stateCode]) throw badRequest('Estado no válido')
    const pool = stateCode ? (locs.byState[stateCode] ?? []) : Object.values(locs.byState).flat()
    const found = pool.find(
      (m) =>
        (municipalityId && m.id === municipalityId) ||
        (locationCode && Number(m.locationCode) === Number(locationCode)) ||
        (locationName && normLocKey(m.locationName) === normLocKey(locationName)) ||
        (locationName && normLocKey(m.name) === normLocKey(locationName)),
    )
    if (found) {
      return {
        level: 'municipio',
        stateCode: found.stateCode,
        municipalityId: found.id,
        label: `${found.name}, ${STATE_BY_CODE[found.stateCode]?.short ?? found.stateCode}`,
        target: found.locationCode ? { location_code: Number(found.locationCode) } : { location_name: found.locationName },
        cacheKey: found.locationCode ? `code:${found.locationCode}` : `name:${normLocKey(found.locationName)}`,
      }
    }
    if (locationCode && Number.isInteger(Number(locationCode))) {
      return {
        level: 'municipio',
        stateCode: stateCode || null,
        municipalityId: `dfs:${locationCode}`,
        label: locationName || `Ubicación #${locationCode}`,
        target: { location_code: Number(locationCode) },
        cacheKey: `code:${locationCode}`,
      }
    }
    // Municipio elegido en el submapa que no está en el catálogo: se intenta por su nombre oficial
    // ("Municipio,Estado,Mexico"). Si Google Ads no lo reconoce, DataForSEO responde con error claro.
    if (locationName && /^[\p{L}\p{N} .'-]{2,80},[\p{L} .'-]{2,60},Mexico$/u.test(locationName)) {
      return {
        level: 'municipio',
        stateCode: stateCode || null,
        municipalityId: null,
        label: `${locationName.split(',')[0]}, ${STATE_BY_CODE[stateCode]?.short ?? ''}`.replace(/, $/, ''),
        target: { location_name: locationName },
        cacheKey: `name:${normLocKey(locationName)}`,
      }
    }
  }

  // 2. Nivel Estado (los 32 estados)
  if (stateCode) {
    if (!STATE_BY_CODE[stateCode]) throw badRequest('Estado no válido')
    const stCode = locs.stateCodes[stateCode]
    const dfsName = STATE_DFS_NAME[stateCode]
    return {
      level: 'estado',
      stateCode,
      municipalityId: null,
      label: STATE_BY_CODE[stateCode].name,
      target: stCode ? { location_code: Number(stCode) } : { location_name: dfsName },
      cacheKey: stCode ? `code:${stCode}` : `state:${stateCode}`,
    }
  }

  // 3. Nivel País (Todo México)
  return {
    level: 'pais',
    stateCode: null,
    municipalityId: null,
    label: 'Todo México',
    target: { location_code: MEXICO_LOCATION_CODE },
    cacheKey: `code:${MEXICO_LOCATION_CODE}`,
  }
}

function shapeVolumeItem(raw, originalTitle) {
  const info = raw?.keyword_info ?? raw ?? {}
  const monthlyRaw = Array.isArray(raw?.monthly_searches) ? raw.monthly_searches : Array.isArray(info?.monthly_searches) ? info.monthly_searches : []
  const monthly = [...monthlyRaw]
    .filter((m) => m && Number.isFinite(Number(m.year)) && Number.isFinite(Number(m.month)))
    .sort((a, b) => a.year - b.year || a.month - b.month)
    .slice(-12)
    .map((m) => ({
      year: Number(m.year),
      month: Number(m.month),
      searchVolume: Number(m.search_volume ?? 0),
    }))
  return {
    keyword: String(raw?.keyword ?? originalTitle ?? ''),
    title: originalTitle ?? String(raw?.keyword ?? ''),
    searchVolume: raw?.search_volume != null ? Number(raw.search_volume) : info?.search_volume != null ? Number(info.search_volume) : 0,
    competition: raw?.competition ?? info?.competition ?? null,
    competitionIndex: raw?.competition_index ?? info?.competition_index ?? null,
    cpc: raw?.cpc ?? info?.cpc ?? null,
    monthly,
  }
}

// ---------------------------------------------------------------- Volumen real en lote por municipio/estado/país
export async function measureKeywordsVolume({ keywords: rawKeywords, stateCode, municipalityId, locationCode, locationName }, now = Date.now()) {
  if (!Array.isArray(rawKeywords) || !rawKeywords.length) throw badRequest('Envía al menos un tema para medir su volumen')
  const loc = await resolveTargetLocation({ stateCode, municipalityId, locationCode, locationName })

  const mapped = []
  const seen = new Set()
  for (const raw of rawKeywords.slice(0, 100)) {
    const clean = cleanAdsKeyword(raw)
    if (!clean || seen.has(clean)) continue
    seen.add(clean)
    mapped.push({ original: String(raw).trim(), clean })
  }
  if (!mapped.length) throw badRequest('Ninguno de los temas tiene un formato válido para consulta de volumen')

  const hits = new Map()
  const missing = []
  for (const m of mapped) {
    const k = `${loc.cacheKey}|${m.clean}`
    const cached = volumeCache.get(k)
    if (cached && now - cached.at < VOL_TTL) {
      hits.set(m.clean, { ...cached.item, title: m.original })
    } else {
      missing.push(m)
    }
  }

  let cost = 0
  if (missing.length > 0) {
    const batchKey = `vol:${loc.cacheKey}:${missing.map((x) => x.clean).sort().join(',')}`
    const fetched = await dedupeInflight(batchKey, () =>
      dfsRequest('/v3/keywords_data/google_ads/search_volume/live', {
        method: 'POST',
        body: [
          {
            ...loc.target,
            language_code: 'es',
            search_partners: false,
            keywords: missing.map((x) => x.clean),
          },
        ],
      }),
    )
    cost = fetched.cost
    const byKw = new Map()
    for (const r of fetched.result ?? []) {
      const k = cleanAdsKeyword(r.keyword)
      if (k) byKw.set(k, r)
    }
    for (const m of missing) {
      const raw = byKw.get(m.clean) ?? { keyword: m.clean, search_volume: 0, monthly_searches: [] }
      const shaped = shapeVolumeItem(raw, m.original)
      if (volumeCache.size >= 4000) volumeCache.delete(volumeCache.keys().next().value)
      volumeCache.set(`${loc.cacheKey}|${m.clean}`, { at: Date.now(), item: shaped })
      hits.set(m.clean, shaped)
    }
  }

  const items = mapped
    .map((m) => hits.get(m.clean))
    .filter(Boolean)
    .sort((a, b) => (b.searchVolume ?? 0) - (a.searchVolume ?? 0))

  return {
    level: loc.level,
    locationLabel: loc.label,
    stateCode: loc.stateCode,
    municipalityId: loc.municipalityId,
    cached: missing.length === 0,
    cost,
    updatedAt: Date.now(),
    items,
  }
}

// ---------------------------------------------------------------- Qué es lo que más busca la gente en un municipio/estado
export async function discoverLocalKeywords({ seeds: rawSeeds, stateCode, municipalityId, locationCode, locationName, limit = 80 }, now = Date.now()) {
  const list = (Array.isArray(rawSeeds) ? rawSeeds : [rawSeeds]).map(cleanAdsKeyword).filter(Boolean)
  const uniqueSeeds = [...new Set(list)].slice(0, 20)
  if (!uniqueSeeds.length) throw badRequest('Escribe al menos un tema o categoría semilla (ej. empleo, trámites, noticias, clima)')

  const loc = await resolveTargetLocation({ stateCode, municipalityId, locationCode, locationName })
  const cacheKey = `${loc.cacheKey}|${uniqueSeeds.slice().sort().join(',')}`
  const hit = discoverCache.get(cacheKey)
  if (hit && now - hit.at < DISCOVER_TTL) {
    return { ...hit.result, items: hit.result.items.slice(0, limit), cached: true }
  }

  const fetched = await dedupeInflight(`disc:${cacheKey}`, () =>
    dfsRequest('/v3/keywords_data/google_ads/keywords_for_keywords/live', {
      method: 'POST',
      body: [
        {
          ...loc.target,
          language_code: 'es',
          search_partners: false,
          sort_by: 'search_volume',
          keywords: uniqueSeeds,
        },
      ],
    }),
  )

  const items = (fetched.result ?? [])
    .map((r) => shapeVolumeItem(r, r.keyword))
    .sort((a, b) => (b.searchVolume ?? 0) - (a.searchVolume ?? 0))
    .slice(0, 150)

  const result = {
    seeds: uniqueSeeds,
    level: loc.level,
    locationLabel: loc.label,
    stateCode: loc.stateCode,
    municipalityId: loc.municipalityId,
    cost: fetched.cost,
    updatedAt: Date.now(),
    totalFound: (fetched.result ?? []).length,
    items,
  }

  if (discoverCache.size >= 300) discoverCache.delete(discoverCache.keys().next().value)
  discoverCache.set(cacheKey, { at: Date.now(), result })
  return { ...result, items: items.slice(0, limit), cached: false }
}

export const DEFAULT_STATE_TREND_SEEDS = ['noticias', 'empleo', 'clima', 'tramites', 'deportes', 'precio']

// Tendencias y volumen real para México o un estado usando DataForSEO (sin depender de Google Trends RSS).
// Reutiliza discoverLocalKeywords (caché 24 h en servidor) con semillas amplias para cuidar el saldo.
export async function getStateTrendsDfs({ stateCode = null, seeds = DEFAULT_STATE_TREND_SEEDS, limit = 150 } = {}, now = Date.now()) {
  const targetState = stateCode && stateCode !== 'MX' ? stateCode : null
  if (targetState && !STATE_BY_CODE[targetState]) throw badRequest('Estado no válido')

  const data = await discoverLocalKeywords({ seeds, stateCode: targetState, limit }, now)
  const items = (data.items ?? []).map((it) => ({
    title: it.keyword,
    traffic: it.searchVolume ?? 0,
    searchVolume: it.searchVolume ?? 0,
    monthlySearches: it.monthlySearches ?? [],
    cpc: it.cpc ?? null,
    competitionLevel: it.competitionLevel ?? null,
    news: [],
  }))

  return {
    stateCode: targetState ?? 'MX',
    locationLabel: data.locationLabel,
    updatedAt: data.updatedAt,
    cached: data.cached,
    cost: data.cost,
    items,
  }
}

// Mide el volumen mensual real de un tema en todos los municipios del estado disponibles en DataForSEO
// (hasta `limit`), reutilizando volumeCache (24 h) y devolviendo { cities } para pintar MunicipalMap.
export async function measureStateMunicipalitiesVolume({ keyword, stateCode, limit = 100 } = {}, now = Date.now()) {
  if (!stateCode || !STATE_BY_CODE[stateCode]) throw badRequest('Estado no válido')
  const kw = String(keyword ?? '').trim()
  if (!cleanAdsKeyword(kw)) throw badRequest('Tema no válido para consultar volumen')

  const locs = await getMxLocations(now)
  const candidates = (locs.byState?.[stateCode] ?? [])
    .filter((m) => m.level !== 'state' && (m.locationCode || m.locationName))
    .slice(0, Math.min(Math.max(Number(limit) || 100, 1), 150))

  if (!candidates.length) {
    return { keyword: kw, stateCode, maxVolume: 0, cached: true, cost: 0, updatedAt: Date.now(), cities: [] }
  }

  const results = new Array(candidates.length)
  let next = 0
  let totalCost = 0
  let allCached = true

  const worker = async () => {
    while (next < candidates.length) {
      const idx = next++
      const m = candidates[idx]
      try {
        const res = await measureKeywordsVolume(
          { keywords: [kw], stateCode, municipalityId: m.id, locationCode: m.locationCode, locationName: m.locationName },
          now,
        )
        totalCost += res.cost ?? 0
        if (!res.cached) allCached = false
        const vol = res.items?.[0]?.searchVolume ?? 0
        const coords = m.lat != null && m.lng != null ? { lat: m.lat, lng: m.lng } : findCityCoords(m.name, stateCode)
        results[idx] = { name: m.name, lat: coords?.lat ?? null, lng: coords?.lng ?? null, searchVolume: vol }
      } catch (e) {
        if (e.code === 'DFS_VERIFY_REQUIRED' || e.code === 'DFS_AUTH_ERROR' || e.code === 'DFS_NO_BALANCE' || e.code === 'DFS_NOT_CONFIGURED') {
          throw e
        }
        const coords = m.lat != null && m.lng != null ? { lat: m.lat, lng: m.lng } : findCityCoords(m.name, stateCode)
        results[idx] = { name: m.name, lat: coords?.lat ?? null, lng: coords?.lng ?? null, searchVolume: 0 }
      }
    }
  }

  await Promise.all(Array.from({ length: Math.min(6, candidates.length) }, worker))
  const valid = results.filter(Boolean)
  const maxVolume = Math.max(0, ...valid.map((r) => r.searchVolume))
  const cities = valid
    .map((r) => ({
      name: r.name,
      lat: r.lat,
      lng: r.lng,
      searchVolume: r.searchVolume,
      values: [maxVolume > 0 ? Math.round((r.searchVolume / maxVolume) * 100) : 0],
    }))
    .sort((a, b) => b.searchVolume - a.searchVolume)

  return {
    keyword: kw,
    stateCode,
    maxVolume,
    cached: allCached,
    cost: totalCost,
    updatedAt: Date.now(),
    cities,
  }
}

// ---------------------------------------------------------------- Respaldo Google Trends Explore (serie y ciudades)
const PERIOD_TO_RANGE = {
  '7d': 'past_7_days',
  '30d': 'past_30_days',
  '90d': 'past_90_days',
  '12m': 'past_12_months',
  '5a': 'past_5_years',
}

function geoToDfsTrendsLocation(geo) {
  if (!geo) return {} // Mundial
  if (geo === 'MX') return { location_code: MEXICO_LOCATION_CODE }
  if (geo.startsWith('MX-') && STATE_DFS_NAME[geo]) return { location_name: STATE_DFS_NAME[geo] }
  return null
}

// Devuelve { timelineData, geoMapData, cityMapData, relatedQueries } en el mismo formato que consume compareService.shapeResult
export async function exploreGoogleTrends({ terms, periodValue, geo, cat = 0 }, now = Date.now()) {
  if (!isConfigured() || !config.dataforseo.trendsFallback) return null
  const locParam = geoToDfsTrendsLocation(geo)
  if (!locParam) return null

  const key = JSON.stringify([terms.map((t) => t.toLowerCase()), periodValue, geo, cat])
  const hit = trendsCache.get(key)
  if (hit && now - hit.at < TRENDS_TTL) return hit.result

  const timeRange = PERIOD_TO_RANGE[periodValue] ?? 'past_90_days'
  const byCity = Boolean(geo && geo.startsWith('MX-'))
  const itemTypes = ['google_trends_graph', 'google_trends_map']
  if (terms.length === 1) itemTypes.push('google_trends_queries_list')

  const { result } = await dedupeInflight(`gt:${key}`, () =>
    dfsRequest('/v3/keywords_data/google_trends/explore/live', {
      method: 'POST',
      timeoutMs: TRENDS_TIMEOUT_MS,
      body: [
        {
          ...locParam,
          language_code: 'es',
          keywords: terms,
          time_range: timeRange,
          ...(cat > 0 ? { category_code: cat } : {}),
          item_types: itemTypes,
        },
      ],
    }),
  )

  const items = result?.[0]?.items ?? []
  const graph = items.find((i) => i.type === 'google_trends_graph')
  const map = items.find((i) => i.type === 'google_trends_map')
  const queries = items.find((i) => i.type === 'google_trends_queries_list')

  const timelineData = (graph?.data ?? []).map((pt) => ({
    time: String(pt.timestamp ?? Math.floor(Date.parse(pt.date_from) / 1000)),
    value: terms.map((_, idx) => Number(pt.values?.[idx] ?? 0)),
    hasData: terms.map((_, idx) => !pt.missing_data && pt.values?.[idx] != null),
  }))

  let geoMapData = null
  let cityMapData = null

  if (map?.data?.length) {
    if (byCity) {
      const fallbackCoords = stateCentroid(geo)
      cityMapData = map.data.map((m) => {
        const coords = findCityCoords(m.geo_name, geo)
        return {
          geoName: m.geo_name,
          coordinates: coords ?? fallbackCoords ?? null,
          approxCoords: !coords,
          value: terms.map((_, idx) => Number(m.values?.[idx] ?? 0)),
          hasData: terms.map((_, idx) => m.values?.[idx] != null),
        }
      })
    } else if (geo === 'MX') {
      geoMapData = map.data.map((m) => {
        const stCode = (m.geo_id && STATE_BY_CODE[m.geo_id] ? m.geo_id : null) ?? matchStateCode(m.geo_name)
        return {
          geoCode: stCode ?? m.geo_id,
          geoName: m.geo_name,
          value: terms.map((_, idx) => Number(m.values?.[idx] ?? 0)),
          hasData: terms.map((_, idx) => m.values?.[idx] != null),
        }
      })
    } else {
      geoMapData = map.data.map((m) => ({
        geoCode: m.geo_id,
        geoName: m.geo_name,
        value: terms.map((_, idx) => Number(m.values?.[idx] ?? 0)),
        hasData: terms.map((_, idx) => m.values?.[idx] != null),
      }))
    }
  }

  const relatedQueries = queries?.data
    ? {
        top: (queries.data.top ?? []).slice(0, 15).map((q) => ({ query: q.query, value: q.value })),
        rising: (queries.data.rising ?? []).slice(0, 15).map((q) => ({ query: q.query, value: q.value })),
      }
    : null

  const shaped = { timelineData, geoMapData, cityMapData, relatedQueries }
  if (trendsCache.size >= 200) trendsCache.delete(trendsCache.keys().next().value)
  trendsCache.set(key, { at: Date.now(), result: shaped })
  return shaped
}

// ---------------------------------------------------------------- Demografía real (DataForSEO Trends)
export async function getDemography({ keyword: rawKeyword, stateCode = null }, now = Date.now()) {
  const keyword = cleanAdsKeyword(rawKeyword)
  if (!keyword) throw badRequest('Escribe un tema válido para consultar su demografía')
  const loc = await resolveTargetLocation({ stateCode })
  const key = `${loc.cacheKey}|${keyword}`
  const hit = demoCache.get(key)
  if (hit && now - hit.at < 7 * 24 * HOUR) return { ...hit.result, cached: true }

  const fetched = await dedupeInflight(`demo:${key}`, () =>
    dfsRequest('/v3/keywords_data/dataforseo_trends/demography/live', {
      method: 'POST',
      body: [
        {
          ...loc.target,
          keywords: [keyword],
          type: 'web',
        },
      ],
    }),
  )

  const item = fetched.result?.[0]?.items?.[0] ?? fetched.result?.[0] ?? {}
  const demo = item.demography ?? {}

  const parseDim = (arr) => {
    const first = Array.isArray(arr) ? arr[0] : null
    const values = Array.isArray(first?.values) ? first.values : Array.isArray(arr) ? arr : []
    return values
      .map((v) => ({ label: String(v.type ?? v.label ?? ''), value: Number(v.value ?? 0) }))
      .filter((v) => v.label)
  }

  const age = parseDim(demo.age)
  const gender = parseDim(demo.gender).map((g) => ({
    ...g,
    label: g.label === 'male' ? 'Hombres' : g.label === 'female' ? 'Mujeres' : g.label,
  }))

  const result = {
    keyword,
    locationLabel: loc.label,
    age,
    gender,
    cost: fetched.cost,
    updatedAt: Date.now(),
  }
  if (demoCache.size >= 300) demoCache.delete(demoCache.keys().next().value)
  demoCache.set(key, { at: Date.now(), result })
  return { ...result, cached: false }
}

// ---------------------------------------------------------------- SERP local + Preguntas + Noticias (por municipio/estado)
export async function getLocalSerp({ keyword: rawKeyword, stateCode = null, municipalityId = null, locationCode = null, locationName = null }, now = Date.now()) {
  const keyword = String(rawKeyword ?? '').trim().slice(0, 120)
  if (!keyword) throw badRequest('Escribe un tema para consultar resultados en Google')
  const loc = await resolveTargetLocation({ stateCode, municipalityId, locationCode, locationName })
  const key = `${loc.cacheKey}|${keyword.toLowerCase()}`
  const hit = serpCache.get(key)
  if (hit && now - hit.at < 6 * HOUR) return { ...hit.result, cached: true }

  const fetched = await dedupeInflight(`serp:${key}`, () =>
    dfsRequest('/v3/serp/google/organic/live/advanced', {
      method: 'POST',
      body: [
        {
          ...loc.target,
          language_code: 'es',
          keyword,
          depth: 20,
          people_also_ask_click_depth: 1,
        },
      ],
    }),
  )

  const items = fetched.result?.[0]?.items ?? []
  const organic = items
    .filter((i) => i.type === 'organic')
    .slice(0, 10)
    .map((i) => ({
      rank: i.rank_group ?? i.rank_absolute,
      title: i.title ?? '',
      domain: i.domain ?? '',
      url: i.url ?? '',
      description: i.description ?? '',
    }))

  const paaBlock = items.find((i) => i.type === 'people_also_ask')
  const peopleAlsoAsk = (paaBlock?.items ?? []).slice(0, 10).map((q) => {
    const exp = q.expanded_element?.[0]
    return {
      question: q.title ?? '',
      answer: exp?.description ?? exp?.text ?? '',
      url: exp?.url ?? '',
      domain: exp?.domain ?? '',
    }
  })

  const storiesBlock = items.find((i) => i.type === 'top_stories')
  const topStories = (storiesBlock?.items ?? []).slice(0, 8).map((s) => ({
    title: s.title ?? '',
    source: s.source ?? s.domain ?? '',
    url: s.url ?? '',
    date: s.time_published ?? s.timestamp ?? '',
  }))

  const result = {
    keyword,
    locationLabel: loc.label,
    organic,
    peopleAlsoAsk,
    topStories,
    cost: fetched.cost,
    updatedAt: Date.now(),
  }
  if (serpCache.size >= 300) serpCache.delete(serpCache.keys().next().value)
  serpCache.set(key, { at: Date.now(), result })
  return { ...result, cached: false }
}

// ---------------------------------------------------------------- Autocompletado geolocalizado por municipio/estado
export async function getLocalAutocomplete({ keyword: rawKeyword, stateCode = null, municipalityId = null, locationCode = null, locationName = null }, now = Date.now()) {
  const keyword = String(rawKeyword ?? '').trim().slice(0, 100)
  if (!keyword) throw badRequest('Escribe un tema para autocompletar')
  const loc = await resolveTargetLocation({ stateCode, municipalityId, locationCode, locationName })
  const key = `${loc.cacheKey}|${keyword.toLowerCase()}`
  const hit = autoCache.get(key)
  if (hit && now - hit.at < VOL_TTL) return { ...hit.result, cached: true }

  const fetched = await dedupeInflight(`auto:${key}`, () =>
    dfsRequest('/v3/serp/google/autocomplete/live/advanced', {
      method: 'POST',
      body: [
        {
          ...loc.target,
          language_code: 'es',
          keyword,
        },
      ],
    }),
  )

  const suggestions = (fetched.result?.[0]?.items ?? [])
    .filter((i) => i.suggestion)
    .map((i) => ({
      text: i.suggestion,
      relevance: Number(i.relevance ?? 0),
      url: i.search_query_url ?? '',
    }))

  const result = {
    keyword,
    locationLabel: loc.label,
    suggestions,
    cost: fetched.cost,
    updatedAt: Date.now(),
  }
  if (autoCache.size >= 400) autoCache.delete(autoCache.keys().next().value)
  autoCache.set(key, { at: Date.now(), result })
  return { ...result, cached: false }
}

// ---------------------------------------------------------------- Análisis de contenido y sentimiento web
export async function getSentiment({ keyword: rawKeyword }, now = Date.now()) {
  const keyword = String(rawKeyword ?? '').trim().slice(0, 120)
  if (!keyword) throw badRequest('Escribe un tema para analizar su sentimiento')
  const key = keyword.toLowerCase()
  const hit = sentCache.get(key)
  if (hit && now - hit.at < VOL_TTL) return { ...hit.result, cached: true }

  const fetched = await dedupeInflight(`sent:${key}`, () =>
    dfsRequest('/v3/content_analysis/summary/live', {
      method: 'POST',
      body: [
        {
          keyword,
          sentiments_connotation_threshold: 0.4,
        },
      ],
    }),
  )

  const raw = fetched.result?.[0] ?? {}
  const conn = raw.connotation_types ?? {}
  const sent = raw.sentiment_connotations ?? {}
  const result = {
    keyword,
    totalCount: Number(raw.total_count ?? 0),
    polarity: {
      positive: Number(conn.positive ?? 0),
      negative: Number(conn.negative ?? 0),
      neutral: Number(conn.neutral ?? 0),
    },
    emotions: {
      happiness: Number(sent.happiness ?? 0),
      love: Number(sent.love ?? 0),
      fun: Number(sent.fun ?? 0),
      share: Number(sent.share ?? 0),
      sadness: Number(sent.sadness ?? 0),
      anger: Number(sent.anger ?? 0),
    },
    topDomains: (raw.top_domains ?? []).slice(0, 8).map((d) => ({ domain: d.domain, count: Number(d.count ?? 0) })),
    cost: fetched.cost,
    updatedAt: Date.now(),
  }
  if (sentCache.size >= 300) sentCache.delete(sentCache.keys().next().value)
  sentCache.set(key, { at: Date.now(), result })
  return { ...result, cached: false }
}

// ---------------------------------------------------------------- Tendencias por zona de un municipio
const zonesCache = new Map() // key → { at, result }

function decodeXmlEntities(str = '') {
  return String(str)
    .replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, '$1')
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .trim()
}

function parseRssItems(xml = '', limit = 10) {
  const out = []
  const re = /<item\b[^>]*>([\s\S]*?)<\/item>/gi
  let m
  while ((m = re.exec(xml)) !== null && out.length < limit) {
    const block = m[1]
    const getTag = (tag) => {
      const tm = new RegExp(`<${tag}\\b[^>]*>([\\s\\S]*?)<\\/${tag}>`, 'i').exec(block)
      return tm ? decodeXmlEntities(tm[1]) : ''
    }
    const rawTitle = getTag('title')
    const source = getTag('source')
    const suffix = source ? ` - ${source}` : ''
    const title = suffix && rawTitle.endsWith(suffix)
      ? rawTitle.slice(0, -suffix.length).trim()
      : rawTitle.includes(' - ')
        ? rawTitle.slice(0, rawTitle.lastIndexOf(' - ')).trim()
        : rawTitle
    const url = getTag('link')
    const pubDate = getTag('pubDate')
    if (title) {
      out.push({ title, source, url, publishedAt: pubDate || null })
    }
  }
  return out
}

async function fetchZoneNews(newsQuery) {
  try {
    const qs = `/api/gnews/search?q=${encodeURIComponent(`${newsQuery} when:7d`)}&hl=es-419&gl=MX&ceid=MX:es-419`
    const res = await getFeed(qs)
    if (!res?.entry?.body) return []
    return parseRssItems(res.entry.body, 8)
  } catch {
    return []
  }
}

export async function getMunicipalityZones(
  { stateCode, municipalityName, municipalityId = null, locationName = null, topic = '', includeDfsVolume = false },
  now = Date.now(),
) {
  if (!stateCode || !STATE_BY_CODE[stateCode]) throw badRequest('Estado no válido')
  const cleanName = cleanMunicipalityName(municipalityName)
  if (!cleanName) throw badRequest('Selecciona un municipio válido')

  const stateName = STATE_BY_CODE[stateCode].name
  const cacheKey = `${stateCode}|${normLocKey(cleanName)}|${normLocKey(topic)}|${includeDfsVolume ? 'dfs' : 'free'}`
  const hit = zonesCache.get(cacheKey)
  if (hit && now - hit.at < 10 * MINUTE) return { ...hit.result, cached: true }

  const locs = await getMxLocations(now)
  const stateNeighborhoods = locs.neighborhoodsByState?.[stateCode] ?? []
  const postalCodesCount = locs.postalCodesCountByState?.[stateCode] ?? 0
  const matchedNeighborhoods = matchNeighborhoodsForMunicipality(stateNeighborhoods, cleanName)

  const zoneDefs = buildMunicipalityZones({ municipalityName: cleanName, stateName, stateCode, topic })

  // 1. Noticias y temas por zona (Google News RSS gratis, con caché de 10 min en feedsService).
  const newsLists = await Promise.all(zoneDefs.map((z) => fetchZoneNews(z.newsQuery)))

  // 2. Volumen real por zona (opcional, 1 sola consulta en lote a DataForSEO, caché 24 h).
  let dfsByKeyword = new Map()
  let dfsCost = 0
  let dfsError = null
  let dfsUsed = false
  if (includeDfsVolume && isConfigured() && !locs.verifyRequired) {
    try {
      const volRes = await measureKeywordsVolume(
        {
          keywords: zoneDefs.map((z) => z.dfsKeyword),
          stateCode,
          municipalityId,
          locationName,
        },
        now,
      )
      dfsCost = volRes.cost ?? 0
      dfsUsed = true
      for (const it of volRes.items ?? []) {
        dfsByKeyword.set(cleanAdsKeyword(it.title || it.keyword), it)
      }
    } catch (e) {
      dfsError = e.message
    }
  }

  const maxNews = Math.max(1, ...newsLists.map((l) => l.length))
  const maxVol = Math.max(0, ...zoneDefs.map((z) => dfsByKeyword.get(cleanAdsKeyword(z.dfsKeyword))?.searchVolume ?? 0))

  const zones = zoneDefs.map((z, idx) => {
    const news = newsLists[idx] ?? []
    const topics = extractZoneTopics(news, cleanName, 8)
    const dfsItem = dfsByKeyword.get(cleanAdsKeyword(z.dfsKeyword)) ?? null
    const searchVolume = dfsItem?.searchVolume ?? null
    const activityScore = dfsUsed && maxVol > 0
      ? Math.round(((searchVolume ?? 0) / maxVol) * 100)
      : news.length > 0
        ? Math.round((news.length / maxNews) * 100)
        : 0
    return {
      id: z.id,
      label: z.label,
      shortLabel: z.shortLabel,
      description: z.description,
      color: z.color,
      dfsKeyword: z.dfsKeyword,
      searchVolume,
      activityScore,
      newsCount: news.length,
      topics,
      news,
    }
  })

  const result = {
    stateCode,
    stateName,
    municipalityId,
    municipalityName: cleanName,
    topic: String(topic ?? '').trim(),
    dfsUsed,
    dfsCost,
    dfsError,
    postalCodesCount,
    neighborhoods: matchedNeighborhoods.map((n) => ({
      id: `dfs:${n.locationCode}`,
      name: n.name,
      locationCode: n.locationCode,
      locationName: n.locationName,
      locationType: n.locationType,
    })),
    zones,
    updatedAt: Date.now(),
  }

  if (zonesCache.size >= 200) zonesCache.delete(zonesCache.keys().next().value)
  zonesCache.set(cacheKey, { at: Date.now(), result })
  return { ...result, cached: false }
}
