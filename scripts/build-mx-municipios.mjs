// Genera public/geo/mx-mun/<MX-XXX>.json: contornos SVG de los municipios de cada estado, en el MISMO
// sistema de coordenadas que el mapa de estados (src/lib/mexicoGeo.js → PROJECTION), para que las
// ciudades de Google Trends (lat/lng) caigan en su municipio y el recuadro del estado coincida.
//
//   node scripts/build-mx-municipios.mjs <carpeta con MX-XXX.json en GeoJSON>
//
// Fuente sugerida: PhantomInsights/mexico-geojson (2023/states/*.json), derivado del Marco
// Geoestadístico del INEGI. Sin dependencias.

import { mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { project } from '../src/utils/geo/mexicoGeo.js'

const [input] = process.argv.slice(2)
if (!input) throw new Error('Uso: node scripts/build-mx-municipios.mjs <carpeta-geojson>')

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const OUT = path.join(root, 'public', 'geo', 'mx-mun')
mkdirSync(OUT, { recursive: true })

const r2 = (n) => Math.round(n * 100) / 100

function simplify(points, tol) {
  if (points.length < 4) return points
  const keep = new Uint8Array(points.length)
  keep[0] = keep[points.length - 1] = 1
  const stack = [[0, points.length - 1]]
  while (stack.length) {
    const [a, b] = stack.pop()
    const [x1, y1] = points[a]
    const [x2, y2] = points[b]
    const dx = x2 - x1
    const dy = y2 - y1
    const len = Math.hypot(dx, dy) || 1
    let max = 0
    let idx = -1
    for (let i = a + 1; i < b; i++) {
      const d = Math.abs(dy * points[i][0] - dx * points[i][1] + x2 * y1 - y2 * x1) / len
      if (d > max) {
        max = d
        idx = i
      }
    }
    if (max > tol) {
      keep[idx] = 1
      stack.push([a, idx], [idx, b])
    }
  }
  return points.filter((_, i) => keep[i])
}

function simplifyRing(ring, tol) {
  if (ring.length < 8) return ring
  const [x0, y0] = ring[0]
  let far = 1
  let best = 0
  for (let i = 1; i < ring.length; i++) {
    const d = Math.hypot(ring[i][0] - x0, ring[i][1] - y0)
    if (d > best) {
      best = d
      far = i
    }
  }
  const a = simplify(ring.slice(0, far + 1), tol)
  const b = simplify(ring.slice(far), tol)
  return [...a.slice(0, -1), ...b]
}

const area = (ring) => {
  let s = 0
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) s += (ring[j][0] + ring[i][0]) * (ring[j][1] - ring[i][1])
  return Math.abs(s / 2)
}

for (const file of readdirSync(input).filter((f) => /^MX-[A-Z]{3}\.json$/.test(f))) {
  const code = file.replace('.json', '')
  const geo = JSON.parse(readFileSync(path.join(input, file), 'utf8'))
  const projected = geo.features.map((f) => {
    const polys = f.geometry.type === 'Polygon' ? [f.geometry.coordinates] : f.geometry.coordinates
    return { props: f.properties, polys: polys.map((poly) => poly.map((ring) => ring.map(([lon, lat]) => project(lat, lon)))) }
  })

  let x0 = Infinity
  let y0 = Infinity
  let x1 = -Infinity
  let y1 = -Infinity
  for (const f of projected) for (const poly of f.polys) for (const [x, y] of poly[0]) {
    x0 = Math.min(x0, x)
    y0 = Math.min(y0, y)
    x1 = Math.max(x1, x)
    y1 = Math.max(y1, y)
  }
  const span = Math.max(x1 - x0, y1 - y0)
  const tol = Math.max(0.01, span / 900)
  const minArea = tol * tol * 4

  const municipios = projected
    .map(({ props, polys }) => {
      const rings = []
      let best = null
      let bestArea = 0
      for (const poly of polys) {
        const outer = simplifyRing(poly[0], tol)
        const a = area(outer)
        if (a < minArea && polys.length > 1) continue
        rings.push(outer)
        if (a > bestArea) {
          bestArea = a
          best = outer
        }
      }
      if (!rings.length) return null
      const d = rings.map((ring) => `M${ring.map(([x, y]) => `${r2(x)} ${r2(y)}`).join('L')}Z`).join('')
      const cx = best.reduce((s, p) => s + p[0], 0) / best.length
      const cy = best.reduce((s, p) => s + p[1], 0) / best.length
      return { id: String(props.CVEGEO), name: String(props.NOMGEO), d, cx: r2(cx), cy: r2(cy) }
    })
    .filter(Boolean)
    .sort((a, b) => a.name.localeCompare(b.name, 'es'))

  const pad = span * 0.04
  const viewBox = `${r2(x0 - pad)} ${r2(y0 - pad)} ${r2(x1 - x0 + 2 * pad)} ${r2(y1 - y0 + 2 * pad)}`
  const out = JSON.stringify({ code, viewBox, municipios })
  writeFileSync(path.join(OUT, `${code}.json`), out)
  console.log(code, municipios.length, 'municipios', `${(out.length / 1024).toFixed(0)} KB`)
}
