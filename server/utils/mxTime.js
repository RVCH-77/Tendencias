// Fechas en hora del centro de México, para licencias ("vence el 31 oct") y el límite diario
// (se reinicia a medianoche). Desde 2022 México no cambia de horario: es UTC−6 fijo. Así no
// depende de la zona horaria del servidor (en AWS suele ser UTC).

const OFFSET_MS = 6 * 3_600_000
const DATE_RE = /^(\d{4})-(\d{2})-(\d{2})$/

// '2026-10-24' del instante `ms`.
export const mxDay = (ms = Date.now()) => new Date(ms - OFFSET_MS).toISOString().slice(0, 10)

// Último milisegundo de ese día en México ('2026-10-31' → 31 oct 23:59:59.999 hora de México).
// null si no es una fecha válida.
export function mxEndOfDay(date) {
  const m = DATE_RE.exec(String(date ?? ''))
  if (!m) return null
  const ms = Date.UTC(+m[1], +m[2] - 1, +m[3], 23, 59, 59, 999)
  return mxDay(ms) === date ? ms + OFFSET_MS : null // rechaza 2026-02-31
}

// Siguiente medianoche en México (cuándo se reinicia el contador diario).
export const mxNextMidnight = (ms = Date.now()) => mxEndOfDay(mxDay(ms)) + 1

// "31 oct 2026"
export const mxDateLabel = (ms) => new Date(ms - OFFSET_MS).toLocaleDateString('es-MX', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' })
