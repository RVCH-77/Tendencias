// "Las 5 tendencias": junta las listas de todas las fuentes y elige los temas con más
// señales. Sin historial propio, el estado de cada tema sale de lo que las fuentes sí dicen:
//  - subiendo: está en Google Tendencias (búsquedas que se dispararon) o su artículo de
//    Wikipedia creció ≥ 50 % contra el día anterior
//  - nuevo: su artículo de Wikipedia no estaba en el top el día anterior
//  - pico: en semana/mes, estuvo pocos días en el top de Wikipedia (subió de golpe)
//  - constante: en semana/mes, estuvo todos los días en el top (popular, no tendencia)
//  - popular: aparece en varias fuentes pero sin señal de crecimiento
import { mentions } from './crossref.js'
import { normalize } from './suggest.js'

export const STATUS = {
  subiendo: { label: 'Subiendo', icon: 'trending', bonus: 3 },
  nuevo: { label: 'Nuevo', icon: 'flame', bonus: 3 },
  pico: { label: 'Pico', icon: 'flame', bonus: 2 },
  popular: { label: 'Popular', icon: 'users', bonus: 0 },
  constante: { label: 'Constante', icon: 'clock', bonus: -1 },
}

// "Resident Evil (película de 2026)" → "Resident Evil"
const shortTitle = (t) => t.replace(/\s*\(.*\)\s*$/, '').trim()

function wikiStatus(item, period, days) {
  if (period === 'dia') {
    if (item.change == null) return 'nuevo'
    return item.change >= 0.5 ? 'subiendo' : 'popular'
  }
  if (item.daysInTop >= days) return 'constante'
  return item.daysInTop <= Math.ceil(days / 3) ? 'pico' : 'popular'
}

/**
 * lists: { google, news, social, wikipedia, suggest, apple } — cada una es un arreglo de
 *   textos (títulos) o { exact } para nombres que solo cuentan completos.
 * google: elementos de Google Tendencias ({ title, traffic }), wiki: de Wikipedia.
 * extra: temas extra a considerar (p. ej. las coincidencias entre fuentes).
 */
export function buildSummary({ lists, google = [], wiki = [], extra = [], newsTitles = [], period = 'dia', days = 1, limit = 5 }) {
  const candidates = new Map()
  const add = (topic, info) => {
    const key = normalize(topic)
    if (!key || candidates.has(key)) return
    candidates.set(key, { topic, ...info })
  }
  for (const g of google) add(g.title, { status: 'subiendo', traffic: g.traffic, ...(g.statesCount ? { statesCount: g.statesCount } : {}) })
  for (const w of wiki) add(shortTitle(w.title), { status: wikiStatus(w, period, days), views: w.views })
  for (const t of extra) add(t, { status: 'popular' })
  for (const n of newsTitles) add(n, { status: 'popular' })

  const order = Object.keys(lists)
  const score = (c) => c.sources.length * 3 + STATUS[c.status].bonus + (c.traffic ? Math.log10(c.traffic) : 0)
  const scored = [...candidates.values()].map((c) => {
    const sources = order.filter((id) =>
      lists[id].some((it) => (typeof it === 'string' ? mentions(c.topic, it) : normalize(it.exact) === normalize(c.topic))),
    )
    return { ...c, sources, score: score({ ...c, sources }) }
  })

  // Fusiona repetidos: "sheinbaum" y "Claudia Sheinbaum" son el mismo tema. Se queda el
  // nombre más completo, se suman las fuentes y se conserva la señal más fuerte.
  const topics = []
  for (const c of scored.filter((c) => c.sources.length > 0).sort((a, b) => b.score - a.score)) {
    const same = topics.find((t) => mentions(t.topic, c.topic) || mentions(c.topic, t.topic))
    if (!same) {
      topics.push({ ...c })
      continue
    }
    same.sources = order.filter((id) => same.sources.includes(id) || c.sources.includes(id))
    if (STATUS[c.status].bonus > STATUS[same.status].bonus) same.status = c.status
    if (c.topic.length > same.topic.length) same.topic = c.topic
    same.traffic = Math.max(same.traffic ?? 0, c.traffic ?? 0) || undefined
    if (c.statesCount || same.statesCount) {
      same.statesCount = Math.max(same.statesCount ?? 0, c.statesCount ?? 0) || undefined
    }
    same.score = score(same)
  }
  return topics.sort((a, b) => b.score - a.score).slice(0, limit)
}
