// Coordenadas sobre el mapa de México (lib/mexicoMap.js): ubica ciudades (latitud/longitud que da
// Google Trends) y calcula el recuadro de un estado para acercar el mapa.
//
// PROJECTION son los extremos de México en Natural Earth que usó scripts/build-mexico-map.mjs
// (equirectangular corregida a la latitud media). Se comprobaron con 18 ciudades: cada una cae
// dentro de su estado (src/lib/phase1.test.js). Si se regenera el mapa con otros datos, el script
// imprime los extremos nuevos: cópialos aquí.

import { PATHS } from './mexicoMap.js'

export const PROJECTION = { minLon: -118.41, maxLon: -86.71, minLat: 14.53, maxLat: 32.72, width: 1000 }

const K = Math.cos((((PROJECTION.minLat + PROJECTION.maxLat) / 2) * Math.PI) / 180)
const SCALE = PROJECTION.width / ((PROJECTION.maxLon - PROJECTION.minLon) * K)

// (lat, lng) → [x, y] en unidades del viewBox del mapa.
export const project = (lat, lng) => [(lng - PROJECTION.minLon) * K * SCALE, (PROJECTION.maxLat - lat) * SCALE]

// Contornos de cada estado como anillos de puntos (se leen una vez).
let polygons = null
function polys() {
  polygons ??= Object.fromEntries(
    Object.entries(PATHS).map(([code, d]) => [
      code,
      d
        .split('M')
        .filter(Boolean)
        .map((sub) =>
          sub
            .replace(/Z/gi, '')
            .split('L')
            .map((p) => p.trim().split(/[ ,]+/).map(Number)),
        ),
    ]),
  )
  return polygons
}

const inside = ([x, y], ring) => {
  let c = false
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const [xi, yi] = ring[i]
    const [xj, yj] = ring[j]
    if (yi > y !== yj > y && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) c = !c
  }
  return c
}

// Estado donde cae un punto (null si cae fuera, p. ej. en el mar).
export function stateAt(lat, lng) {
  const pt = project(lat, lng)
  return Object.keys(polys()).find((code) => polys()[code].some((ring) => inside(pt, ring))) ?? null
}

// viewBox que encuadra un estado con un margen (para acercar el mapa). Nunca más chico que `min`
// unidades, para que los estados pequeños (CDMX, Tlaxcala) no se vean pixeleados.
export function stateBox(code, { pad = 0.12, min = 60 } = {}) {
  const rings = polys()[code]
  if (!rings) return null
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity
  for (const ring of rings) for (const [x, y] of ring) {
    x0 = Math.min(x0, x); y0 = Math.min(y0, y); x1 = Math.max(x1, x); y1 = Math.max(y1, y)
  }
  const w = Math.max(x1 - x0, min)
  const h = Math.max(y1 - y0, min)
  const cx = (x0 + x1) / 2
  const cy = (y0 + y1) / 2
  const W = w * (1 + 2 * pad)
  const H = h * (1 + 2 * pad)
  return { x: cx - W / 2, y: cy - H / 2, w: W, h: H, viewBox: `${(cx - W / 2).toFixed(1)} ${(cy - H / 2).toFixed(1)} ${W.toFixed(1)} ${H.toFixed(1)}` }
}
