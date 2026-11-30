// Controlador del límite de consultas (services/usageService.js). Exige sesión y datos.consultar.
//
//   GET  /api/usage                     → { limit, used, resetsAt }   (limit null = sin límite)
//   POST /api/usage { kind, subject }   → igual, ya contando esta consulta; 429 si llegó al límite
//        kind: 'tema' | 'busqueda' | 'comparacion'

import * as usageService from '../services/usageService.js'
import { badRequest } from '../utils/errors.js'
import { readJson, sendJson } from '../utils/http.js'

export async function status(req, res) {
  sendJson(res, 200, await usageService.status(req.user))
}

export async function register(req, res) {
  let b
  try {
    b = await readJson(req)
  } catch {
    throw badRequest('Solicitud no válida')
  }
  const kind = typeof b.kind === 'string' ? b.kind : ''
  const subject = typeof b.subject === 'string' ? b.subject.slice(0, 300) : ''
  sendJson(res, 200, await usageService.register(req.user, kind, subject))
}

// Middleware para las rutas de datos: tope diario de peticiones de búsqueda (respaldo del límite).
export function guard(req, res, next) {
  if (usageService.isSearchRoute(req.url)) usageService.checkRequestBudget(req.user)
  return next()
}
