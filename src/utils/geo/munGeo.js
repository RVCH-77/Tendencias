// Cálculos del submapa municipal (components/MunicipalMap.jsx), sin React para poder probarlos.
import { project } from './mexicoGeo.js'

const normName = (s = '') =>
  String(s)
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ')
    .trim()

// "M1 2L3 4Z M…" → [[[x, y], …], …]
export const toRings = (d) =>
  d
    .split('M')
    .filter(Boolean)
    .map((sub) =>
      sub
        .replace(/Z/g, '')
        .split('L')
        .map((p) => p.trim().split(/[ ,]+/).map(Number)),
    )

const inside = ([x, y], ring) => {
  let c = false
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const [xi, yi] = ring[i]
    const [xj, yj] = ring[j]
    if (yi > y !== yj > y && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) c = !c
  }
  return c
}

// Municipio donde cae un punto (lat, lng); si cae fuera de todos (costa, redondeo), el de centro más cercano.
export function municipalityAt(shapes, lat, lng) {
  const pt = project(lat, lng)
  let hit = shapes.find((m) => m.rings.some((r) => inside(pt, r)))
  if (hit) return hit
  let best = Infinity
  for (const m of shapes) {
    const dist = Math.hypot(m.cx - pt[0], m.cy - pt[1])
    if (dist < best) {
      best = dist
      hit = m
    }
  }
  return hit ?? null
}

// Asigna cada ciudad de Google Trends / DataForSEO a su municipio: Map(id → { value, cities: [nombre] }).
// Primero empata por nombre exacto de municipio (ej. Zapotlanejo, Juanacatlán) y luego por coordenadas.
// El municipio toma el valor más alto de sus ciudades.
export function citiesByMunicipality(municipios, cities = []) {
  const shapes = municipios.map((m) => ({ ...m, rings: toRings(m.d), norm: normName(m.name) }))
  const byName = new Map(shapes.map((m) => [m.norm, m]))
  const out = new Map()
  for (const c of cities) {
    const value = c.values?.[0] ?? 0
    if (!(value > 0)) continue
    const cn = normName(c.name)
    let hit =
      byName.get(cn) ??
      (cn.length >= 4 ? shapes.find((m) => m.norm.startsWith(`${cn} `) || cn.startsWith(`${m.norm} `)) : null) ??
      null
    if (!hit && !c.approx && Number.isFinite(c.lat) && Number.isFinite(c.lng)) {
      hit = municipalityAt(shapes, c.lat, c.lng)
    }
    if (!hit) continue
    const cur = out.get(hit.id) ?? { value: 0, cities: [] }
    cur.value = Math.max(cur.value, value)
    cur.cities.push(c.name)
    out.set(hit.id, cur)
  }
  return out
}
