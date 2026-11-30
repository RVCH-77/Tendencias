// Controlador de categorías (services/categoryService.js y trendHistoryService.categoriesHistory).
//
//   GET  /api/history/categories?period=dia|semana|mes → tendencias agrupadas por categoría (categorias.ver)
//   GET  /api/categories/overrides                     → { overrides: { topicKey: categoría } } (datos.consultar)
//   POST /api/categories/set  { key, category }        → corrige la categoría de un tema; category null =
//                                                        vuelve a la regla automática (categorias.administrar)

import * as categoryService from '../services/categoryService.js'
import * as trendHistoryService from '../services/trendHistoryService.js'
import { badRequest } from '../utils/errors.js'
import { readJson, sendJson } from '../utils/http.js'

export async function history(req, res) {
  const period = new URL(req.url, 'http://x').searchParams.get('period')
  sendJson(res, 200, await trendHistoryService.categoriesHistory(period))
}

export async function overrides(req, res) {
  sendJson(res, 200, { overrides: await categoryService.overridesObject() })
}

export async function set(req, res) {
  let b
  try {
    b = await readJson(req)
  } catch {
    throw badRequest('Solicitud no válida')
  }
  const category = b.category == null || b.category === '' ? null : String(b.category)
  sendJson(res, 200, await categoryService.setCategory(req.user, typeof b.key === 'string' ? b.key.slice(0, 300) : '', category))
}
