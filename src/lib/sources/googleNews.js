// Google Noticias (RSS vía intermediario): portada del día y búsqueda por tema, en la edición
// del país elegido (lib/countries.js → regionFor). Sin región, México.
import { api } from '../../api/api.js'
import { regionFor } from '../../utils/geo/countries.js'
import { safeUrl } from '../../utils/safeUrl.js'
import { fetchedAt, fetchOk } from '../../api/http.js'
import { mapLimit } from '../../utils/async.js'

const MX = regionFor('MX')

// "Titular - Medio" → { headline: 'Titular', outlet: 'Medio' }
export function splitHeadline(title, outlet = '') {
  const suffix = outlet ? ` - ${outlet}` : null
  if (suffix && title.endsWith(suffix)) return { headline: title.slice(0, -suffix.length), outlet }
  const i = title.lastIndexOf(' - ')
  return i > 0 ? { headline: title.slice(0, i), outlet: outlet || title.slice(i + 3) } : { headline: title, outlet }
}

function parseItems(text) {
  const xml = new DOMParser().parseFromString(text, 'text/xml')
  return [...xml.getElementsByTagName('item')].map((item) => {
    const get = (tag) => item.getElementsByTagName(tag)[0]?.textContent ?? ''
    const { headline, outlet } = splitHeadline(get('title'), get('source'))
    return { title: headline, outlet, url: safeUrl(get('link')), published: new Date(get('pubDate')) }
  })
}

const WHEN = { dia: '1d', semana: '7d', mes: '30d' }

async function search(query, signal, region = MX) {
  const res = await fetchOk(api(`/api/gnews/search?q=${encodeURIComponent(query)}&${region.edition}`), { signal, source: 'Google Noticias' })
  return { items: parseItems(await res.text()), updated: fetchedAt(res) }
}

export async function fetchTopStories(signal, region = MX) {
  const res = await fetchOk(api(`/api/gnews?${region.edition}`), { signal, source: 'Google Noticias' })
  return { items: parseItems(await res.text()), updated: fetchedAt(res) }
}

// Noticias del periodo: hoy, la portada; semana o mes, las notas más relevantes sobre
// el país en ese lapso (la portada de Google Noticias no tiene historial).
export function fetchNewsForPeriod(period, signal, region = MX) {
  if (period === 'dia') return fetchTopStories(signal, region)
  return search(`${region.world ? 'noticias internacionales' : region.label} when:${WHEN[period]}`, signal, region)
}

// Búsqueda libre (admite OR y comillas) limitada al periodo, en el orden de relevancia de Google.
export const searchNewsQuery = (query, period, signal, region = MX) => search(`${query} when:${WHEN[period]}`, signal, region)

// El "por qué" de una tendencia: el titular más relevante sobre el tema en el periodo.
// Devuelve { [tema]: nota | null }; hace máximo 3 consultas a la vez.
export async function fetchHeadlines(topics, period, signal, region = MX) {
  const out = {}
  await mapLimit(topics, 3, async (topic) => {
    const { items } = await search(`${topic} when:${WHEN[period]}`, signal, region).catch(() => ({ items: [] }))
    out[topic] = items[0] ?? null
  })
  return out
}

// Notas de medios sobre un tema en el periodo (máximo 100).
export async function searchNews(topic, period, signal, region = MX) {
  const { items, updated } = await search(`${topic} when:${WHEN[period]}`, signal, region)
  items.sort((a, b) => b.published - a.published)
  return { items, capped: items.length >= 100, updated }
}
