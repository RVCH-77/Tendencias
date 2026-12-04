// Intermediario con caché para fuentes que no permiten llamadas desde el navegador (CORS) o que
// limitan mucho las consultas. Decide a qué URL externa va cada ruta, guarda las respuestas y
// respeta los límites; el envío al navegador lo hace controllers/feedsController.js.
//
//   /api/suggest?…           → autocompletado de Google
//   /api/gtrends?geo=MX      → "Tendencias ahora" de Google Trends (RSS); geo=MX-JAL… por estado
//   /api/gnews?…, /api/gnews/search?q=…  → Google Noticias (RSS)
//   /api/apple/music/…, /api/apple/podcasts/…  → listas de Apple Music y Podcasts (México)
//   /api/reddit/r/popular/.rss, /api/reddit/r/a+b/search.rss?q=…  → feeds RSS de Reddit
//
// Reddit sin cuenta permite ~1 consulta por minuto: se respeta ese ritmo y, si hay una
// respuesta anterior guardada, se entrega esa (marcada como STALE) en lugar de fallar.
//
// Para que no se pueda tumbar el servidor: la caché tiene tope (entradas y MB) y se barre; dos
// peticiones iguales al mismo tiempo hacen una sola consulta; cada consulta tiene tiempo y
// tamaño máximos; y solo se entregan tipos de dato (XML, JSON…), nunca HTML de la fuente.

import { AppError } from '../utils/errors.js'

const BROWSER_UA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/140.0 Safari/537.36'
const MINUTE = 60_000

const SOURCES = [
  { prefix: '/api/suggest', target: 'https://suggestqueries.google.com/complete/search', ttl: 60 * MINUTE },
  // geo: mundial (vacío), el país (MX) o un estado (MX-JAL, MX-NLE…); nada más se reenvía a Google.
  { prefix: '/api/gtrends', target: 'https://trends.google.com/trending/rss', allow: /^\?(geo=([A-Z]{2}(-[A-Z0-9]{1,3})?)?)?(&hl=[a-z]{2})?$/, ttl: 10 * MINUTE },
  { prefix: '/api/gnews', target: 'https://news.google.com/rss', keepPath: true, allow: /^(\/search)?\?/, ttl: 10 * MINUTE },
  {
    prefix: '/api/apple',
    target: 'https://rss.marketingtools.apple.com/api/v2',
    keepPath: true,
    allow: /^\/[a-z]{2}\/(music|podcasts)\/[\w-]+\/\d+\/[\w-]+\.json$/,
    ttl: 60 * MINUTE,
  },
  {
    prefix: '/api/reddit',
    target: 'https://www.reddit.com',
    keepPath: true,
    allow: /^\/(r\/[\w+]+\/(?:(?:hot|new|top)\/)?\.rss|r\/[\w+]+\/search\.rss|search\.rss)(\?|$)/,
    ttl: 10 * MINUTE,
    minInterval: 61_000,
  },
  {
    prefix: '/api/gdelt',
    target: 'https://api.gdeltproject.org/api/v2/doc/doc',
    allow: /^\?query=[^&]+(&mode=(ArtList|TimelineVolInfo))?(&maxrecords=\d{1,2})?(&timespan=\w+)?&format=json$/,
    ttl: 15 * MINUTE,
  },
]

const CACHE_MAX = 1500 // respuestas guardadas como máximo…
const CACHE_BYTES = 80 * 1024 * 1024 // …y MB en total
const STALE_KEEP = 60 * MINUTE // tras vencer, cuánto más se guarda una respuesta para entregarla como STALE
const FETCH_TIMEOUT = 15_000
const MAX_BODY = 3 * 1024 * 1024
// Tipos que se entregan tal cual; cualquier otro (p. ej. una página HTML de error o de
// "acepta las cookies") va como texto plano, para que nunca se interprete en el origen de la app.
const SAFE_TYPE = /^(?!.*xhtml)(application|text)\/([\w.+-]*\+)?(xml|rss|atom|json|javascript|plain)\b/i

const cache = new Map() // url → { time, ttl, status, type, body }
const inflight = new Map() // url → promesa de la consulta en curso
const nextAllowed = new Map() // prefix → timestamp
let cacheBytes = 0

function forget(url) {
  const old = cache.get(url)
  if (!old) return
  cacheBytes -= old.body.length
  cache.delete(url)
}

function remember(url, entry) {
  forget(url)
  cache.set(url, entry) // al final: el Map queda de la más vieja a la más nueva
  cacheBytes += entry.body.length
  while (cache.size > CACHE_MAX || cacheBytes > CACHE_BYTES) forget(cache.keys().next().value)
}

// Cada 10 min se quitan las respuestas que ya ni como STALE sirven.
setInterval(() => {
  const now = Date.now()
  for (const [url, e] of cache) if (now - e.time > e.ttl + STALE_KEEP) forget(url)
}, 10 * MINUTE).unref()

export const cacheStats = () => ({ entries: cache.size, bytes: cacheBytes })

const rateLimited = (retryAfter) => new AppError(429, 'rate-limit', { retryAfter })

// Devuelve { entry, state } con state = HIT | MISS | STALE, o null si la URL no es de ninguna
// fuente. Lanza AppError 400 (ruta no permitida), 429 (límite) o 502 (la fuente falló).
export async function getFeed(requestUrl) {
  const route = SOURCES.find((r) => requestUrl.startsWith(r.prefix))
  if (!route) return null
  const rest = requestUrl.slice(route.prefix.length)
  if (route.allow && !route.allow.test(rest)) throw new AppError(400, 'Ruta no permitida')
  const url = route.keepPath ? route.target + rest : route.target + (rest.startsWith('?') ? rest : '')

  const now = Date.now()
  const hit = cache.get(url)
  if (hit && now - hit.time < route.ttl) return { entry: hit, state: 'HIT' }

  const wait = (nextAllowed.get(route.prefix) ?? 0) - now
  if (wait > 0) {
    if (hit) return { entry: hit, state: 'STALE' }
    if (wait <= 5_000) {
      await new Promise((r) => setTimeout(r, wait))
    } else {
      throw rateLimited(Math.ceil(wait / 1000))
    }
  }
  // Otra petición ya está trayendo lo mismo: se espera esa en lugar de consultar otra vez.
  if (inflight.has(url)) return inflight.get(url)
  if (route.minInterval) nextAllowed.set(route.prefix, now + route.minInterval)
  const pending = fetchFresh(route, url, hit, now).finally(() => inflight.delete(url))
  inflight.set(url, pending)
  return pending
}

async function fetchFresh(route, url, hit, now) {
  let upstream
  let body
  try {
    upstream = await fetch(url, {
      signal: AbortSignal.timeout(FETCH_TIMEOUT),
      headers: {
        'User-Agent': route.prefix === '/api/reddit' ? 'web:tendencias-demo:v0.2 (proyecto de aprendizaje)' : BROWSER_UA,
        'Accept-Language': 'es-MX,es;q=0.9,en;q=0.8',
      },
    })
    if (Number(upstream.headers.get('content-length')) > MAX_BODY) throw new Error('respuesta demasiado grande')
    body = Buffer.from(await upstream.arrayBuffer())
    if (body.length > MAX_BODY) throw new Error('respuesta demasiado grande')
  } catch (e) {
    if (hit) return { entry: hit, state: 'STALE' }
    throw new AppError(502, e.name === 'TimeoutError' ? 'La fuente tardó demasiado en responder' : e.message)
  }
  if (upstream.status === 429) {
    const defaultWait = route.prefix === '/api/reddit' ? 60 : 8
    const retryAfter = Number(upstream.headers.get('x-ratelimit-reset') ?? upstream.headers.get('retry-after') ?? defaultWait)
    nextAllowed.set(route.prefix, now + retryAfter * 1000)
    if (hit) return { entry: hit, state: 'STALE' }
    throw rateLimited(retryAfter)
  }
  // Reddit avisa en cada respuesta cuántos segundos faltan para su siguiente ventana
  // (x-ratelimit-reset). Usarlo acorta la espera: suele ser menos que el minInterval fijo.
  const reset = Number(upstream.headers.get('x-ratelimit-reset'))
  if (route.minInterval && reset > 0) nextAllowed.set(route.prefix, now + (reset + 1) * 1000)
  const type = upstream.headers.get('content-type') ?? ''
  const entry = { time: now, ttl: route.ttl, status: upstream.status, type: SAFE_TYPE.test(type) ? type : 'text/plain; charset=utf-8', body }
  // En Google Trends también se recuerdan 400/404 de regiones sin feed para no repetirlas.
  if (upstream.ok || (route.prefix === '/api/gtrends' && (upstream.status === 400 || upstream.status === 404))) remember(url, entry)
  return { entry, state: 'MISS' }
}
