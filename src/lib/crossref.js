// Coincidencias entre fuentes: palabras que aparecen al mismo tiempo en varias redes.
// Si algo sale en Google, Reddit y Bluesky a la vez, es más probable que sea una
// tendencia real y no ruido de una sola plataforma.
import { normalize } from './suggest.js'

const STOPWORDS = new Set(
  (
    'para como pero porque cuando donde desde hasta entre sobre contra tras este esta estos estas ese esa eso ' +
    'todo todos toda todas otro otra otros otras nuevo nueva nuevos nuevas mismo misma cada muy más menos ' +
    'tiene tienen hace hacer puede pueden será sido está están hoy ayer años año día días vez veces ' +
    'the and for with from that this these those what when where which while about after before into over ' +
    'your their there they them then than have has had will would could should been being just like more most ' +
    'says said new news live video watch free first last people time year years today week game games via ' +
    'https http www com ' +
    // verbos y palabras comunes que aparecen en cualquier titular
    'show shows showing without make makes made making reveal reveals revealed mixed case cases call calls called ' +
    'using used uses gets getting back still even much many some such only also well very good best better great ' +
    'big small long high next part full open real right left want wants need needs know think look looks looking ' +
    'going come comes take takes give gives find found tell tells report reports update official month life home ' +
    'work working help keep start starts ends around against between under never ever every here today tonight ' +
    'times thing things something anything nothing everyone someone person might must cannot doesn didn isn aren ' +
    'could would should will onto upon whose because during since until above below across along among behind ' +
    'through within videos photo photos post posts thread question questions anyone advice discussion weekly daily ' +
    'megathread says said announces announced after before while these again against being does doing done ' +
    'alguien algo nada nadie gente cosa cosas tiempo forma manera parte ahora antes después luego siempre nunca ' +
    'también tampoco aquí bien mejor peor gran grande hacer dice dijo sigue pregunta ayuda sabe saben quiere ' +
    'tengo tiene tienen estoy estaba había hacen hizo ' +
    // palabras cortas (cuentan para los pares: "de méxico" no es un tema)
    'de la el en y a o los las del al por con un una su sus se que es lo le of to in on at by is it an as vs ' +
    // todas las fuentes son de México: decir "México" no distingue nada
    'méxico mexico mexicano mexicana mexicanos mexicanas nacional ' +
    'enero febrero marzo abril mayo junio julio agosto septiembre octubre noviembre diciembre ' +
    'lunes martes miércoles jueves viernes sábado domingo ' +
    'noche noches semana semanas hora horas minutos mañana tarde ' +
    'quién quien cuál cual cuáles película películas serie series maría josé juan'
  )
    .split(' ')
    .map(normalize), // sin acentos, igual que los títulos
)

const significant = (w) => w.length >= 4 && !STOPWORDS.has(w) && !/^\d+$/.test(w)
// Palabras de un texto sin las de relleno: "boletos del mundial" → ['boletos', 'mundial']
const contentWords = (text) => normalize(text).split(/[^\p{L}\p{N}]+/u).filter((w) => w && !STOPWORDS.has(w))

// Palabras significativas y pares de palabras seguidas ("resident evil", "boletos mundial").
function terms(text) {
  const ws = contentWords(text)
  const out = new Set()
  ws.forEach((w, i) => {
    if (significant(w)) out.add(w)
    const next = ws[i + 1]
    if (next && (significant(w) || significant(next)) && w.length + next.length >= 4) out.add(`${w} ${next}`)
  })
  return out
}

// Un nombre propio (artista, podcast, producto) cuenta solo completo: "Peso Pluma" no debe
// coincidir con "el peso mexicano". Solo nombres de 1 o 2 palabras.
function exactTerm(name) {
  const ws = contentWords(name)
  if (ws.length === 1 && significant(ws[0])) return ws[0]
  if (ws.length === 2) return ws.join(' ')
  return null
}

/**
 * bySource: { google: ['título', …], apple: [{ exact: 'Peso Pluma' }, …], … }
 * Cada elemento es un texto libre, o { exact } para nombres que solo cuentan completos.
 */
export function findOverlaps(bySource, { minSources = 2, limit = 14 } = {}) {
  const seen = new Map() // término → { word, sources:Set, count }
  for (const [source, titles] of Object.entries(bySource)) {
    for (const title of titles) {
      const found = typeof title === 'string' ? terms(title) : [exactTerm(title.exact)].filter(Boolean)
      for (const t of found) {
        const entry = seen.get(t) ?? { word: t, sources: new Set(), count: 0 }
        entry.sources.add(source)
        entry.count++
        seen.set(t, entry)
      }
    }
  }
  const found = [...seen.values()].filter((e) => e.sources.size >= minSources)
  // Si "resident evil" coincide, no repetir "resident" y "evil" por separado.
  const pairs = found.filter((e) => e.word.includes(' '))
  const covered = (e) => !e.word.includes(' ') && pairs.some((p) => p.word.split(' ').includes(e.word) && p.sources.size >= e.sources.size)
  return found
    .filter((e) => !covered(e))
    .sort((a, b) => b.sources.size - a.sources.size || b.count - a.count)
    .slice(0, limit)
    .map((e) => ({ ...e, sources: [...e.sources] }))
}

const words = (text) => normalize(text).split(/[^\p{L}\p{N}]+/u).filter(Boolean)

// ¿Un título menciona el tema? Todas las palabras del tema deben aparecer, o el tema
// pegado ("gta 6" → "gta6") debe estar dentro del título.
export function mentions(topic, title) {
  const need = words(topic)
  const have = new Set(words(title))
  if (need.length && need.every((w) => have.has(w))) return true
  const glued = need.join('')
  return glued.length >= 4 && words(title).join('').includes(glued)
}
