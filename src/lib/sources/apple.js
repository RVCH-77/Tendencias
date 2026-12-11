// Listas públicas de Apple por país: canciones más escuchadas y podcasts más populares.
// No traen reproducciones, solo el orden del ranking.
import { api } from '../../api/api.js'
import { fetchedAt, fetchOk } from '../../api/http.js'

const shape = (r) => ({
  title: r.name,
  artist: r.artistName,
  genre: r.genres?.find((g) => !['Música', 'Podcasts', 'Music'].includes(g.name))?.name ?? null,
  thumbnail: r.artworkUrl100,
  url: r.url,
})

// store: código de tienda de Apple en minúsculas ('mx', 'us'…).
async function feed(store, path, signal, source) {
  const res = await fetchOk(api(`/api/apple/${store}/${path}`), { signal, source })
  const { feed } = await res.json()
  return { items: feed.results.map(shape), updated: fetchedAt(res) }
}

export const fetchTopSongs = (signal, store = 'mx') => feed(store, 'music/most-played/50/songs.json', signal, 'Apple Music')
export const fetchTopPodcasts = (signal, store = 'mx') => feed(store, 'podcasts/top/50/podcasts.json', signal, 'Apple Podcasts')
