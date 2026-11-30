// Controlador de "Mis consultas" (services/savedQueryService.js). Exige sesión y el permiso
// consultas.guardar; cada usuario solo ve y cambia las suyas.
//
//   GET  /api/saved                             → { items }
//   POST /api/saved          { name, kind, params }   → { item }   (kind: 'tema' | 'busqueda' | 'estado')
//   POST /api/saved/rename   { id, name }
//   POST /api/saved/delete   { id }
//   POST /api/saved/open     { id }              → { item }   (anota cuándo se abrió)

import * as savedQueryService from '../services/savedQueryService.js'
import { badRequest } from '../utils/errors.js'
import { readJson, sendJson } from '../utils/http.js'

async function body(req) {
  try {
    return await readJson(req)
  } catch {
    throw badRequest('Solicitud no válida')
  }
}

const id = (b) => (typeof b.id === 'string' ? b.id.slice(0, 40) : '')

export async function list(req, res) {
  sendJson(res, 200, { items: await savedQueryService.list(req.user.id) })
}

export async function save(req, res) {
  const b = await body(req)
  const params = b.params && typeof b.params === 'object' && !Array.isArray(b.params) ? b.params : {}
  const item = await savedQueryService.save(req.user.id, { name: b.name, kind: b.kind, params })
  sendJson(res, 201, { item, message: 'Consulta guardada' })
}

export async function rename(req, res) {
  const b = await body(req)
  await savedQueryService.rename(req.user.id, id(b), b.name)
  sendJson(res, 200, { message: 'Nombre cambiado' })
}

export async function remove(req, res) {
  const b = await body(req)
  await savedQueryService.remove(req.user.id, id(b))
  sendJson(res, 200, { message: 'Consulta borrada' })
}

export async function open(req, res) {
  const b = await body(req)
  sendJson(res, 200, { item: await savedQueryService.open(req.user.id, id(b)) })
}
