import { toDate } from './dates.js'

const intFmt = new Intl.NumberFormat('es-MX', { maximumFractionDigits: 0 })
const decFmt = new Intl.NumberFormat('es-MX', { maximumFractionDigits: 2 })
const compactFmt = new Intl.NumberFormat('es-MX', { notation: 'compact', maximumFractionDigits: 1 })
// Sin signo: la dirección se muestra con flechas (↑ ↓) junto al número.
const pctFmt = new Intl.NumberFormat('es-MX', { style: 'percent', maximumFractionDigits: 0 })

const dash = '—'
const ok = (x) => x != null && Number.isFinite(x)

export const fmtInt = (x) => (ok(x) ? intFmt.format(x) : dash)
export const fmtDec = (x) => (ok(x) ? decFmt.format(x) : dash)
export const fmtCompact = (x) => (ok(x) ? compactFmt.format(x) : dash)
export const fmtPct = (x) => (ok(x) ? pctFmt.format(x) : dash)
export const fmtRatio = (x) => (ok(x) ? `×${decFmt.format(x < 10 ? Math.round(x * 10) / 10 : Math.round(x))}` : dash)

export function fmtDate(s, granularity = 'dia') {
  if (!s) return dash
  const d = toDate(s)
  if (granularity === 'hora') {
    return d.toLocaleString('es-MX', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit', timeZone: 'UTC' })
  }
  const opts =
    granularity === 'mes'
      ? { month: 'short', year: 'numeric', timeZone: 'UTC' }
      : { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' }
  return d.toLocaleDateString('es-MX', opts)
}

// En rangos largos el eje muestra mes y año; en cortos, día y mes.
export function fmtAxisDate(s, granularity = 'dia', spanDays = 0) {
  const d = toDate(s)
  if (granularity === 'hora') return d.toLocaleString('es-MX', { day: 'numeric', month: 'short', hour: '2-digit', timeZone: 'UTC' })
  const opts =
    granularity === 'dia' && spanDays <= 200
      ? { day: 'numeric', month: 'short', timeZone: 'UTC' }
      : { month: 'short', year: '2-digit', timeZone: 'UTC' }
  return d.toLocaleDateString('es-MX', opts)
}

// Google entrega los temas en minúsculas ("monterrey - pachuca"): mayúscula inicial en cada
// palabra, salvo artículos y preposiciones que no van al inicio ("Club León contra Club América").
const SMALL_WORDS = new Set(['a', 'al', 'con', 'contra', 'de', 'del', 'e', 'el', 'en', 'la', 'las', 'lo', 'los', 'o', 'para', 'por', 'sin', 'u', 'vs', 'y'])
// Las preguntas ("a qué hora es el…") van con mayúscula solo al inicio: con todas se leen raro.
const QUESTION = /^(?:a |en |de |para )?(?:qu[eé]|c[oó]mo|cu[aá]ndo|d[oó]nde|cu[aá]nt[oa]s?|por qu[eé]|qui[eé]n(?:es)?|cu[aá]l(?:es)?)\b/i
export function titleCase(text = '') {
  if (QUESTION.test(text)) return text.charAt(0).toUpperCase() + text.slice(1).toLowerCase()
  let first = true
  return text.replace(/\p{L}[\p{L}\p{N}'’.]*/gu, (word) => {
    const lower = word.toLowerCase()
    const keep = !first && SMALL_WORDS.has(lower)
    first = false
    return keep ? lower : lower.charAt(0).toUpperCase() + lower.slice(1)
  })
}

// Búsquedas aproximadas de Google en palabras: 200 → "200+", 5000 → "5 mil+", 2e6 → "2 millones+".
export function searchesLabel(traffic) {
  if (!ok(traffic) || traffic <= 0) return 'Pocas búsquedas'
  if (traffic >= 1e6) return `${intFmt.format(traffic / 1e6)} ${traffic >= 2e6 ? 'millones' : 'millón'}+`
  if (traffic >= 1000) return `${intFmt.format(traffic / 1000)} mil+`
  return `${intFmt.format(traffic)}+`
}

export const PERIOD_NAMES = {
  hora: { one: 'hora', many: 'horas' },
  dia: { one: 'día', many: 'días' },
  semana: { one: 'semana', many: 'semanas' },
  mes: { one: 'mes', many: 'meses' },
}
