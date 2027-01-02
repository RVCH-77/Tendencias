// Controlador para Apify (TikTok, Instagram, Facebook y X).
//   GET  /api/apify/status → estado de configuración (sin exponer el token)
//   POST /api/apify/search → búsqueda bajo demanda con caché de 24 h

import * as apifyService from '../services/apifyService.js'
import { badRequest } from '../utils/errors.js'
import { readJson, sendJson } from '../utils/http.js'

export async function status(req, res) {
  sendJson(res, 200, apifyService.getStatus())
}

export async function search(req, res) {
  let body
  try {
    body = await readJson(req)
  } catch {
    throw badRequest('Cuerpo JSON inválido')
  }
  if (!body || typeof body !== 'object' || Array.isArray(body)) {
    throw badRequest('Se esperaba un objeto JSON')
  }
  const result = await apifyService.searchPlatform({
    platform: body.platform,
    keyword: body.keyword,
    limit: body.limit,
  })
  sendJson(res, 200, result)
}

export async function places(req, res) {
  let body
  try {
    body = await readJson(req)
  } catch {
    throw badRequest('Cuerpo JSON inválido')
  }
  if (!body || typeof body !== 'object' || Array.isArray(body)) {
    throw badRequest('Se esperaba un objeto JSON')
  }
  const result = await apifyService.searchPlaces({
    keyword: body.keyword,
    location: body.location,
    limit: body.limit,
  })
  sendJson(res, 200, result)
}
