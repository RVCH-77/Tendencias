// Ciclo de vida de una tendencia (alcance 2.6): a partir de una serie diaria (p. ej. visitas a
// Wikipedia) identifica sus etapas:
//
//   aparición → inicio del crecimiento → velocidad → punto máximo → permanencia → disminución → repuntes
//
// Se apoya en detectSpikes (stats.js): una "ola" es un pico (z ≥ 3 y ≥ ×1.5 su línea base). La ola
// principal es la más alta. Alrededor de ella:
//   - Nivel activo: línea base + 20 % de lo que subió (pico − línea base). Por encima, la tendencia
//     está "vigente"; por debajo, volvió a su nivel normal.
//   - Inicio del crecimiento: desde el pico hacia atrás, el primer día por encima del nivel activo.
//   - Fin: desde el pico hacia adelante, el primer día por debajo del nivel activo (null = sigue vigente).
//   - Permanencia: del inicio al fin (o a hoy). Disminución: del pico al fin.
//   - Repuntes: olas posteriores a la principal.
// Todas las funciones son puras.

import { detectSpikes, halfLife, mean, median } from './stats.js'

export const STAGES = {
  creciendo: { label: 'En crecimiento', tone: 'up' },
  pico: { label: 'En su punto máximo', tone: 'up' },
  repunte: { label: 'Repuntando', tone: 'up' },
  disminuyendo: { label: 'En disminución', tone: 'down' },
  terminada: { label: 'Volvió a su nivel normal', tone: 'flat' },
  estable: { label: 'Estable, sin picos', tone: 'flat' },
}

const ACTIVE_SHARE = 0.2 // nivel activo = línea base + 20 % de la subida
const isNum = (x) => x != null && Number.isFinite(x)

// Desde `peak` hacia atrás, el primer índice de la racha por encima de `level`.
function riseStart(xs, peak, level) {
  let i = peak
  while (i > 0 && isNum(xs[i - 1]) && xs[i - 1] > level) i--
  return i
}

// Desde `peak` hacia adelante, el primer índice por debajo (o igual) de `level`; null si no baja.
function fallEnd(xs, peak, level) {
  for (let j = peak + 1; j < xs.length; j++) if (isNum(xs[j]) && xs[j] <= level) return j
  return null
}

// Una ola alrededor de un pico de detectSpikes, con sus fechas.
function wave(dates, xs, spike) {
  const level = spike.baseline + (xs[spike.peak] - spike.baseline) * ACTIVE_SHARE
  const start = riseStart(xs, spike.peak, level)
  const end = fallEnd(xs, spike.peak, level)
  return { ...spike, level, start, end, date: dates[spike.peak], startDate: dates[start], endDate: end == null ? null : dates[end] }
}

// Cambio de los últimos n puntos contra los n anteriores (null si no hay con qué comparar).
function lastChange(xs, n) {
  const recent = mean(xs.slice(-n))
  const prev = mean(xs.slice(-2 * n, -n))
  return recent != null && prev > 0 ? recent / prev - 1 : null
}

/**
 * dates, values: serie diaria (mismo largo). Opciones como analyzeSeries (window = línea base).
 * → null si no hay datos, o:
 *   { stage, baseline, waves, appearance, growth, peak, speed, end, ongoing, duration, decline, rebounds }
 *   Fechas en el formato de `dates`; duraciones en número de puntos (días).
 */
export function lifecycle(dates, values, { window = 28, threshold = 3, minValue = 0, minRatio = 1.5 } = {}) {
  const xs = values
  const last = xs.length - 1
  if (last < 1 || !xs.some(isNum)) return null
  const spikes = detectSpikes(xs, { window, threshold, minValue, minRatio, method: 'robusto' })
  const waves = spikes.map((s) => wave(dates, xs, s))

  if (!waves.length) {
    const change = lastChange(xs, 7)
    const stage = change == null ? 'estable' : change >= 0.3 ? 'creciendo' : change <= -0.3 ? 'disminuyendo' : 'estable'
    return { stage, baseline: median(xs), waves: [], appearance: null, growth: null, peak: null, speed: null, end: null, ongoing: false, duration: null, decline: null, rebounds: [], change }
  }

  const main = waves.reduce((best, w) => (w.value > best.value ? w : best))
  const first = waves[0]
  const rebounds = waves.filter((w) => w.peak > main.peak)

  // Velocidad: del último día "normal" (antes del inicio) al pico.
  const fromIndex = Math.max(main.start - 1, 0)
  const fromValue = isNum(xs[fromIndex]) && xs[fromIndex] > 0 ? xs[fromIndex] : main.baseline
  const days = Math.max(main.peak - fromIndex, 1)
  const multiple = fromValue > 0 ? main.value / fromValue : null
  const dailyPct = multiple != null && multiple > 0 ? multiple ** (1 / days) - 1 : null

  const ongoing = main.end == null
  const lastWave = waves[waves.length - 1]
  let stage
  if (lastWave !== main && lastWave.end == null) stage = 'repunte'
  else if (!ongoing) stage = 'terminada'
  else if (main.peak >= last - 1 || xs[last] >= 0.9 * main.value) stage = 'pico'
  else stage = (lastChange(xs, 3) ?? -1) > 0.1 ? 'creciendo' : 'disminuyendo'

  return {
    stage,
    baseline: main.baseline,
    waves: waves.length,
    appearance: { date: first.startDate, beforeWindow: first.start === 0 },
    growth: { date: main.startDate, beforeWindow: main.start === 0 },
    peak: { date: main.date, value: main.value, ratio: main.ratio },
    speed: { days, multiple, dailyPct, accelerated: multiple != null && multiple >= 3 && days <= 3 },
    end: ongoing ? null : { date: main.endDate },
    ongoing,
    duration: (ongoing ? last + 1 : main.end) - main.start,
    decline: { days: ongoing ? null : main.end - main.peak, sinceDays: last - main.peak, halfLife: halfLife(xs, main.peak, main.baseline) },
    rebounds: rebounds.map((w) => ({ date: w.date, value: w.value, ratio: w.ratio })),
    change: lastChange(xs, 7),
  }
}
