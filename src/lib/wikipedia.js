// Visitas a artículos de Wikipedia (Wikimedia REST API): gratis, sin llave y con CORS.
// Datos diarios desde julio de 2015. Documentación:
// https://doc.wikimedia.org/generated-data-platform/aqs/analytics-api/

import { addDays, dateRange, today } from '../utils/dates.js'

const REST = 'https://wikimedia.org/api/rest_v1/metrics/pageviews'

// En México se lee sobre todo la Wikipedia en español, y también la de inglés.
export const PROJECTS = [
  { id: 'es.wikipedia', label: 'Wikipedia en español' },
  { id: 'en.wikipedia', label: 'Wikipedia en inglés' },
]

export const FIRST_DAY = '2015-07-01'

const apiTitle = (title) => encodeURIComponent(title.replace(/ /g, '_'))
const compact = (s) => s.replaceAll('-', '')
const fromStamp = (t) => `${t.slice(0, 4)}-${t.slice(4, 6)}-${t.slice(6, 8)}`

export const articleUrl = (project, title) =>
  `https://${project.replace('.wikipedia', '')}.wikipedia.org/wiki/${apiTitle(title)}`

// Sugerencias de artículos mientras el usuario escribe. `redirects=resolve` convierte
// "GTA VI" en "Grand Theft Auto VI": las visitas solo cuentan para el título real.
export async function searchArticles(project, query, signal) {
  const lang = project.replace('.wikipedia', '')
  const params = new URLSearchParams({
    action: 'opensearch',
    search: query,
    limit: '8',
    namespace: '0',
    redirects: 'resolve',
    format: 'json',
    origin: '*',
  })
  const res = await fetch(`https://${lang}.wikipedia.org/w/api.php?${params}`, { signal })
  if (!res.ok) throw new Error(`Búsqueda en Wikipedia falló (${res.status})`)
  const [, titles] = await res.json()
  return [...new Set(titles)]
}

// Visitas diarias de un artículo (solo personas; excluye bots identificados).
// Devuelve un valor por cada día del rango: null antes de que existiera el artículo o
// después del último día publicado, 0 en días sin visitas registradas.
export async function fetchPageviews(project, title, start, end, signal) {
  const url = `${REST}/per-article/${project}/all-access/user/${apiTitle(title)}/daily/${compact(start)}/${compact(end)}`
  const res = await fetch(url, { signal })
  const dates = dateRange(start, end)
  if (res.status === 404) return { dates, values: dates.map(() => null) }
  if (!res.ok) throw new Error(`Wikipedia respondió ${res.status} para "${title}"`)
  const { items } = await res.json()
  const byDate = new Map(items.map((it) => [fromStamp(it.timestamp), it.views]))
  const first = items.length ? fromStamp(items[0].timestamp) : null
  const last = items.length ? fromStamp(items.at(-1).timestamp) : null
  const values = dates.map((d) => byDate.get(d) ?? (first && d >= first && d <= last ? 0 : null))
  return { dates, values }
}

// Portadas, páginas especiales y de mantenimiento: mucho tráfico, cero tendencia.
const EXCLUDED = /^(Especial|Special|Wikipedia|Wikipédia|Archivo|File|Ficheiro|Ayuda|Help|Ajuda|Plantilla|Template|Predefinição|Categoría|Category|Categoria|Usuario|Usuaria|User|Usuário|Discusión|Talk|Portal|Anexo_Discusión):/
const MAIN_PAGES = new Set(['Portada', 'Main_Page', '-', 'Página_principal'])

export const isContentArticle = (article) => !EXCLUDED.test(article) && !MAIN_PAGES.has(article)

// Lo más leído DESDE MÉXICO en un día, en cualquier Wikipedia (español, inglés…).
// Por privacidad, Wikimedia redondea las visitas hacia arriba (views_ceil) y solo
// publica artículos con suficiente tráfico.
// country: código ISO ('MX', 'US'…); null = el mundo o un proyecto concreto (`project`, ej. 'es.wikipedia').
export async function fetchTopMexico(date, signal, country = 'MX', project = 'en.wikipedia') {
  const [y, m, d] = date.split('-')
  const url = country ? `${REST}/top-per-country/${country}/all-access/${y}/${m}/${d}` : `${REST}/top/${project}/all-access/${y}/${m}/${d}`
  const res = await fetch(url, { signal })
  if (res.status === 404) return null // el día aún no está procesado
  if (!res.ok) throw new Error(`Wikipedia respondió ${res.status}`)
  const json = await res.json()
  return json.items[0].articles
    .filter((a) => (a.project ?? project).endsWith('.wikipedia') && isContentArticle(a.article))
    .map((a) => ({ article: a.article, project: a.project ?? project, views: a.views_ceil ?? a.views, title: a.article.replace(/_/g, ' ') }))
}

// Wikimedia publica el top por país con 1 a 3 días de retraso y a veces deja huecos (días que
// nunca aparecen). Por eso se busca hacia atrás el último día publicado, en vez de suponer "ayer".
export const MAX_DAYS_BACK = 7

// Último día publicado a partir de `date` (inclusive), retrocediendo hasta `maxBack` días.
// Devuelve { day, top } o null si no hay ninguno en ese rango.
export async function latestTopMexico(date, signal, maxBack = MAX_DAYS_BACK, country = 'MX', project = 'en.wikipedia') {
  for (let i = 0; i < maxBack; i++) {
    const day = addDays(date, -i)
    const top = await fetchTopMexico(day, signal, country, project)
    if (top) return { day, top }
  }
  return null
}

const noData = (label = 'México') => `Wikipedia no ha publicado datos de ${label} en los últimos ${MAX_DAYS_BACK} días. Intenta más tarde.`

// Lo más leído desde un país y su cambio contra el día publicado anterior. Si Wikimedia no publica
// ese país (por privacidad) y se indica `fallbackProject`, usa el top de esa edición de Wikipedia.
export async function fetchTopMovers(date, signal, country = 'MX', label, fallbackProject = null) {
  let usedCountry = country
  let latest = await latestTopMexico(date, signal, MAX_DAYS_BACK, usedCountry)
  if (!latest && fallbackProject && usedCountry) {
    usedCountry = null
    latest = await latestTopMexico(date, signal, MAX_DAYS_BACK, null, fallbackProject)
  }
  if (!latest) throw new Error(noData(label))
  const { day, top } = latest
  const key = (a) => `${a.project}|${a.article}`
  // Día de comparación: el publicado inmediatamente antes (saltando huecos, hasta 3 días).
  const before = await latestTopMexico(addDays(day, -1), signal, 3, usedCountry, fallbackProject ?? 'en.wikipedia')
  const prev = new Map((before?.top ?? []).map((a) => [key(a), a.views]))
  const items = top.slice(0, 30).map((a) => {
    const before = prev.get(key(a)) ?? null
    return { ...a, before, change: before ? a.views / before - 1 : null, url: articleUrl(a.project, a.title) }
  })
  return { items, day, prevDay: before?.day ?? null, fallbackProject: usedCountry === null && country ? fallbackProject : null, updated: new Date() }
}

// Lo más leído desde un país en el periodo. Hoy = el último día publicado (con cambio vs.
// el día anterior); semana o mes = suma de los tops diarios de esos días.
export async function fetchTopMexicoPeriod(period, days, signal, country = 'MX', label, fallbackProject = null) {
  if (period === 'dia') return fetchTopMovers(addDays(today(), -1), signal, country, label, fallbackProject)
  let usedCountry = country
  let latest = await latestTopMexico(addDays(today(), -1), signal, MAX_DAYS_BACK, usedCountry)
  if (!latest && fallbackProject && usedCountry) {
    usedCountry = null
    latest = await latestTopMexico(addDays(today(), -1), signal, MAX_DAYS_BACK, null, fallbackProject)
  }
  if (!latest) throw new Error(noData(label))
  const { day: end, top: last } = latest
  const start = addDays(end, -(days - 1))
  const earlier = await mapLimit(dateRange(start, addDays(end, -1)), 6, (d) => fetchTopMexico(d, signal, usedCountry, fallbackProject ?? 'en.wikipedia'))
  const totals = new Map()
  for (const list of [last, ...earlier]) {
    for (const a of list ?? []) {
      const key = `${a.project}|${a.article}`
      const t = totals.get(key) ?? { ...a, views: 0, daysInTop: 0 }
      t.views += a.views
      t.daysInTop += 1
      totals.set(key, t)
    }
  }
  const items = [...totals.values()]
    .sort((a, b) => b.views - a.views)
    .slice(0, 30)
    .map((a) => ({ ...a, url: articleUrl(a.project, a.title) }))
  return { items, from: start, day: end, days, fallbackProject: usedCountry === null && country ? fallbackProject : null, updated: new Date() }
}

// Ejecuta tareas asíncronas con un máximo de `limit` en paralelo (para no saturar la API).
export async function mapLimit(items, limit, fn) {
  const out = new Array(items.length)
  let next = 0
  async function worker() {
    while (next < items.length) {
      const i = next++
      out[i] = await fn(items[i], i)
    }
  }
  await Promise.all(Array.from({ length: Math.min(limit, items.length) }, worker))
  return out
}
