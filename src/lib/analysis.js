// Junta las funciones de stats.js en un análisis por serie, adaptado a la granularidad.
import { describe, detectSpikes, halfLife, pearson, recentChange } from './stats.js'

// Cuántos periodos anteriores forman la "línea base" de cada punto.
export const BASELINE_WINDOW = { hora: 24, dia: 28, semana: 8, mes: 6 }
// Con cuántos periodos se calcula el cambio reciente (últimos N vs N anteriores).
export const RECENT_WINDOW = { hora: 24, dia: 30, semana: 8, mes: 3 }

export function analyzeSeries(dates, values, { granularity = 'dia', method = 'robusto', threshold = 3, minValue = 0, minRatio = 1.5 } = {}) {
  const summary = describe(values)
  if (!summary) return null
  const spikes = detectSpikes(values, {
    window: BASELINE_WINDOW[granularity],
    method,
    threshold,
    minValue,
    minRatio,
  }).map((s) => ({ ...s, date: dates[s.peak] }))
  const main = spikes.reduce((best, s) => (!best || s.value > best.value ? s : best), null)
  return {
    summary: { ...summary, maxDate: dates[summary.maxIndex] },
    spikes,
    mainSpike: main,
    halfLife: main ? halfLife(values, main.peak, main.baseline) : null,
    change: recentChange(values, RECENT_WINDOW[granularity]),
  }
}

// Matriz de correlación. Se usa log(1 + x) para que un solo pico gigante no domine.
export function correlationMatrix(seriesValues) {
  const logged = seriesValues.map((vs) => vs.map((v) => (v == null ? null : Math.log1p(v))))
  return logged.map((a) => logged.map((b) => pearson(a, b)))
}
