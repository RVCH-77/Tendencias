// Hashtags de Mastodon (mastodon.social). Cada hashtag trae su historial de 7 días:
// cuántas veces se usó y cuántas cuentas distintas lo usaron.
import { fetchOk } from '../../../api/http.js'

const INSTANCE = 'https://mastodon.social'

function shapeTag(t) {
  const history = [...t.history]
    .reverse() // la API lo da del más reciente al más antiguo
    .map((h) => ({ date: new Date(Number(h.day) * 1000).toISOString().slice(0, 10), uses: Number(h.uses), accounts: Number(h.accounts) }))
  return {
    name: t.name,
    url: t.url,
    history,
    today: history.at(-1)?.uses ?? 0,
    todayAccounts: history.at(-1)?.accounts ?? 0,
    week: history.reduce((a, h) => a + h.uses, 0),
    weekAccounts: history.reduce((a, h) => a + h.accounts, 0),
  }
}

export async function fetchTrendingTags(signal) {
  const res = await fetchOk(`${INSTANCE}/api/v1/trends/tags?limit=20`, { signal, source: 'Mastodon' })
  return { items: (await res.json()).map(shapeTag), updated: new Date() }
}

// "GTA 6" → "gta6"
export const toHashtag = (topic) => topic.normalize('NFD').replace(/\p{Diacritic}/gu, '').replace(/[^\p{L}\p{N}]/gu, '').toLowerCase()

export async function fetchTag(topic, signal) {
  const res = await fetch(`${INSTANCE}/api/v1/tags/${encodeURIComponent(toHashtag(topic))}`, { signal })
  if (res.status === 404) return null
  if (!res.ok) throw new Error(`Mastodon respondió ${res.status}`)
  return shapeTag(await res.json())
}
