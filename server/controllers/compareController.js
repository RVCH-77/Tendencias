// Controlador de "Comparar términos" (services/compareService.js). Exige sesión, datos.consultar
// y comparar.ver.
//
//   GET /api/compare?t=bad bunny&t=peso pluma&period=90d&geo=MX
//       t: de 1 a 5 términos (se repite) · period: 7d | 30d | 90d | 12m | 5a · geo: país o región
//       cat: categoría de Google Trends (opcional; 0 = todas, ver GT_CATEGORIES en src/lib/categories.js)
//       → { terms, period, step, geo, timeline, averages, states, statesMode, hasData, updatedAt }
//
// Cada comparación cuenta para el límite diario (los mismos términos el mismo día, una sola vez;
// cambiar el periodo o el lugar no cuenta otra). Las peticiones simultáneas del mismo usuario (por
// ejemplo, mapa mundial + regiones de un país) se encolan en orden en vez de rechazarse con 429.

import * as compareService from '../services/compareService.js'
import * as usageService from '../services/usageService.js'
import { AppError } from '../utils/errors.js'
import { sendJson } from '../utils/http.js'

const MAX_USER_QUEUE = 8
const userQueues = new Map() // userId → { tail: Promise, depth: number }

function enqueueForUser(userId, task) {
  const state = userQueues.get(userId) ?? { tail: Promise.resolve(), depth: 0 }
  if (state.depth >= MAX_USER_QUEUE) {
    throw new AppError(429, 'Hay demasiadas comparaciones en espera. Intenta en unos segundos.')
  }
  state.depth += 1
  userQueues.set(userId, state)
  const run = state.tail.then(task, task)
  state.tail = run.then(
    () => {},
    () => {},
  )
  return run.finally(() => {
    state.depth -= 1
    if (state.depth <= 0) userQueues.delete(userId)
  })
}

export async function compare(req, res) {
  const p = new URL(req.url, 'http://x').searchParams
  const terms = compareService.cleanTerms(p.getAll('t'))
  compareService.cleanPeriod(p.get('period'))
  compareService.cleanGeo(p.get('geo'))
  compareService.cleanCategory(p.get('cat'))
  const subject = terms.map((t) => t.toLowerCase()).sort().join(' vs ')

  const isBg = p.get('bg') === '1' && terms.length === 1
  const forceDfs = p.get('dfs') === '1'

  await enqueueForUser(req.user.id, async () => {
    // Si el navegador canceló la petición mientras esperaba su turno, no se consulta ni cuenta.
    if (req.destroyed || res.writableEnded) return
    if (!isBg || forceDfs) await usageService.ensureAllowed(req.user, 'comparacion', subject)
    const result = await compareService.compare({
      terms,
      period: p.get('period'),
      geo: p.get('geo'),
      cat: p.get('cat'),
      allowPaidFallback: !isBg || forceDfs,
      forceDfs,
    })
    if (!isBg || forceDfs) await usageService.register(req.user, 'comparacion', subject)
    if (!res.writableEnded) sendJson(res, 200, result)
  })
}
