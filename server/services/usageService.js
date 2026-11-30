// Límite de consultas por día. Una "consulta" es un análisis que la persona pide: analizar un
// tema ('tema'), ver qué busca la gente sobre algo ('busqueda') o comparar términos ('comparacion', la
// registra el servidor en controllers/compareController.js). La página la registra antes de
// pedir los datos (register); el mismo tema el mismo día cuenta una sola vez. Pulso y Por estado
// son tableros generales y no cuentan.
//
// Los administradores (rol de sistema) y las cuentas sin límite (daily_limit NULL) no tienen
// tope, pero sus consultas también se registran.
//
// Respaldo en el servidor (checkRequestBudget): las rutas de búsqueda (/api/suggest,
// /api/gnews/search, búsquedas de Reddit) tienen un tope diario de peticiones por usuario en
// proporción a su límite. Así, llamar a la API directo sin registrar consultas no da acceso ilimitado.

import * as Usage from '../models/usageModel.js'
import { AppError, badRequest } from '../utils/errors.js'
import { mxDay, mxNextMidnight } from '../utils/mxTime.js'

export const KINDS = ['tema', 'busqueda', 'comparacion']
const REQUESTS_PER_QUERY = 45 // un análisis completo hace ~35 peticiones de búsqueda
const BASE_REQUESTS = 500 // lo que piden Pulso y otras tarjetas sin que la persona busque nada

const limitOf = (account) => (account.exempt ? null : account.dailyLimit)

// Forma con la que se compara un tema: sin acentos, mayúsculas ni signos.
export function normalizeSubject(raw) {
  return String(raw ?? '')
    .normalize('NFD')
    .replace(/\p{Diacritic}/gu, '')
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, ' ')
    .trim()
    .slice(0, 200)
}

const limitReached = (limit, now) => new AppError(429, `Llegaste a tus ${limit} consultas de hoy. Se reinician a las 00:00.`, { resetsAt: mxNextMidnight(now) })

// { limit, used, resetsAt } del día. limit null = sin límite.
export async function status(account, now = Date.now()) {
  return { limit: limitOf(account), used: await Usage.countDay(account.id, mxDay(now)), resetsAt: mxNextMidnight(now) }
}

// Registra una consulta (si ese tema ya se consultó hoy, no cuenta otra vez). Lanza 429 si ya
// llegó a su límite. Devuelve el estado actualizado.
export async function register(account, kind, rawSubject, now = Date.now()) {
  if (!KINDS.includes(kind)) throw badRequest('Tipo de consulta no válido')
  const subject = normalizeSubject(rawSubject)
  if (!subject) throw badRequest('Escribe un tema')
  const day = mxDay(now)
  if (!(await Usage.exists(account.id, day, kind, subject))) {
    const limit = limitOf(account)
    if (limit != null && (await Usage.countDay(account.id, day)) >= limit) throw limitReached(limit, now)
    await Usage.add({ userId: account.id, day, kind, subject, at: now })
  }
  return status(account, now)
}

// Lanza 429 si registrar esa consulta rebasaría el límite, sin registrarla. Para lo que se cuenta
// solo si sale bien (comparar términos: si Google falla, no cuenta).
export async function ensureAllowed(account, kind, rawSubject, now = Date.now()) {
  const limit = limitOf(account)
  if (limit == null) return
  const day = mxDay(now)
  if (await Usage.exists(account.id, day, kind, normalizeSubject(rawSubject))) return
  if ((await Usage.countDay(account.id, day)) >= limit) throw limitReached(limit, now)
}

// Consultas de hoy de cada usuario: Map(userId → n). Para el panel.
export const countsToday = (now = Date.now()) => Usage.countsForDay(mxDay(now))

// ---------------------------------------------------------------- respaldo por peticiones
// En memoria (se reinicia con el servidor; es un freno, no la cuenta oficial).
const requests = new Map() // `${userId}|${día}` → peticiones de búsqueda

const SEARCH_ROUTES = [/^\/api\/suggest(\?|$)/, /^\/api\/gnews\/search(\?|$)/, /^\/api\/reddit\/.*search\.rss(\?|$)/]
export const isSearchRoute = (url) => SEARCH_ROUTES.some((re) => re.test(url))

export function checkRequestBudget(account, now = Date.now()) {
  const limit = limitOf(account)
  if (limit == null) return
  const day = mxDay(now)
  if (requests.size > 5_000) for (const key of requests.keys()) if (!key.endsWith(day)) requests.delete(key)
  const key = `${account.id}|${day}`
  const n = (requests.get(key) ?? 0) + 1
  requests.set(key, n)
  if (n > limit * REQUESTS_PER_QUERY + BASE_REQUESTS) throw limitReached(limit, now)
}
