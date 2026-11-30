// Consultas guardadas ("Mis consultas"): accesos directos a un análisis. Se guardan los
// parámetros, no el resultado: al abrirla la pantalla vuelve a consultar con datos frescos (y,
// si es un tema o una búsqueda, cuenta para el límite diario como cualquier consulta).
//
//   tema      { topic, period }        Analizar tema       period: 'dia' | 'semana' | 'mes'
//   busqueda  { query }                Qué busca la gente
//   estado    { state, compare?, period? }  Por estado     códigos de entidad: 'MX-JAL'…; period del historial
//   comparacion { terms, period, geo?, cat? }  Comparar términos  terms: 1 a 5; period: 7d…5a; geo: un estado (sin él, México)
//
// Son privadas: cada usuario ve, cambia y borra solo las suyas. La misma consulta no se guarda
// dos veces (el tema se compara sin acentos ni mayúsculas).

import { createHash } from 'node:crypto'
import { config } from '../config/index.js'
import * as Saved from '../models/savedQueryModel.js'
import { badRequest, conflict, notFound } from '../utils/errors.js'
import { cleanCategory, cleanGeo, cleanPeriod, cleanTerms } from './compareService.js'
import { normalizeSubject } from './usageService.js'

const PERIODS = ['dia', 'semana', 'mes']
const STATE_RE = /^MX-[A-Z]{3}$/
const TEXT_MAX = 100
const text = (raw) => (typeof raw === 'string' ? raw.trim().replace(/\s+/g, ' ').slice(0, TEXT_MAX) : '')

// Parámetros limpios de cada tipo (en orden fijo, para que la llave no dependa del orden en que
// llegaron) y la versión con que se comparan para no repetir.
function cleanParams(kind, raw = {}) {
  if (kind === 'tema') {
    const topic = text(raw.topic)
    if (!topic) throw badRequest('Falta el tema')
    if (!PERIODS.includes(raw.period)) throw badRequest('Periodo no válido')
    return { params: { topic, period: raw.period }, compare: { topic: normalizeSubject(topic), period: raw.period } }
  }
  if (kind === 'busqueda') {
    const q = text(raw.query)
    if (!q) throw badRequest('Falta la búsqueda')
    return { params: { query: q }, compare: { query: normalizeSubject(q) } }
  }
  if (kind === 'estado') {
    if (!STATE_RE.test(raw.state ?? '')) throw badRequest('Estado no válido')
    const compare = raw.compare && raw.compare !== raw.state ? raw.compare : null
    if (compare && !STATE_RE.test(compare)) throw badRequest('Estado para comparar no válido')
    // period: 'ahora' (en vivo, por omisión: no se guarda) o un periodo del historial.
    const period = raw.period ?? 'ahora'
    if (period !== 'ahora' && !PERIODS.includes(period)) throw badRequest('Periodo no válido')
    const params = { state: raw.state, ...(compare && { compare }), ...(period !== 'ahora' && { period }) }
    return { params, compare: params }
  }
  if (kind === 'comparacion') {
    const terms = cleanTerms(Array.isArray(raw.terms) ? raw.terms.map(text) : [])
    const period = cleanPeriod(raw.period).value
    const geo = cleanGeo(raw.geo)
    const cat = cleanCategory(raw.cat)
    const params = { terms, period, ...(geo !== 'MX' && { geo }), ...(cat && { cat }) }
    // Los mismos términos en otro orden son la misma comparación.
    return { params, compare: { ...params, terms: terms.map(normalizeSubject).sort() } }
  }
  throw badRequest('Tipo de consulta no válido')
}

const keyOf = (kind, compare) => createHash('sha256').update(`${kind}:${JSON.stringify(compare)}`).digest('hex')

const cleanName = (raw) => {
  const name = text(raw)
  if (!name) throw badRequest('Escribe un nombre')
  return name
}

export const list = (userId) => Saved.listByUser(userId)

export async function save(userId, { name, kind, params }) {
  const clean = cleanParams(kind, params)
  const n = cleanName(name)
  const paramsKey = keyOf(kind, clean.compare)
  const existing = await Saved.findByKey(userId, paramsKey)
  if (existing) throw conflict(`Ya la tienes guardada como «${existing.name}».`)
  const max = config.accounts.maxSavedQueries
  if ((await Saved.countByUser(userId)) >= max) throw badRequest(`Llegaste al máximo de ${max} consultas guardadas. Borra alguna para guardar otra.`)
  const id = await Saved.create({ userId, name: n, kind, params: clean.params, paramsKey })
  return Saved.findById(userId, id)
}

// La consulta, si existe y es de ese usuario. El id se revisa antes: SQL Server falla (500) al
// convertir un texto que no es GUID.
const GUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i
async function mine(userId, id) {
  const saved = typeof id === 'string' && GUID_RE.test(id) ? await Saved.findById(userId, id) : null
  if (!saved) throw notFound('Esa consulta guardada ya no existe.')
  return saved
}

export async function rename(userId, id, name) {
  await mine(userId, id)
  await Saved.rename(userId, id, cleanName(name))
}

export async function remove(userId, id) {
  await mine(userId, id)
  await Saved.remove(userId, id)
}

// Al abrirla desde "Mis consultas": se anota cuándo (para ordenar por "abierta hace…").
export async function open(userId, id) {
  const saved = await mine(userId, id)
  const at = Date.now()
  await Saved.touch(userId, id, at)
  return { ...saved, openedAt: at }
}
