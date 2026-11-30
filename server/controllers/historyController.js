// Controlador del historial por estado (services/trendHistoryService.js). Exige sesión,
// datos.consultar y estados.ver (es la pantalla "Por estado" con un periodo).
//
//   GET /api/history/states?period=dia|semana|mes       → { byState, coverage, since, updated }
//   GET /api/history/topic?key=…&period=dia|semana|mes  → { key, title, step, timeline, states }

import * as trendHistoryService from '../services/trendHistoryService.js'
import { sendJson } from '../utils/http.js'

const params = (req) => new URL(req.url, 'http://x').searchParams

export async function states(req, res) {
  sendJson(res, 200, await trendHistoryService.statesHistory(params(req).get('period')))
}

// GET /api/history/movers?period=dia|semana|mes → { buckets, prevKnown, topics } (Pulso; pulso.ver)
export async function movers(req, res) {
  sendJson(res, 200, await trendHistoryService.movers(params(req).get('period')))
}

export async function topic(req, res) {
  const p = params(req)
  sendJson(res, 200, await trendHistoryService.topicHistory(p.get('key')?.slice(0, 300), p.get('period')))
}
