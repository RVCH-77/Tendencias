// Historial por estado (server/controllers/historyController.js): lo que el servidor guarda cada
// hora de "Tendencias ahora" de los 32 estados.
import { api } from './api.js'
import { fetchOk } from './http.js'

// Periodos del historial; "ahora" es la consulta en vivo a Google (lib/stateTrends.js).
export const STATE_PERIODS = [
  { value: 'ahora', label: 'Ahora', text: 'ahora mismo' },
  { value: 'dia', label: 'Hoy', text: 'en las últimas 24 horas' },
  { value: 'semana', label: 'Semana', text: 'en los últimos 7 días' },
  { value: 'mes', label: 'Mes', text: 'en los últimos 30 días' },
]

// Misma forma que fetchAllStates (byState → items), para que la pantalla funcione igual. Cada
// tema trae además `hours` (horas que fue tendencia ahí) y `lastSeen`.
export async function fetchStatesHistory(period, signal) {
  const res = await fetchOk(api(`/api/history/states?period=${period}`), { signal, source: 'El historial' })
  const data = await res.json()
  for (const s of Object.values(data.byState)) for (const it of s.items) it.started = new Date(it.started)
  return { ...data, updated: data.updated ? new Date(data.updated) : null }
}

// Movimiento de las tendencias para el Pulso (lib/momentum.js): period = dia | semana | mes.
// → { step, buckets, recentFrom, prevKnown, coverage, topics: [{ key, title, status, recent, prev, change, series, states, news }] }
export async function fetchMovers(period, signal) {
  const res = await fetchOk(api(`/api/history/movers?period=${period}`), { signal, source: 'El historial' })
  return { ...(await res.json()), updated: new Date() }
}

// → { title, step: 'hora' | 'dia', timeline: [{ at, states }], states: [{ code, hours, firstSeen }] }
export async function fetchTopicHistory(title, period, signal) {
  const res = await fetchOk(api(`/api/history/topic?period=${period}&key=${encodeURIComponent(title)}`), { signal, source: 'El historial' })
  return res.json()
}
