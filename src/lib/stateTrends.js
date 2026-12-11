// Tendencias por estado: trae "Tendencias ahora" de Google para las 32 entidades y las
// compara (qué temas comparten, cuáles son locales, en qué estados aparece cada uno).
import { api } from '../api/api.js'
import { fetchOk } from '../api/http.js'
import { STATES } from '../utils/geo/states.js'
import { parseTrendingRss } from './sources/googleTrends.js'
import { topicKey } from './trendKeys.js'

// topicKey vive en trendKeys.js (también lo usa el servidor); se reexporta aquí.
export { topicKey }

// Trae los 32 estados en una sola petición (server/controllers/feedsController.js → allStates).
// Un estado que falla no tumba a los demás: queda con { error }.
export async function fetchAllStates(signal) {
  const res = await fetchOk(api('/api/gtrends/all'), { signal, source: 'Google Trends' })
  const { states } = await res.json()
  const results = STATES.map((s) => {
    const d = states[s.code]
    if (!d?.xml) return [s.code, { error: d?.error ?? 'Sin datos', items: [] }]
    return [s.code, { items: parseTrendingRss(d.xml), updated: new Date(d.fetchedAt) }]
  })
  const byState = Object.fromEntries(results)
  const times = results.map(([, d]) => d.updated).filter(Boolean)
  return { byState, updated: times.length ? new Date(Math.min(...times)) : new Date() }
}

// Lo mismo para las regiones (estados, provincias…) de otro país: { byState, regions, updated }.
export async function fetchCountryRegions(country, signal) {
  const res = await fetchOk(api(`/api/gtrends/all?country=${encodeURIComponent(country)}`), { signal, source: 'Google Trends' })
  const { states, regions = [] } = await res.json()
  const results = Object.entries(states).map(([code, d]) =>
    d?.xml ? [code, { items: parseTrendingRss(d.xml), updated: new Date(d.fetchedAt) }] : [code, { error: d?.error ?? 'Sin datos', items: [] }],
  )
  const times = results.map(([, d]) => d.updated).filter(Boolean)
  return { byState: Object.fromEntries(results), regions, updated: times.length ? new Date(Math.min(...times)) : new Date() }
}

// Agrupa los temas de todos los estados. Devuelve una lista ordenada por en cuántos estados
// aparece cada tema (y luego por tráfico): [{ key, title, states: [{ code, rank, traffic }], traffic }]
export function compareStates(byState) {
  const topics = new Map()
  for (const [code, data] of Object.entries(byState)) {
    ;(data.items ?? []).forEach((item, rank) => {
      const key = topicKey(item.title)
      if (!key) return
      const t = topics.get(key) ?? { key, title: item.title, best: 0, states: [], traffic: 0 }
      if (t.states.some((s) => s.code === code)) return // repetido dentro del mismo estado
      t.states.push({ code, rank: rank + 1, traffic: item.traffic })
      t.traffic += item.traffic
      if (item.traffic > t.best) Object.assign(t, { title: item.title, best: item.traffic }) // nombre más buscado
      topics.set(key, t)
    })
  }
  return [...topics.values()]
    // Estados donde va más arriba primero; a igual lugar, el de más tráfico.
    .map(({ best, ...t }) => ({ ...t, states: t.states.sort((a, b) => a.rank - b.rank || b.traffic - a.traffic) }))
    .sort((a, b) => b.states.length - a.states.length || b.traffic - a.traffic)
}

// Google a veces publica el mismo tema dos veces en un estado con distinta escritura
// ("real madrid - sevilla" y "real madrid vs sevilla"): se deja solo el primero (el de más tráfico).
export function uniqueTopics(items = []) {
  const seen = new Set()
  return items.filter((i) => {
    const key = topicKey(i.title)
    if (seen.has(key)) return false
    seen.add(key)
    return true
  })
}

// Compara dos estados: temas solo del primero, compartidos y solo del segundo.
export function compareTwo(itemsA = [], itemsB = []) {
  itemsA = uniqueTopics(itemsA)
  itemsB = uniqueTopics(itemsB)
  const keysB = new Set(itemsB.map((i) => topicKey(i.title)))
  const keysA = new Set(itemsA.map((i) => topicKey(i.title)))
  return {
    onlyA: itemsA.filter((i) => !keysB.has(topicKey(i.title))),
    both: itemsA.filter((i) => keysB.has(topicKey(i.title))),
    onlyB: itemsB.filter((i) => !keysA.has(topicKey(i.title))),
  }
}

// Temas cuyo nombre contiene el texto buscado (sin importar acentos ni mayúsculas).
export function searchTopics(topics, query) {
  const q = topicKey(query)
  return q ? topics.filter((t) => t.key.includes(q)) : []
}
