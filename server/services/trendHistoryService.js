// Historial por estado. Google ("Tendencias ahora") solo da lo de las últimas horas, así que el
// servidor guarda cada hora qué temas son tendencia en cada estado y en el país; con eso la
// pantalla "Por estado" puede mostrar Hoy, la semana o el mes, y cómo evolucionó un tema.
//
//   start()            arranca la recolección (la llaman server/apiServer.js y vitePlugin.js)
//   collect()          guarda la hora actual de los estados que falten (se puede llamar a mano)
//   statesHistory(p)   { byState, coverage } del periodo, con la misma forma que la vista en vivo
//   topicHistory(k,p)  { timeline, states } de un tema: en cuántos estados fue tendencia y cuándo
//   categoriesHistory(p) temas agrupados por categoría: presencia, cambio, estados y temas
//   movers(p)          temas en crecimiento, nuevos, en su pico, estables, en disminución y perdiendo relevancia
//
// Cada 10 minutos revisa si a la hora actual le falta algún estado: así una hora no se pierde si
// el servidor estuvo apagado unos minutos, y al reiniciarlo no se repite (hasSample). Las
// consultas pasan por el mismo intermediario con caché que usa la página (feedsService).

import { CATEGORIES } from '../../src/lib/categories.js'
import { classifyMomentum, MOMENTUM_ORDER, MOMENTUM_WINDOWS } from '../../src/lib/momentum.js'
import { STATES } from '../../src/utils/geo/states.js'
import { safeUrl } from '../../src/utils/safeUrl.js'
import { parseTraffic, topicKey } from '../../src/lib/trendKeys.js'
import { config } from '../config/index.js'
import * as Trend from '../models/trendModel.js'
import { badRequest } from '../utils/errors.js'
import * as categoryService from './categoryService.js'
import { getFeed } from './feedsService.js'

const HOUR = 3_600_000
const DAY = 24 * HOUR
const CHECK_EVERY = 10 * 60_000
const GEOS = ['MX', ...STATES.map((s) => s.code)]
const PERIODS = { dia: DAY, semana: 7 * DAY, mes: 30 * DAY }
const PER_STATE = 40 // temas por estado en la vista de un periodo

// ---------------------------------------------------------------- leer el RSS de Google
const decode = (s) =>
  s
    .replace(/^<!\[CDATA\[([\s\S]*)\]\]>$/, '$1')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#39;|&apos;/g, "'")
    .replace(/&#(\d+);/g, (_, n) => String.fromCodePoint(Number(n)))
    .replace(/&amp;/g, '&')
    .trim()
const tag = (xml, name) => {
  const m = new RegExp(`<${name}>([\\s\\S]*?)</${name}>`).exec(xml)
  return m ? decode(m[1]) : ''
}

// Temas del RSS, de más a menos tráfico y sin repetidos: [{ key, title, traffic, news }]
export function parseRss(text) {
  const items = [...String(text).matchAll(/<item>([\s\S]*?)<\/item>/g)].map(([, xml]) => {
    const news = /<ht:news_item>([\s\S]*?)<\/ht:news_item>/.exec(xml)?.[1]
    return {
      key: topicKey(tag(xml, 'title')),
      title: tag(xml, 'title'),
      traffic: parseTraffic(tag(xml, 'ht:approx_traffic')),
      news: news ? { title: tag(news, 'ht:news_item_title').slice(0, 300), url: safeUrl(tag(news, 'ht:news_item_url')).slice(0, 1000), source: tag(news, 'ht:news_item_source').slice(0, 100) } : null,
    }
  })
  const seen = new Set()
  return items
    .filter((i) => i.key && i.title)
    .sort((a, b) => b.traffic - a.traffic)
    .filter((i) => !seen.has(i.key) && seen.add(i.key))
}

// ---------------------------------------------------------------- recolección
async function collectGeo(geo, sampledAt) {
  if (await Trend.hasSample(geo, sampledAt)) return 0
  const feed = await getFeed(`/api/gtrends?geo=${geo}&hl=es`)
  if (!feed || feed.entry.status !== 200) throw new Error(`Google respondió ${feed?.entry.status}`)
  const items = parseRss(feed.entry.body.toString('utf8')).map((i) => ({ ...i, key: i.key.slice(0, 200), title: i.title.slice(0, 200) }))
  await Trend.addSamples(items.map((i, n) => ({ geo, sampledAt, topicKey: i.key, position: n + 1, traffic: Math.min(i.traffic, 2_000_000_000) })))
  for (const i of items) await Trend.upsertTopic({ topicKey: i.key, title: i.title, newsTitle: i.news?.title, newsUrl: i.news?.url, newsSource: i.news?.source, at: sampledAt })
  return items.length
}

// Guarda la hora actual de los estados que falten (4 a la vez). Un estado que falla no detiene
// a los demás; se reintenta en la siguiente revisión. Devuelve { saved, failed }.
export async function collect(now = Date.now()) {
  const sampledAt = Math.floor(now / HOUR) * HOUR
  let saved = 0
  const failed = []
  const queue = [...GEOS]
  await Promise.all(
    Array.from({ length: 4 }, async () => {
      for (let geo = queue.shift(); geo; geo = queue.shift()) {
        try {
          const n = await collectGeo(geo, sampledAt) // primero esperar, luego sumar: con `saved += await …` se pierden sumas
          saved += n
        } catch (e) {
          failed.push(`${geo}: ${e.message}`)
        }
      }
    }),
  )
  return { saved, failed }
}

let lastCleanup = 0
async function cleanup(now) {
  if (now - lastCleanup < DAY) return
  lastCleanup = now
  const before = now - config.history.retentionDays * DAY
  await Trend.removeBefore(before)
  await Trend.removeTopicsBefore(before)
  version++
}

let started = false
let lastHour = 0 // hora ya completa en este proceso (para no consultar la base cada 10 min)
export function start() {
  if (started || !config.history.enabled) return
  started = true
  const tick = async () => {
    const now = Date.now()
    const hour = Math.floor(now / HOUR) * HOUR
    try {
      if (hour !== lastHour) {
        const { saved, failed } = await collect(now)
        if (saved) version++
        if (!failed.length) lastHour = hour
        if (saved || failed.length) console.log(`[historial] ${new Date(hour).toISOString().slice(0, 13)}h: ${saved} temas guardados${failed.length ? ` · fallaron ${failed.length}: ${failed.slice(0, 3).join('; ')}` : ''}`)
      }
      await cleanup(now)
    } catch (e) {
      console.error('[historial] No se pudo guardar:', e.message)
    }
  }
  setTimeout(tick, 15_000).unref() // deja arrancar el servidor primero
  setInterval(tick, CHECK_EVERY).unref()
}

// ---------------------------------------------------------------- consultas
const sinceOf = (period, now) => {
  if (!PERIODS[period]) throw badRequest('Periodo no válido')
  return now - PERIODS[period]
}
const searchUrl = (title) => `https://www.google.com/search?q=${encodeURIComponent(title)}&tbm=nws`

// Lo de un periodo con la misma forma que "Tendencias ahora" (lib/stateTrends.js → fetchAllStates),
// para que la pantalla funcione igual: { byState: { 'MX-JAL': { items } }, coverage, updated }.
// Cada tema trae además `hours` (horas que fue tendencia en ese estado) y `lastSeen`.
// Los datos cambian una vez por hora: el resultado de cada periodo se guarda unos minutos (o hasta
// la siguiente recolección) en lugar de recalcularlo en cada visita.
const HISTORY_TTL = 5 * 60_000
const historyCache = new Map() // period → { at, version, value }
let version = 0 // sube cada vez que se guarda una hora nueva o se limpia

export async function statesHistory(period, now = Date.now()) {
  const hit = historyCache.get(period)
  if (hit && hit.version === version && now - hit.at < HISTORY_TTL) return hit.value
  const value = await buildStatesHistory(period, now)
  historyCache.set(period, { at: now, version, value })
  return value
}

async function buildStatesHistory(period, now) {
  const since = sinceOf(period, now)
  const [rows, coverage] = await Promise.all([Trend.statesSummary(since), Trend.coverage()])
  const groups = new Map()
  for (const r of rows) {
    const list = groups.get(r.geo)
    if (list) list.push(r)
    else groups.set(r.geo, [r])
  }
  const top = new Map([...groups].map(([geo, list]) => [geo, list.sort((a, b) => b.hours - a.hours || a.best - b.best || b.peak - a.peak).slice(0, PER_STATE)]))
  const info = await Trend.topicsInfo([...new Set([...top.values()].flat().map((r) => r.topicKey))])
  const byState = {}
  for (const s of STATES) {
    byState[s.code] = {
      items: (top.get(s.code) ?? []).map((r) => {
        const t = info.get(r.topicKey) ?? { title: r.topicKey, news: null }
        return { title: t.title, traffic: r.peak, hours: r.hours, started: r.firstSeen, lastSeen: r.lastSeen, news: t.news ? [t.news] : [], url: searchUrl(t.title) }
      }),
    }
  }
  return { byState, coverage, since, updated: coverage?.last ?? null }
}

// ---------------------------------------------------------------- movimiento (Pulso)
// Cómo se mueven las tendencias (alcance 2.5): compara el periodo actual con el anterior del
// mismo largo y clasifica cada tema (lib/momentum.js). Las ventanas terminan en la última hora
// guardada (no en "ahora"): si el servidor estuvo apagado, no se cuentan como horas vacías.
//   → { period, step, buckets: [ms], recentFrom, prevKnown, coverage, topics: [{ key, title, status,
//       recent, prev, change, series, states: [{ code, hours }], news }] }
const MOVERS_CANDIDATES = 300 // temas con más presencia que se clasifican
const MOVERS_PER_STATUS = 15
const CATEGORY_TOPICS = 40 // temas que se mandan de cada categoría
const derivedCache = new Map() // 'movers:dia' | 'categories:semana' → { at, version, value }

// Resultado guardado unos minutos; se rehace si llegó una hora nueva o alguien corrigió una categoría.
async function cached(name, build, now) {
  const v = `${version}:${categoryService.version()}`
  const hit = derivedCache.get(name)
  if (hit && hit.version === v && now - hit.at < HISTORY_TTL) return hit.value
  const value = await build()
  derivedCache.set(name, { at: now, version: v, value })
  return value
}

// Ventanas de un periodo: el actual y el anterior del mismo largo, terminando en la última hora
// guardada, con cuántas horas tiene cada uno.
async function windowsOf(period) {
  const win = MOMENTUM_WINDOWS[period]
  if (!win) throw badRequest('Periodo no válido')
  const { span, step } = win
  const coverage = await Trend.coverage()
  const base = { period, step: step === HOUR ? 'hora' : 'dia', coverage, n: Math.round(span / step) }
  if (!coverage) return { ...base, empty: true, buckets: [], recentFrom: null, prevKnown: false, hours: null }
  const until = coverage.last + HOUR
  const recentFrom = until - span
  const prevFrom = until - 2 * span
  // Horas guardadas en cada periodo: si el servidor estuvo apagado, hay huecos. Sin al menos la
  // mitad de las horas del periodo anterior no se puede decir que un tema es nuevo o que bajó.
  const expected = Math.round(span / HOUR)
  const [prevHours, recentHours] = await Promise.all([Trend.hoursBetween(prevFrom, recentFrom), Trend.hoursBetween(recentFrom, until)])
  return {
    ...base,
    empty: false,
    stepMs: step,
    until,
    prevFrom,
    recentFrom,
    buckets: Array.from({ length: 2 * base.n }, (_, i) => prevFrom + i * step),
    prevKnown: coverage.first <= prevFrom && prevHours >= expected / 2,
    hours: { expected, prev: prevHours, recent: recentHours },
  }
}
const publicMeta = ({ period, step, coverage, buckets, recentFrom, prevKnown, hours }) => ({ period, step, coverage, buckets, recentFrom, prevKnown, hours })

// [{ topicKey, geo, hours, peak }] → Map(topicKey → [{ code, hours, peak }] de más a menos horas)
function groupStates(rows) {
  const states = new Map()
  for (const s of rows) {
    const list = states.get(s.topicKey) ?? []
    list.push({ code: s.geo, hours: s.hours, peak: s.peak ?? 0 })
    states.set(s.topicKey, list)
  }
  for (const list of states.values()) list.sort((a, b) => b.hours - a.hours)
  return states
}

export const movers = (period, now = Date.now()) => cached(`movers:${period}`, () => buildMovers(period), now)

async function buildMovers(period) {
  const w = await windowsOf(period)
  if (w.empty) return { ...publicMeta(w), topics: [] }
  const totals = await Trend.momentumTotals(w.prevFrom, w.recentFrom, w.until)
  const candidates = totals
    .filter((t) => t.recent + t.prev >= 2)
    .sort((a, b) => b.recent + b.prev - (a.recent + a.prev))
    .slice(0, MOVERS_CANDIDATES)
  if (!candidates.length) return { ...publicMeta(w), topics: [] }
  const keys = candidates.map((t) => t.topicKey)
  const [hourly, perState, info, overrides] = await Promise.all([
    Trend.hourlyStates(keys, w.prevFrom, w.until),
    Trend.statesHours(keys, w.recentFrom, w.until),
    Trend.topicsInfo(keys),
    categoryService.overrides(),
  ])

  const series = new Map(keys.map((k) => [k, new Array(2 * w.n).fill(0)]))
  for (const h of hourly) {
    const i = Math.floor((h.sampledAt - w.prevFrom) / w.stepMs)
    if (i >= 0 && i < 2 * w.n) series.get(h.topicKey)[i] += h.geos
  }
  const states = groupStates(perState)

  const groups = Object.fromEntries(MOMENTUM_ORDER.map((s) => [s, []]))
  for (const key of keys) {
    const s = series.get(key)
    const m = classifyMomentum(s, { prevKnown: w.prevKnown })
    if (m.recent === 0 && !w.prevKnown) continue // solo estuvo en un periodo anterior incompleto
    const t = info.get(key) ?? { title: key, news: null }
    const { category } = categoryService.categorize(overrides, { key, title: t.title, context: t.news?.title })
    const stList = states.get(key) ?? []
    const traffic = stList.reduce((acc, st) => acc + (st.peak ?? 0), 0)
    groups[m.status].push({ key, title: t.title, category, ...m, traffic, series: s, states: stList, news: t.news })
  }
  // Orden dentro de cada grupo: lo que más se movió primero.
  const weight = {
    subiendo: (t) => t.recent - (t.prev ?? 0),
    nuevo: (t) => t.recent,
    pico: (t) => t.recent,
    estable: (t) => t.recent,
    disminuyendo: (t) => (t.prev ?? 0) - t.recent,
    perdiendo: (t) => t.recent,
  }
  const topics = MOMENTUM_ORDER.flatMap((status) => groups[status].sort((a, b) => weight[status](b) - weight[status](a)).slice(0, MOVERS_PER_STATUS))
  return { ...publicMeta(w), topics }
}

// ---------------------------------------------------------------- categorías
// Tendencias agrupadas por categoría (alcances 2.3 y 2.7): todos los temas del periodo actual y del
// anterior, cada uno en su categoría (reglas + correcciones). Por categoría: presencia (estados-hora)
// en cada tramo, cambio contra el periodo anterior, cuántos temas, en qué estados pesa más y sus
// temas principales con su movimiento.
//   → { period, step, buckets, recentFrom, prevKnown, hours, total: { recent, prev, series, byState },
//       categories: [{ id, recent, prev, change, topicCount, series, byState, topics: [...] }] }
export const categoriesHistory = (period, now = Date.now()) => cached(`categories:${period}`, () => buildCategories(period), now)

async function buildCategories(period) {
  const w = await windowsOf(period)
  const zero = () => new Array(2 * w.n).fill(0)
  const blank = (id) => ({ id, recent: 0, prev: 0, change: null, topicCount: 0, series: zero(), byState: {}, topics: [] })
  const out = { ...publicMeta(w), total: { recent: 0, prev: 0, series: zero(), byState: {} }, categories: CATEGORIES.map((c) => blank(c.id)) }
  if (w.empty) return out
  const [counts, perState, overrides] = await Promise.all([
    Trend.bucketCounts(w.prevFrom, w.until, w.stepMs),
    Trend.statesHours(null, w.recentFrom, w.until),
    categoryService.overrides(),
  ])
  const series = new Map()
  for (const r of counts) {
    if (r.bucket < 0 || r.bucket >= 2 * w.n) continue
    const s = series.get(r.topicKey) ?? zero()
    s[r.bucket] += r.count
    series.set(r.topicKey, s)
  }
  const keys = [...series.keys()]
  const info = await Trend.topicsInfo(keys)
  const states = groupStates(perState)
  const byId = new Map(out.categories.map((c) => [c.id, c]))

  for (const key of keys) {
    const s = series.get(key)
    const m = classifyMomentum(s, { prevKnown: w.prevKnown })
    if (m.recent === 0 && !w.prevKnown) continue
    const t = info.get(key) ?? { title: key, news: null }
    const cat = categoryService.categorize(overrides, { key, title: t.title, context: t.news?.title })
    const c = byId.get(cat.category)
    const st = states.get(key) ?? []
    c.recent += m.recent
    c.prev += m.prev ?? 0
    if (m.recent > 0) c.topicCount++
    s.forEach((v, i) => {
      c.series[i] += v
      out.total.series[i] += v
    })
    for (const x of st) {
      c.byState[x.code] = (c.byState[x.code] ?? 0) + x.hours
      out.total.byState[x.code] = (out.total.byState[x.code] ?? 0) + x.hours
    }
    c.topics.push({ key, title: t.title, ...m, series: s, states: st.length, topStates: st.slice(0, 5).map((x) => x.code), matched: cat.matched, manual: cat.manual, news: t.news })
  }
  for (const c of out.categories) {
    c.change = w.prevKnown && c.prev > 0 ? c.recent / c.prev - 1 : null
    c.topics = c.topics.sort((a, b) => b.recent - a.recent || (b.prev ?? 0) - (a.prev ?? 0)).slice(0, CATEGORY_TOPICS)
    out.total.recent += c.recent
    out.total.prev += c.prev
  }
  out.categories.sort((a, b) => b.recent - a.recent)
  return out
}

// Evolución de un tema: en cuántos estados fue tendencia en cada tramo (horas en "Hoy", días en
// semana y mes) y en qué estados, con cuántas horas cada uno.
export async function topicHistory(rawKey, period, now = Date.now()) {
  const key = topicKey(rawKey ?? '').slice(0, 200)
  if (!key) throw badRequest('Falta el tema')
  const since = sinceOf(period, now)
  const step = period === 'dia' ? HOUR : DAY
  // Los días cortan a medianoche de México (UTC−6), no de UTC.
  const offset = step === DAY ? 6 * HOUR : 0
  const bucketOf = (ms) => Math.floor((ms - offset) / step) * step + offset
  const samples = await Trend.topicSamples(key, since)
  const buckets = new Map()
  const perState = new Map()
  for (const s of samples) {
    const t = bucketOf(s.sampledAt)
    buckets.set(t, (buckets.get(t) ?? new Set()).add(s.geo))
    const st = perState.get(s.geo) ?? { code: s.geo, hours: 0, firstSeen: s.sampledAt }
    st.hours++
    perState.set(s.geo, st)
  }
  const timeline = []
  for (let t = bucketOf(since); t <= now; t += step) timeline.push({ at: t, states: buckets.get(t)?.size ?? 0 })
  const info = (await Trend.topicsInfo([key])).get(key)
  return { key, title: info?.title ?? key, step: period === 'dia' ? 'hora' : 'dia', timeline, states: [...perState.values()].sort((a, b) => b.hours - a.hours) }
}
