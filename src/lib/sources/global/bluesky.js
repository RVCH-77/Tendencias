// Tendencias de Bluesky (API pública, sin cuenta y con CORS).
import { fetchOk } from '../../../api/http.js'

const CATEGORIES = {
  politics: 'Política',
  sports: 'Deportes',
  'video-games': 'Videojuegos',
  'pop-culture': 'Cultura pop',
  entertainment: 'Entretenimiento',
  news: 'Noticias',
  science: 'Ciencia',
  technology: 'Tecnología',
  'science-tech': 'Ciencia y tecnología',
  sport: 'Deportes',
  music: 'Música',
  celebrity: 'Celebridades',
  business: 'Negocios',
  health: 'Salud',
  weather: 'Clima',
  other: 'Otros',
}

export async function fetchBlueskyTrends(signal) {
  const res = await fetchOk('https://public.api.bsky.app/xrpc/app.bsky.unspecced.getTrends?limit=25', { signal, source: 'Bluesky' })
  const { trends } = await res.json()
  return {
    items: trends.map((t) => ({
      title: t.displayName,
      description: t.description ?? '',
      posts: t.postCount ?? 0,
      status: t.status ?? null, // 'hot' = muy activo, 'trending' = subiendo
      category: CATEGORIES[t.category] ?? t.category ?? null,
      started: t.startedAt ? new Date(t.startedAt) : null,
      url: `https://bsky.app${t.link}`,
    })),
    updated: new Date(),
  }
}
