// Service Worker PWA de Radar de Tendencias.
// - Nunca cachea /api/auth/* ni peticiones mutantes (POST/PATCH/DELETE).
// - /api/* GET (tendencias, historial, geo): Network-First con respaldo offline.
// - Activos estáticos y mapas (/geo/*.json): Stale-While-Revalidate.

const STATIC_CACHE = 'radar-static-v1'
const API_CACHE = 'radar-api-v1'
const CORE_ASSETS = ['./', './manifest.webmanifest', './icon.svg']

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches
      .open(STATIC_CACHE)
      .then((cache) => cache.addAll(CORE_ASSETS))
      .then(() => self.skipWaiting()),
  )
})

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) =>
        Promise.all(
          keys
            .filter((k) => k !== STATIC_CACHE && k !== API_CACHE)
            .map((k) => caches.delete(k)),
        ),
      )
      .then(() => self.clients.claim()),
  )
})

self.addEventListener('message', (event) => {
  if (event.data?.type === 'SKIP_WAITING') self.skipWaiting()
  if (event.data?.type === 'CLEAR_API_CACHE') {
    event.waitUntil(caches.delete(API_CACHE))
  }
})

self.addEventListener('fetch', (event) => {
  const { request } = event
  if (request.method !== 'GET') return

  const url = new URL(request.url)
  if (url.origin !== self.location.origin) return

  // Nunca cachear autenticación ni administración
  if (url.pathname.includes('/api/auth/') || url.pathname.includes('/api/admin/')) return

  // API de datos GET: Network-First con fallback a caché
  if (url.pathname.includes('/api/')) {
    event.respondWith(
      fetch(request)
        .then((res) => {
          if (res.ok) {
            const clone = res.clone()
            caches.open(API_CACHE).then((cache) => cache.put(request, clone))
          }
          return res
        })
        .catch(() => caches.match(request)),
    )
    return
  }

  // Estáticos, mapas SVG/JSON y navegación: Stale-While-Revalidate
  event.respondWith(
    caches.match(request).then((cached) => {
      const network = fetch(request)
        .then((res) => {
          if (res.ok && res.type === 'basic') {
            const clone = res.clone()
            caches.open(STATIC_CACHE).then((cache) => cache.put(request, clone))
          }
          return res
        })
        .catch(() => cached)
      return cached || network
    }),
  )
})
