// Genera src/lib/mexicoMap.js (contornos SVG de los 32 estados) a partir de Natural Earth
// (dominio público): ne_10m_admin_1_states_provinces.geojson.
//
//   node scripts/build-mexico-map.mjs <ruta/al/admin1.geojson>
//
// Pasos: toma solo México, proyecta (equirectangular corregida a la latitud media de México,
// suficiente a esta escala), simplifica los contornos (Douglas-Peucker), quita islas
// diminutas y escribe un módulo con un `path` SVG por estado. Sin dependencias.

import { readFileSync, writeFileSync } from 'node:fs'

const [input] = process.argv.slice(2)
if (!input) throw new Error('Uso: node scripts/build-mexico-map.mjs <admin1.geojson>')

const WIDTH = 1000 // ancho del viewBox
const TOLERANCE = 0.9 // simplificación, en unidades del viewBox
const MIN_AREA = 25 // islas más chicas que esto (unidades²) se omiten
// Natural Earth puede traer la CDMX como MX-CMX o MX-DIF; Google Trends usa MX-DIF.
const RENAME = { 'MX-CMX': 'MX-DIF' }

const geo = JSON.parse(readFileSync(input, 'utf8'))
// Solo códigos de estado (MX-XXX): Natural Earth trae además zonas sin estado (p. ej. MX-X01~).
const features = geo.features.filter((f) => f.properties.iso_a2 === 'MX' && /^MX-[A-Z]{3}$/.test(f.properties.iso_3166_2 ?? ''))
if (features.length !== 32) console.warn(`Aviso: se encontraron ${features.length} estados (se esperaban 32)`)

const rings = (geom) => (geom.type === 'Polygon' ? [geom.coordinates] : geom.coordinates)
let minLon = Infinity, maxLon = -Infinity, minLat = Infinity, maxLat = -Infinity
for (const f of features) for (const poly of rings(f.geometry)) for (const [lon, lat] of poly[0]) {
  minLon = Math.min(minLon, lon); maxLon = Math.max(maxLon, lon); minLat = Math.min(minLat, lat); maxLat = Math.max(maxLat, lat)
}
const k = Math.cos((((minLat + maxLat) / 2) * Math.PI) / 180)
const scale = WIDTH / ((maxLon - minLon) * k)
const HEIGHT = Math.ceil((maxLat - minLat) * scale)
const project = ([lon, lat]) => [(lon - minLon) * k * scale, (maxLat - lat) * scale]
// src/lib/mexicoGeo.js necesita estos extremos para ubicar ciudades sobre el mapa: si cambian, cópialos ahí.
console.log(`PROJECTION = { minLon: ${minLon}, maxLon: ${maxLon}, minLat: ${minLat}, maxLat: ${maxLat} }`)

// Douglas-Peucker iterativo.
function simplify(points, tol) {
  if (points.length < 4) return points
  const keep = new Uint8Array(points.length)
  keep[0] = keep[points.length - 1] = 1
  const stack = [[0, points.length - 1]]
  while (stack.length) {
    const [a, b] = stack.pop()
    const [x1, y1] = points[a], [x2, y2] = points[b]
    const dx = x2 - x1, dy = y2 - y1, len = Math.hypot(dx, dy) || 1
    let max = 0, idx = -1
    for (let i = a + 1; i < b; i++) {
      const d = Math.abs(dy * points[i][0] - dx * points[i][1] + x2 * y1 - y2 * x1) / len
      if (d > max) { max = d; idx = i }
    }
    if (max > tol) { keep[idx] = 1; stack.push([a, idx], [idx, b]) }
  }
  return points.filter((_, i) => keep[i])
}
// Los contornos son cerrados (primer punto = último): Douglas-Peucker no sirve directo porque
// la "recta" entre extremos mide cero. Se parte el anillo en el punto más lejano al inicio y
// se simplifica cada mitad.
function simplifyRing(ring, tol) {
  const pts = ring.slice(0, -1)
  if (pts.length < 4) return pts
  let far = 1, max = 0
  for (let i = 1; i < pts.length; i++) {
    const d = Math.hypot(pts[i][0] - pts[0][0], pts[i][1] - pts[0][1])
    if (d > max) { max = d; far = i }
  }
  const a = simplify(pts.slice(0, far + 1), tol)
  const b = simplify([...pts.slice(far), pts[0]], tol)
  return [...a, ...b.slice(1, -1)]
}
const area = (pts) => Math.abs(pts.reduce((s, [x, y], i) => { const [x2, y2] = pts[(i + 1) % pts.length]; return s + x * y2 - x2 * y }, 0)) / 2
const r = (n) => Math.round(n * 10) / 10

const paths = {}
const centers = {}
for (const f of features) {
  const code = RENAME[f.properties.iso_3166_2] ?? f.properties.iso_3166_2
  let d = ''
  let biggest = { area: 0, pts: null }
  for (const poly of rings(f.geometry)) {
    const outer = simplifyRing(poly[0].map(project), TOLERANCE)
    const a = area(outer)
    if (outer.length < 4 || a < MIN_AREA) continue
    if (a > biggest.area) biggest = { area: a, pts: outer }
    d += 'M' + outer.map(([x, y]) => `${r(x)} ${r(y)}`).join('L') + 'Z'
  }
  if (!d) throw new Error(`${code} quedó vacío: baja MIN_AREA`)
  paths[code] = d
  // Centro aproximado (del polígono principal) para etiquetas o globos.
  const pts = biggest.pts
  centers[code] = [r(pts.reduce((s, p) => s + p[0], 0) / pts.length), r(pts.reduce((s, p) => s + p[1], 0) / pts.length)]
}

const out = `// Generado por scripts/build-mexico-map.mjs a partir de Natural Earth (dominio público).
// No editar a mano: vuelve a correr el script.
//
//   VIEWBOX: tamaño del dibujo · PATHS[código]: contorno SVG del estado · CENTERS[código]: centro aproximado

export const VIEWBOX = '0 0 ${WIDTH} ${HEIGHT}'
export const PATHS = ${JSON.stringify(paths, null, 0).replace(/","/g, '",\n  "').replace(/^\{/, '{\n  ').replace(/\}$/, ',\n}')}
export const CENTERS = ${JSON.stringify(centers)}
`
writeFileSync(new URL('../src/lib/mexicoMap.js', import.meta.url), out)
console.log(`✓ ${Object.keys(paths).length} estados · viewBox ${WIDTH}×${HEIGHT} · ${(out.length / 1024).toFixed(1)} KB`)
console.log('Códigos:', Object.keys(paths).sort().join(' '))
