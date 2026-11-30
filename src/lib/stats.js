// Estadística para series de tiempo de tendencias.
// Todas las funciones son puras: reciben arreglos de números (null = sin dato).

const isNum = (x) => x != null && Number.isFinite(x)
export const clean = (xs) => xs.filter(isNum)

export function sum(xs) {
  return clean(xs).reduce((a, b) => a + b, 0)
}

export function mean(xs) {
  const v = clean(xs)
  return v.length ? sum(v) / v.length : null
}

export function median(xs) {
  const v = clean(xs).sort((a, b) => a - b)
  if (!v.length) return null
  const m = Math.floor(v.length / 2)
  return v.length % 2 ? v[m] : (v[m - 1] + v[m]) / 2
}

// Desviación estándar muestral (divide entre n - 1).
export function stdDev(xs) {
  const v = clean(xs)
  if (v.length < 2) return null
  const m = mean(v)
  return Math.sqrt(v.reduce((a, x) => a + (x - m) ** 2, 0) / (v.length - 1))
}

// Desviación absoluta mediana: la "desviación estándar" robusta.
// Un pico enorme no la infla, a diferencia de stdDev.
export function mad(xs) {
  const m = median(xs)
  if (m == null) return null
  return median(clean(xs).map((x) => Math.abs(x - m)))
}

// Promedio móvil hacia atrás: cada punto es el promedio de los últimos `window` valores.
export function movingAverage(xs, window) {
  return xs.map((_, i) => {
    if (i < window - 1) return null
    const slice = xs.slice(i - window + 1, i + 1)
    return clean(slice).length === window ? mean(slice) : null
  })
}

// Escala la serie para que su máximo valga 100 (lo mismo que hace Google Trends).
export function normalize100(xs) {
  const max = Math.max(...clean(xs), 0)
  return xs.map((x) => (isNum(x) && max > 0 ? (x / max) * 100 : null))
}

// z-score contra una ventana móvil de los `window` periodos ANTERIORES.
//  - clasico: (x - media) / desviación estándar
//  - robusto: (x - mediana) / (1.4826 × MAD). El 1.4826 hace que MAD equivalga a
//    la desviación estándar cuando los datos son normales.
// Piso de ruido: en conteos (visitas, menciones) la variación natural es ~√promedio
// (distribución de Poisson), así que la escala nunca baja de ese valor. Sin esto, una
// serie casi constante daría z enormes con cambios mínimos.
export function rollingZ(xs, { window = 28, method = 'robusto' } = {}) {
  return xs.map((x, i) => {
    if (i < window || !isNum(x)) return null
    const past = xs.slice(i - window, i)
    if (clean(past).length < window / 2) return null
    const center = method === 'robusto' ? median(past) : mean(past)
    const spread = method === 'robusto' ? 1.4826 * mad(past) : stdDev(past)
    const scale = Math.max(spread ?? 0, Math.sqrt(Math.max(center, 1)))
    return { z: (x - center) / scale, baseline: center, scale }
  })
}

// Detecta picos: periodos con z >= umbral Y al menos minRatio veces su línea base.
// El z dice si el salto es raro (significancia estadística); minRatio exige que además
// sea grande (significancia práctica): en series enormes un +20% ya da z alto.
// Los periodos consecutivos se agrupan en un solo evento y se reporta su punto más
// alto. La línea base es la del primer periodo, para que el pico no la infle.
export function detectSpikes(xs, { threshold = 3, minValue = 0, minRatio = 1, ...zOpts } = {}) {
  const zs = rollingZ(xs, zOpts)
  const groups = []
  let current = null
  xs.forEach((x, i) => {
    const hit = zs[i] && zs[i].z >= threshold && x >= minValue && x >= minRatio * zs[i].baseline
    if (hit) {
      if (!current) current = { start: i, end: i, peak: i }
      current.end = i
      if (x > xs[current.peak]) current.peak = i
    } else if (current) {
      groups.push(current)
      current = null
    }
  })
  if (current) groups.push(current)

  return groups.map(({ start, end, peak }) => {
    const { baseline, scale } = zs[start]
    return {
      start,
      end,
      peak,
      value: xs[peak],
      baseline,
      ratio: baseline > 0 ? xs[peak] / baseline : null,
      z: (xs[peak] - baseline) / scale,
    }
  })
}

// Periodos que tarda la serie, después del pico, en bajar a la mitad del camino
// entre el pico y su línea base. Mide qué tan rápido "se enfría" una tendencia.
export function halfLife(xs, peakIndex, baseline) {
  const peak = xs[peakIndex]
  if (!isNum(peak) || !isNum(baseline)) return null
  const target = baseline + (peak - baseline) / 2
  for (let j = peakIndex + 1; j < xs.length; j++) {
    if (isNum(xs[j]) && xs[j] <= target) return j - peakIndex
  }
  return null
}

// Cambio porcentual: suma de los últimos n periodos vs los n anteriores.
export function recentChange(xs, n) {
  if (xs.length < n * 2) return null
  const recent = sum(xs.slice(-n))
  const prev = sum(xs.slice(-2 * n, -n))
  return prev > 0 ? recent / prev - 1 : null
}

// Correlación de Pearson usando solo los puntos donde ambas series tienen dato.
export function pearson(a, b) {
  const pairs = []
  for (let i = 0; i < Math.min(a.length, b.length); i++) {
    if (isNum(a[i]) && isNum(b[i])) pairs.push([a[i], b[i]])
  }
  if (pairs.length < 3) return null
  const ma = mean(pairs.map((p) => p[0]))
  const mb = mean(pairs.map((p) => p[1]))
  let num = 0, da = 0, db = 0
  for (const [x, y] of pairs) {
    num += (x - ma) * (y - mb)
    da += (x - ma) ** 2
    db += (y - mb) ** 2
  }
  return da && db ? num / Math.sqrt(da * db) : null
}

// Correlación cruzada: r(lag) = corr(a[t], b[t + lag]).
// Si el máximo está en lag = +2, lo que pasa en `a` hoy se parece a lo que pasa en
// `b` dos periodos después: `a` se adelanta a `b`.
export function crossCorrelation(a, b, maxLag) {
  const out = []
  for (let lag = -maxLag; lag <= maxLag; lag++) {
    const shifted = a.map((_, t) => (t + lag >= 0 && t + lag < b.length ? b[t + lag] : null))
    out.push({ lag, r: pearson(a, shifted) })
  }
  return out
}

// Resumen descriptivo de una serie.
export function describe(xs) {
  const v = clean(xs)
  if (!v.length) return null
  const m = mean(v)
  const sd = stdDev(v)
  let maxIndex = -1
  xs.forEach((x, i) => {
    if (isNum(x) && (maxIndex < 0 || x > xs[maxIndex])) maxIndex = i
  })
  return {
    n: v.length,
    total: sum(v),
    mean: m,
    median: median(v),
    stdDev: sd,
    cv: sd != null && m > 0 ? sd / m : null,
    max: xs[maxIndex],
    maxIndex,
  }
}
