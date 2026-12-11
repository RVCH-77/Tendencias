// YouTube: videos más populares por país. Requiere una llave gratuita de la
// YouTube Data API v3 en el archivo .env (ver .env.example). Sin llave, la tarjeta
// muestra cómo conectarla.
import { fetchOk } from '../../api/http.js'

const KEY = import.meta.env.VITE_YOUTUBE_API_KEY
export const youtubeEnabled = Boolean(KEY)

export async function fetchMostPopular(region, signal) {
  const params = new URLSearchParams({
    part: 'snippet,statistics',
    chart: 'mostPopular',
    regionCode: region.id,
    maxResults: '20',
    key: KEY,
  })
  const res = await fetchOk(`https://www.googleapis.com/youtube/v3/videos?${params}`, { signal, source: 'YouTube' })
  const { items } = await res.json()
  return {
    items: items.map((v) => ({
      title: v.snippet.title,
      channel: v.snippet.channelTitle,
      views: Number(v.statistics.viewCount ?? 0),
      published: new Date(v.snippet.publishedAt),
      thumbnail: v.snippet.thumbnails?.default?.url ?? null,
      url: `https://www.youtube.com/watch?v=${v.id}`,
    })),
    updated: new Date(),
  }
}
