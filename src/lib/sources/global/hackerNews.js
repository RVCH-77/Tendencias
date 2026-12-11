// Hacker News (comunidad de tecnología) vía la API de búsqueda de Algolia: gratis y con CORS.
import { fetchOk } from '../../../api/http.js'

const API = 'https://hn.algolia.com/api/v1'
const FIELDS = 'attributesToRetrieve=title,url,points,num_comments,created_at_i'

const shape = (h) => ({
  title: h.title,
  url: h.url || `https://news.ycombinator.com/item?id=${h.objectID}`,
  discussion: `https://news.ycombinator.com/item?id=${h.objectID}`,
  points: h.points ?? 0,
  comments: h.num_comments ?? 0,
  created: new Date(h.created_at_i * 1000),
})

export async function fetchFrontPage(signal) {
  const res = await fetchOk(`${API}/search?tags=front_page&hitsPerPage=30&${FIELDS}`, { signal, source: 'Hacker News' })
  const { hits } = await res.json()
  return { items: hits.map(shape).sort((a, b) => b.points - a.points), updated: new Date() }
}

// Historias que mencionan el tema en los últimos `days` días (máximo 1000).
export async function fetchMentions(query, days, signal) {
  const since = Math.floor(Date.now() / 1000) - days * 86400
  const params = new URLSearchParams({ query, tags: 'story', hitsPerPage: '1000', numericFilters: `created_at_i>${since}`, typoTolerance: 'false' })
  const res = await fetchOk(`${API}/search_by_date?${params}&${FIELDS}`, { signal, source: 'Hacker News' })
  const { hits, nbHits } = await res.json()
  return { stories: hits.map(shape), total: nbHits, capped: nbHits > hits.length }
}
