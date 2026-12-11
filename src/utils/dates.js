// Fechas como texto 'YYYY-MM-DD' en UTC, para evitar sorpresas de zona horaria.

const DAY = 86400000

// Acepta también 'YYYY-MM-DDTHH' (datos por hora de Google Trends).
export const toDate = (s) => new Date(s.length > 10 ? `${s.slice(0, 13)}:00:00Z` : `${s}T00:00:00Z`)
export const fromDate = (d) => d.toISOString().slice(0, 10)

export function addDays(s, n) {
  return fromDate(new Date(toDate(s).getTime() + n * DAY))
}

export function diffDays(a, b) {
  return Math.round((toDate(b) - toDate(a)) / DAY)
}

export function today() {
  return fromDate(new Date())
}

export function dateRange(start, end) {
  const out = []
  for (let d = start; d <= end; d = addDays(d, 1)) out.push(d)
  return out
}

// Inicio del periodo al que pertenece una fecha: lunes de la semana o día 1 del mes.
export function periodStart(s, granularity) {
  if (granularity === 'semana') {
    const dow = (toDate(s).getUTCDay() + 6) % 7 // lunes = 0
    return addDays(s, -dow)
  }
  if (granularity === 'mes') return `${s.slice(0, 7)}-01`
  return s
}

function periodLength(start, granularity) {
  if (granularity === 'semana') return 7
  if (granularity === 'mes') {
    const d = toDate(start)
    return new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + 1, 0)).getUTCDate()
  }
  return 1
}

// Suma una serie diaria por semana o mes. Un periodo incompleto (una semana con solo
// 3 días) parecería una caída falsa, así que:
//  - se descartan los periodos de las orillas que el rango no cubre completos
//  - una serie a la que le faltan días en un periodo queda en null para ese periodo
export function aggregate(dates, seriesValues, granularity) {
  if (granularity === 'dia') return { dates, seriesValues }
  const keys = []
  const index = new Map()
  const days = []
  const sums = seriesValues.map(() => [])
  const filled = seriesValues.map(() => [])
  dates.forEach((d, i) => {
    const k = periodStart(d, granularity)
    if (!index.has(k)) {
      index.set(k, keys.length)
      keys.push(k)
      days.push(0)
      sums.forEach((s) => s.push(0))
      filled.forEach((f) => f.push(0))
    }
    const j = index.get(k)
    days[j]++
    seriesValues.forEach((vals, s) => {
      if (vals[i] != null) {
        sums[s][j] += vals[i]
        filled[s][j]++
      }
    })
  })
  const keep = keys.map((k, j) => days[j] === periodLength(k, granularity))
  return {
    dates: keys.filter((_, j) => keep[j]),
    seriesValues: sums.map((s, si) => s.map((v, j) => (filled[si][j] === days[j] ? v : null)).filter((_, j) => keep[j])),
  }
}

// Suma una serie diaria en los periodos que define otra fuente (p. ej. las semanas
// de un CSV de Google Trends). Cada periodo va de su fecha a la siguiente.
export function bucketByStarts(dates, values, starts) {
  const byDate = new Map(dates.map((d, i) => [d, values[i]]))
  return starts.map((start, i) => {
    const next = starts[i + 1] ?? addDays(start, diffDays(starts[i - 1] ?? start, start) || 1)
    let total = 0
    for (let d = start; d < next; d = addDays(d, 1)) {
      const v = byDate.get(d)
      if (v == null) return null // periodo sin datos completos
      total += v
    }
    return total
  })
}
