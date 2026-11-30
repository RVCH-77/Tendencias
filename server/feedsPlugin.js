// Intermediario con caché para fuentes que no permiten llamadas desde el navegador (CORS)
// o que limitan mucho las consultas. Corre dentro del servidor de Vite (npm run dev / preview).
//
//   /api/suggest?…           → autocompletado de Google
//   /api/gtrends?geo=MX      → "Tendencias ahora" de Google Trends (RSS)
//   /api/gnews?…, /api/gnews/search?q=…  → Google Noticias (RSS)
//   /api/apple/music/…, /api/apple/podcasts/…  → listas de Apple Music y Podcasts (México)
//   /api/reddit/r/popular/.rss, /api/reddit/r/a+b/search.rss?q=…  → feeds RSS de Reddit
//
// Reddit sin cuenta permite ~1 consulta por minuto: se respeta ese ritmo y, si hay una
// respuesta anterior guardada, se entrega esa (marcada como STALE) en lugar de fallar.

const BROWSER_UA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/140.0 Safari/537.36'
const MINUTE = 60_000

const ROUTES = [
  { prefix: '/api/suggest', target: 'https://suggestqueries.google.com/complete/search', ttl: 60 * MINUTE },
  { prefix: '/api/gtrends', target: 'https://trends.google.com/trending/rss', ttl: 10 * MINUTE },
  { prefix: '/api/gnews', target: 'https://news.google.com/rss', keepPath: true, allow: /^(\/search)?\?/, ttl: 10 * MINUTE },
  {
    prefix: '/api/apple',
    target: 'https://rss.marketingtools.apple.com/api/v2/mx',
    keepPath: true,
    allow: /^\/(music|podcasts)\/[\w-]+\/\d+\/[\w-]+\.json$/,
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
]

const cache = new Map() // url → { time, status, type, body }
const nextAllowed = new Map() // prefix → timestamp

function send(res, entry, state) {
  res.statusCode = entry.status
  res.setHeader('Content-Type', entry.type)
  res.setHeader('X-Cache', state)
  res.setHeader('X-Fetched-At', new Date(entry.time).toISOString())
  res.end(entry.body)
}

function sendJson(res, status, data) {
  res.statusCode = status
  res.setHeader('Content-Type', 'application/json')
  res.end(JSON.stringify(data))
}

// Exportada aparte para que el servidor Node de producción (server/apiServer.js) use
// exactamente la misma lógica de rutas, caché y límites que el servidor de Vite.
export async function handle(req, res, next) {
  const route = ROUTES.find((r) => req.url.startsWith(r.prefix))
  if (!route) return next()
  const rest = req.url.slice(route.prefix.length)
  if (route.allow && !route.allow.test(rest)) return sendJson(res, 400, { error: 'Ruta no permitida' })
  const url = route.keepPath ? route.target + rest : route.target + (rest.startsWith('?') ? rest : '')

  const now = Date.now()
  const hit = cache.get(url)
  if (hit && now - hit.time < route.ttl) return send(res, hit, 'HIT')

  const wait = (nextAllowed.get(route.prefix) ?? 0) - now
  if (wait > 0) {
    if (hit) return send(res, hit, 'STALE')
    return sendJson(res, 429, { error: 'rate-limit', retryAfter: Math.ceil(wait / 1000) })
  }
  if (route.minInterval) nextAllowed.set(route.prefix, now + route.minInterval)

  try {
    const upstream = await fetch(url, {
      headers: {
        'User-Agent': route.prefix === '/api/reddit' ? 'web:tendencias-demo:v0.2 (proyecto de aprendizaje)' : BROWSER_UA,
        'Accept-Language': 'es-MX,es;q=0.9,en;q=0.8',
      },
    })
    const body = Buffer.from(await upstream.arrayBuffer())
    if (upstream.status === 429) {
      const retryAfter = Number(upstream.headers.get('x-ratelimit-reset') ?? upstream.headers.get('retry-after') ?? 60)
      nextAllowed.set(route.prefix, now + retryAfter * 1000)
      if (hit) return send(res, hit, 'STALE')
      return sendJson(res, 429, { error: 'rate-limit', retryAfter })
    }
    // Reddit avisa en cada respuesta cuántos segundos faltan para su siguiente ventana
    // (x-ratelimit-reset). Usarlo acorta la espera: suele ser menos que el minInterval fijo.
    const reset = Number(upstream.headers.get('x-ratelimit-reset'))
    if (route.minInterval && reset > 0) nextAllowed.set(route.prefix, now + (reset + 1) * 1000)
    const entry = { time: now, status: upstream.status, type: upstream.headers.get('content-type') ?? 'text/plain', body }
    if (upstream.ok) cache.set(url, entry)
    send(res, entry, 'MISS')
  } catch (e) {
    if (hit) return send(res, hit, 'STALE')
    sendJson(res, 502, { error: e.message })
  }
}

export default function feedsPlugin() {
  const middleware = (req, res, next) => {
    handle(req, res, next).catch((e) => sendJson(res, 500, { error: e.message }))
  }
  return {
    name: 'tendencias-feeds',
    // Cuerpo con llaves a propósito: si el hook devuelve una función, Vite la toma como
    // "post hook" y la ejecuta después.
    configureServer(server) {
      server.middlewares.use(middleware)
    },
    configurePreviewServer(server) {
      server.middlewares.use(middleware)
    },
  }
}
