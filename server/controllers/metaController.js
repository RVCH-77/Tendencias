// Controlador para Meta Ad Library API (/api/meta/*):
//   GET /api/meta/status               → estado de configuración de META_ACCESS_TOKEN
//   GET /api/meta/ads?q=…&country=MX   → anuncios activos para el tema (o enlace público si no hay token)

import * as metaService from '../services/metaService.js'
import { sendJson } from '../utils/http.js'

export async function status(req, res) {
  sendJson(res, 200, metaService.getStatus())
}

export async function ads(req, res) {
  const p = new URL(req.url, 'http://x').searchParams
  const query = p.get('q') ?? ''
  const country = p.get('country') ?? 'MX'
  const limit = Number(p.get('limit') ?? 8)
  const result = await metaService.searchAds({ query, country, limit })
  sendJson(res, 200, result)
}
