// Controlador de inteligencia geográfica y volumen real con DataForSEO:
//
//   GET  /api/dataforseo/status               → estado de configuración, modo sandbox y saldo disponible ($0.00)
//   GET  /api/dataforseo/locations?state=MX-… → catálogo de municipios/ciudades por estado ($0.00)
//   POST /api/dataforseo/volume               → volumen mensual real en lote para hasta 100 temas en país/estado/municipio
//   POST /api/dataforseo/discover             → descubre qué es lo que más busca la gente en ese municipio/estado

import { STATE_BY_CODE } from '../../src/utils/geo/states.js'
import * as dataforseoService from '../services/dataforseoService.js'
import * as usageService from '../services/usageService.js'
import { badRequest } from '../utils/errors.js'
import { readJson, sendJson } from '../utils/http.js'

export async function status(req, res) {
  sendJson(res, 200, await dataforseoService.accountStatus())
}

export async function locations(req, res) {
  const p = new URL(req.url, 'http://x').searchParams
  const state = p.get('state') || ''
  if (state && !STATE_BY_CODE[state]) throw badRequest('Estado no válido')

  const data = await dataforseoService.getMxLocations()
  if (state) {
    return sendJson(res, 200, {
      live: data.live,
      configured: data.configured ?? dataforseoService.isConfigured(),
      verifyRequired: Boolean(data.verifyRequired),
      warning: data.warning ?? null,
      stateCode: state,
      items: data.byState[state] ?? [],
    })
  }
  return sendJson(res, 200, {
    live: data.live,
    configured: data.configured ?? dataforseoService.isConfigured(),
    verifyRequired: Boolean(data.verifyRequired),
    warning: data.warning ?? null,
    totalMunicipalities: data.totalMunicipalities,
    byState: data.byState,
  })
}

export async function volume(req, res) {
  let body
  try {
    body = await readJson(req, 16_384)
  } catch {
    throw badRequest('Solicitud no válida')
  }
  const keywords = Array.isArray(body.keywords) ? body.keywords.map((k) => String(k ?? '').trim()).filter(Boolean).slice(0, 100) : []
  if (!keywords.length) throw badRequest('Envía al menos un tema')

  const locTag = body.municipalityId || body.stateCode || 'MX'
  const subject = `vol:${locTag}:${keywords.slice(0, 3).join(',')}`
  await usageService.ensureAllowed(req.user, 'busqueda', subject)

  const result = await dataforseoService.measureKeywordsVolume({
    keywords,
    stateCode: body.stateCode || null,
    municipalityId: body.municipalityId || null,
    locationCode: body.locationCode || null,
    locationName: body.locationName || null,
  })

  await usageService.register(req.user, 'busqueda', subject)
  sendJson(res, 200, result)
}

export async function demography(req, res) {
  let body
  try {
    body = await readJson(req, 4096)
  } catch {
    throw badRequest('Solicitud no válida')
  }
  const keyword = String(body.keyword ?? '').trim()
  if (!keyword) throw badRequest('Escribe un tema')

  const subject = `demo:${body.stateCode || 'MX'}:${keyword}`
  await usageService.ensureAllowed(req.user, 'tema', subject)
  const result = await dataforseoService.getDemography({ keyword, stateCode: body.stateCode || null })
  await usageService.register(req.user, 'tema', subject)
  sendJson(res, 200, result)
}

export async function serp(req, res) {
  let body
  try {
    body = await readJson(req, 4096)
  } catch {
    throw badRequest('Solicitud no válida')
  }
  const keyword = String(body.keyword ?? '').trim()
  if (!keyword) throw badRequest('Escribe un tema')

  const locTag = body.municipalityId || body.stateCode || 'MX'
  const subject = `serp:${locTag}:${keyword}`
  await usageService.ensureAllowed(req.user, 'busqueda', subject)
  const result = await dataforseoService.getLocalSerp({
    keyword,
    stateCode: body.stateCode || null,
    municipalityId: body.municipalityId || null,
    locationCode: body.locationCode || null,
    locationName: body.locationName || null,
  })
  await usageService.register(req.user, 'busqueda', subject)
  sendJson(res, 200, result)
}

export async function autocomplete(req, res) {
  let body
  try {
    body = await readJson(req, 4096)
  } catch {
    throw badRequest('Solicitud no válida')
  }
  const keyword = String(body.keyword ?? '').trim()
  if (!keyword) throw badRequest('Escribe un tema')

  const locTag = body.municipalityId || body.stateCode || 'MX'
  const subject = `auto:${locTag}:${keyword}`
  await usageService.ensureAllowed(req.user, 'busqueda', subject)
  const result = await dataforseoService.getLocalAutocomplete({
    keyword,
    stateCode: body.stateCode || null,
    municipalityId: body.municipalityId || null,
    locationCode: body.locationCode || null,
    locationName: body.locationName || null,
  })
  await usageService.register(req.user, 'busqueda', subject)
  sendJson(res, 200, result)
}

export async function sentiment(req, res) {
  let body
  try {
    body = await readJson(req, 4096)
  } catch {
    throw badRequest('Solicitud no válida')
  }
  const keyword = String(body.keyword ?? '').trim()
  if (!keyword) throw badRequest('Escribe un tema')

  const subject = `sent:${keyword}`
  await usageService.ensureAllowed(req.user, 'tema', subject)
  const result = await dataforseoService.getSentiment({ keyword })
  await usageService.register(req.user, 'tema', subject)
  sendJson(res, 200, result)
}

export async function discover(req, res) {
  let body
  try {
    body = await readJson(req, 8_192)
  } catch {
    throw badRequest('Solicitud no válida')
  }
  const rawSeeds = Array.isArray(body.seeds) ? body.seeds : [body.seeds]
  const seeds = rawSeeds.map((s) => String(s ?? '').trim()).filter(Boolean).slice(0, 20)
  if (!seeds.length) throw badRequest('Escribe al menos una palabra o tema para explorar')

  const locTag = body.municipalityId || body.stateCode || 'MX'
  const subject = `mun:${locTag}:${seeds.join(',')}`
  await usageService.ensureAllowed(req.user, 'busqueda', subject)

  const limit = Math.min(Math.max(Number(body.limit) || 80, 10), 150)
  const result = await dataforseoService.discoverLocalKeywords({
    seeds,
    stateCode: body.stateCode || null,
    municipalityId: body.municipalityId || null,
    locationCode: body.locationCode || null,
    locationName: body.locationName || null,
    limit,
  })

  await usageService.register(req.user, 'busqueda', subject)
  sendJson(res, 200, result)
}

export async function stateTrends(req, res) {
  const p = new URL(req.url, 'http://x').searchParams
  const rawState = (p.get('state') || '').trim().toUpperCase()
  const stateCode = rawState && rawState !== 'MX' ? rawState : null
  if (stateCode && !STATE_BY_CODE[stateCode]) throw badRequest('Estado no válido')

  const result = await dataforseoService.getStateTrendsDfs({ stateCode })
  sendJson(res, 200, result)
}

export async function stateMunicipalitiesVolume(req, res) {
  let body
  try {
    body = await readJson(req, 8_192)
  } catch {
    throw badRequest('Solicitud no válida')
  }
  const keyword = String(body.keyword ?? '').trim()
  const stateCode = String(body.stateCode ?? '').trim().toUpperCase()
  if (!keyword) throw badRequest('Envía un tema para medir')
  if (!STATE_BY_CODE[stateCode]) throw badRequest('Estado no válido')

  const subject = `munvol:${stateCode}:${keyword.toLowerCase()}`
  await usageService.ensureAllowed(req.user, 'busqueda', subject)

  const limit = Math.min(Math.max(Number(body.limit) || 100, 1), 150)
  const result = await dataforseoService.measureStateMunicipalitiesVolume({ keyword, stateCode, limit })

  await usageService.register(req.user, 'busqueda', subject)
  sendJson(res, 200, result)
}

export async function municipalityZones(req, res) {
  let body
  try {
    body = await readJson(req, 8_192)
  } catch {
    throw badRequest('Solicitud no válida')
  }
  const stateCode = String(body.stateCode ?? '').trim().toUpperCase()
  const municipalityName = String(body.municipalityName ?? '').trim()
  if (!STATE_BY_CODE[stateCode]) throw badRequest('Estado no válido')
  if (!municipalityName) throw badRequest('Selecciona un municipio')

  const includeDfsVolume = Boolean(body.includeDfsVolume)
  const subject = `zones:${stateCode}:${municipalityName.toLowerCase()}`
  if (includeDfsVolume) {
    await usageService.ensureAllowed(req.user, 'busqueda', subject)
  }

  const result = await dataforseoService.getMunicipalityZones({
    stateCode,
    municipalityName,
    municipalityId: body.municipalityId || null,
    locationName: body.locationName || null,
    topic: body.topic || '',
    includeDfsVolume,
  })

  if (includeDfsVolume) {
    await usageService.register(req.user, 'busqueda', subject)
  }
  sendJson(res, 200, result)
}
