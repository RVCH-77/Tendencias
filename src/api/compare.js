// "Comparar términos" (server/controllers/compareController.js): interés de 1 a 5 términos en el
// tiempo y por estado, de Google Trends. Cada comparación cuenta para el límite diario (la
// registra el servidor).
import { api } from './api.js'
import { SESSION_EXPIRED } from './auth.js'
import { USAGE_CHANGED, usageStatus } from './usage.js'

export { COMPARE_PERIODS, DEFAULT_COMPARE_PERIOD, comparePeriod, MAX_TERMS, TERM_MAX } from '../lib/comparePeriods.js'

// → { terms, period, step, geo, timeline: [{ at, values, partial? }], averages, states, statesMode,
//     hasData, sparse, updatedAt, stale? }   stale: Google no respondió y es el último resultado guardado
export async function fetchComparison({ terms, period, geo = 'MX', cat = 0, bg = false, dfs = false }, signal) {
  const params = new URLSearchParams([
    ...terms.map((t) => ['t', t]),
    ['period', period],
    ['geo', geo],
    ...(cat ? [['cat', String(cat)]] : []),
    ...(bg ? [['bg', '1']] : []),
    ...(dfs ? [['dfs', '1']] : []),
  ])
  const res = await fetch(api(`/api/compare?${params}`), { signal, credentials: 'same-origin' })
  if (res.status === 401) window.dispatchEvent(new Event(SESSION_EXPIRED))
  const data = await res.json().catch(() => ({}))
  if (!res.ok) throw new Error(data.error ?? `El servidor respondió ${res.status}`)
  // La barra lateral muestra "12 de 100 consultas hoy" (solo en comparaciones directas).
  if (!bg) {
    usageStatus()
      .then((usage) => window.dispatchEvent(new CustomEvent(USAGE_CHANGED, { detail: usage })))
      .catch(() => {})
  }
  return data
}

// Fecha de cada punto como la espera la gráfica: en hora de México (UTC−6) escrita como si fuera
// UTC, porque los formatos de fecha (lib/format.js) usan timeZone 'UTC'.
const MX_OFFSET = 6 * 3_600_000
export const pointDate = (at, step) => new Date(at - MX_OFFSET).toISOString().slice(0, step === 'hora' ? 16 : 10)

// Enlace a la misma comparación en Google Trends.
export function trendsUrl({ terms, period, geo = 'MX', cat = 0 }, time) {
  const params = new URLSearchParams({ q: terms.join(','), geo, date: time, hl: 'es', ...(cat ? { cat: String(cat) } : {}) })
  return `https://trends.google.com/trends/explore?${params}`
}
