// Reddit vía sus feeds RSS públicos (la API JSON bloquea consultas sin cuenta).
// Sin cuenta Reddit permite ~1 consulta por minuto: el intermediario guarda 10 min en caché.
import { api } from '../../api/api.js'
import { safeUrl } from '../../utils/safeUrl.js'
import { fetchedAt, fetchOk } from '../../api/http.js'

export const SUBREDDITS = [
  { id: 'popular', label: 'Popular en México' },
  { id: 'mexico', label: 'r/mexico' },
  { id: 'AskMexico', label: 'r/AskMexico' },
  { id: 'mexicocity', label: 'r/mexicocity' },
  { id: 'LigaMX', label: 'r/LigaMX' },
  { id: 'MexicoFinanciero', label: 'r/MexicoFinanciero' },
  { id: 'taquerosprogramadores', label: 'r/taquerosprogramadores' },
]

// Comunidades por país para filtrar búsquedas y "lo más votado" de semana/mes.
const MEXICAN_SUBS = ['mexico', 'AskMexico', 'mexicocity', 'Monterrey', 'Guadalajara', 'MexicoFinanciero', 'LigaMX', 'taquerosprogramadores', 'MexicoBursatil']
const COUNTRY_SUBS = {
  MX: MEXICAN_SUBS,
  ES: ['spain', 'askspain', 'es', 'Madrid', 'Barcelona'],
  AR: ['argentina', 'AskArgentina', 'BuenosAires', 'fulbo'],
  CO: ['Colombia', 'Bogota', 'medellin'],
  CL: ['chile', 'RepublicadeChile', 'Santiago'],
  PE: ['PERU', 'Lima_Peru'],
  VE: ['vzla'],
  UY: ['uruguay'],
  EC: ['ecuador'],
  BR: ['brasil', 'saopaulo', 'futebol', 'investimentos'],
  US: ['news', 'AskReddit', 'politics', 'usa'],
  CA: ['canada', 'AskACanadian', 'toronto', 'vancouver'],
  GB: ['unitedkingdom', 'AskUK', 'london', 'CasualUK'],
  FR: ['france', 'AskFrance', 'paris'],
  DE: ['de', 'germany', 'FragReddit'],
  IT: ['italy', 'Italia'],
  JP: ['japan', 'japanlife', 'tokyo'],
}

export function parseAtom(text) {
  const xml = new DOMParser().parseFromString(text, 'text/xml')
  return [...xml.getElementsByTagName('entry')].map((e) => {
    const get = (tag) => e.getElementsByTagName(tag)[0]
    return {
      title: get('title')?.textContent ?? '',
      subreddit: get('category')?.getAttribute('term') ?? '',
      author: (get('name')?.textContent ?? '').replace(/^\/u\//, ''),
      url: safeUrl(get('link')?.getAttribute('href')),
      published: new Date(get('published')?.textContent ?? get('updated')?.textContent),
      thumbnail: safeUrl(get('media:thumbnail')?.getAttribute('url')) || null,
    }
  })
}

// Periodo de la app → parámetro "t" de Reddit para "lo más votado".
const TIME = { dia: 'day', semana: 'week', mes: 'month' }

// Comunidades que se ofrecen según el país: México conserva su lista; otros países muestran las suyas si existen.
export function subredditsFor(region) {
  if (!region || region.id === 'MX') return SUBREDDITS
  const subs = COUNTRY_SUBS[region.id] ?? []
  return [
    { id: 'popular', label: region.world ? 'Popular en el mundo' : `Popular en ${region.label}` },
    ...subs.slice(0, 6).map((s) => ({ id: s, label: `r/${s}` })),
  ]
}

export function redditHomeFor(region) {
  if (!region || region.id === 'MX') return 'https://www.reddit.com/r/mexico'
  const first = COUNTRY_SUBS[region.id]?.[0]
  return first ? `https://www.reddit.com/r/${first}` : 'https://www.reddit.com/r/popular'
}

// Lo más votado de una comunidad en el periodo.
// "Popular en <país>" solo acepta geo_filter en lo del momento; para semana o mes se usa las comunidades del país o r/popular.
export async function fetchSubreddit(sub, period, signal, region = null) {
  const geo = region ? region.redditGeo : 'MX'
  const localSubs = !region ? MEXICAN_SUBS : COUNTRY_SUBS[region.id]
  const path =
    sub !== 'popular'
      ? `r/${sub}/top/.rss?t=${TIME[period]}&limit=25`
      : period === 'dia'
        ? `r/popular/.rss?${geo ? `geo_filter=${geo}&` : ''}limit=25`
        : localSubs?.length
          ? `r/${localSubs.join('+')}/top/.rss?t=${TIME[period]}&limit=25`
          : `r/popular/top/.rss?t=${TIME[period]}&limit=25`
  const res = await fetchOk(api(`/api/reddit/${path}`), { signal, source: 'Reddit' })
  return { items: parseAtom(await res.text()), updated: fetchedAt(res) }
}

// Busca el tema dentro de las comunidades del país (si existen) o en todo Reddit.
export async function searchReddit(query, period, signal, region = null) {
  const localSubs = !region ? MEXICAN_SUBS : COUNTRY_SUBS[region.id]
  if (localSubs?.length) {
    const params = new URLSearchParams({ q: query, restrict_sr: 'on', sort: 'top', t: TIME[period], limit: '25' })
    const res = await fetchOk(api(`/api/reddit/r/${localSubs.join('+')}/search.rss?${params}`), { signal, source: 'Reddit' })
    return { items: parseAtom(await res.text()), updated: fetchedAt(res) }
  }
  const q = region && !region.world ? `${query} ${region.label}` : query
  const params = new URLSearchParams({ q, sort: 'top', t: TIME[period], limit: '25' })
  const res = await fetchOk(api(`/api/reddit/search.rss?${params}`), { signal, source: 'Reddit' })
  return { items: parseAtom(await res.text()), updated: fetchedAt(res) }
}
