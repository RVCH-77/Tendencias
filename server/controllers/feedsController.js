// Controlador del intermediario de fuentes: pide el dato al servicio y lo entrega tal cual,
// con las cabeceras que usa la página para saber de cuándo es (lib/http.js → fetchedAt).

import { readFileSync } from 'node:fs'
import { STATES } from '../../src/utils/geo/states.js'
import { getFeed } from '../services/feedsService.js'
import { sendJson } from '../utils/http.js'

const sleep = (ms) => new Promise((r) => setTimeout(r, ms))

export async function proxy(req, res, next) {
  const result = await getFeed(req.url)
  if (!result) return next() // no es una fuente conocida
  const { entry, state } = result
  res.statusCode = entry.status
  res.setHeader('Content-Type', entry.type)
  // Lo que viene de otra fuente nunca corre como página de la app, aunque se abra directo.
  res.setHeader('Content-Security-Policy', "sandbox; default-src 'none'")
  res.setHeader('X-Cache', state)
  res.setHeader('X-Fetched-At', new Date(entry.time).toISOString())
  res.end(entry.body)
}

// "Tendencias ahora" de las regiones de un país en una sola respuesta:
//   GET /api/gtrends/all → los 32 estados de México
//   GET /api/gtrends/all?country=ES → las regiones de ese país (public/geo/ES.json)
// Las consultas nuevas a Google van de 2 en 2 con una pausa corta para no disparar 429; si vienen
// de caché salen al instante. Si el país no publica RSS regional o Google limita, se detiene pronto.
const MAX_REGIONS = 55
function regionsOf(country) {
  try {
    const { regions } = JSON.parse(readFileSync(new URL(`../../public/geo/${country}.json`, import.meta.url), 'utf8'))
    return regions.filter((r) => /^[A-Z]{2}-[A-Z0-9]{1,3}$/.test(r.code)).slice(0, MAX_REGIONS).map(({ code, name }) => ({ code, name }))
  } catch {
    return []
  }
}

export async function allStates(req, res) {
  const country = new URL(req.url, 'http://x').searchParams.get('country')
  const isOther = country && /^[A-Z]{2}$/.test(country) && country !== 'MX'
  const regions = isOther ? regionsOf(country) : null
  const codes = regions ? regions.map((r) => r.code) : STATES.map((s) => s.code)
  const states = {}
  let next = 0
  let done = 0
  let ok = 0
  let limited = false

  const worker = async () => {
    while (next < codes.length && !limited) {
      // Si tras 6 intentos casi ninguna región existe en Google Trends RSS, se para sin saturar a Google.
      if (regions && done >= 6 && ok <= 1 && done - ok >= 5) break
      const code = codes[next++]
      let wasMiss = false
      try {
        const { entry, state } = await getFeed(`/api/gtrends?geo=${code}&hl=es`)
        wasMiss = state === 'MISS'
        if (entry.status === 200) {
          states[code] = { xml: entry.body.toString('utf8'), fetchedAt: entry.time }
          ok++
        } else {
          states[code] = { error: `Google respondió ${entry.status}` }
        }
      } catch (e) {
        if (e.status === 429) limited = true
        states[code] = { error: e.message }
      }
      done++
      if (wasMiss && !limited && next < codes.length) await sleep(isOther ? 220 : 120)
    }
  }

  await Promise.all(Array.from({ length: isOther ? 2 : 3 }, worker))
  for (const code of codes) states[code] ??= { error: 'Sin datos' }
  sendJson(res, 200, { states, ...(regions && { regions }) })
}
