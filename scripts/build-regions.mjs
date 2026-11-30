// Genera public/geo/<ISO2>.json: las subdivisiones (estados, provincias, regiones) de cada país,
// ya proyectadas en SVG. Fuente: Natural Earth 10m admin-1 (dominio público).
//   node scripts/build-regions.mjs scratch_admin1.geojson
import { mkdirSync, readFileSync, writeFileSync, rmSync } from 'node:fs'

const src = process.argv[2] ?? 'scratch_admin1.geojson'
const OUT = 'public/geo'
const W = 800
const TOL = 0.6 // tolerancia de simplificación en unidades SVG
const SHIFT = new Set(['RU', 'FJ']) // cruzan el antimeridiano: longitudes negativas + 360

const fc = JSON.parse(readFileSync(src, 'utf8'))

const polys = (g) => (g.type === 'Polygon' ? [g.coordinates] : g.type === 'MultiPolygon' ? g.coordinates : [])

function dp(pts, tol) {
  if (pts.length < 3) return pts
  const keep = new Uint8Array(pts.length)
  keep[0] = keep[pts.length - 1] = 1
  const stack = [[0, pts.length - 1]]
  while (stack.length) {
    const [a, b] = stack.pop()
    let max = 0
    let idx = -1
    const [ax, ay] = pts[a]
    const [bx, by] = pts[b]
    const dx = bx - ax
    const dy = by - ay
    const len = dx * dx + dy * dy
    for (let i = a + 1; i < b; i++) {
      const [px, py] = pts[i]
      let d
      if (!len) d = Math.hypot(px - ax, py - ay)
      else {
        const t = Math.max(0, Math.min(1, ((px - ax) * dx + (py - ay) * dy) / len))
        d = Math.hypot(px - (ax + t * dx), py - (ay + t * dy))
      }
      if (d > max) {
        max = d
        idx = i
      }
    }
    if (max > tol && idx > 0) {
      keep[idx] = 1
      stack.push([a, idx], [idx, b])
    }
  }
  return pts.filter((_, i) => keep[i])
}

const byCountry = new Map()
for (const f of fc.features) {
  const p = f.properties
  const iso = p.iso_a2 && p.iso_a2 !== '-99' ? p.iso_a2 : null
  if (!iso || !f.geometry) continue
  if (!byCountry.has(iso)) byCountry.set(iso, [])
  byCountry.get(iso).push(f)
}

rmSync(OUT, { recursive: true, force: true })
mkdirSync(OUT, { recursive: true })
const index = {}
let total = 0

for (const [iso, feats] of byCountry) {
  // Anillos en lon/lat (con ajustes de antimeridiano)
  const items = feats.map((f) => {
    const rings = []
    for (const poly of polys(f.geometry)) {
      for (const [k, ring] of poly.entries()) {
        let r = ring.map(([x, y]) => [SHIFT.has(iso) && x < 0 ? x + 360 : x, y])
        if (iso === 'US') {
          const cx = r.reduce((s, q) => s + q[0], 0) / r.length
          if (cx > 0) continue // islas Aleutianas del otro lado del antimeridiano
        }
        rings.push({ r, hole: k > 0 })
      }
    }
    return { f, rings }
  })
  // Encuadre: se ignoran los territorios lejanos usando el cuadro del 98% de los puntos
  const xs = []
  const ys = []
  for (const it of items) for (const { r, hole } of it.rings) if (!hole) for (const [x, y] of r) (xs.push(x), ys.push(y))
  if (!xs.length) continue
  xs.sort((a, b) => a - b)
  ys.sort((a, b) => a - b)
  const q = (arr, t) => arr[Math.min(arr.length - 1, Math.max(0, Math.floor(arr.length * t)))]
  let x0 = xs[0], x1 = xs.at(-1), y0 = ys[0], y1 = ys.at(-1)
  if (x1 - x0 > 60 || y1 - y0 > 40) {
    // país con territorios remotos (FR, US, NL…): se encuadra la parte principal
    x0 = q(xs, 0.02); x1 = q(xs, 0.98); y0 = q(ys, 0.02); y1 = q(ys, 0.98)
  }
  const midLat = (y0 + y1) / 2
  const k = Math.cos((midLat * Math.PI) / 180)
  const widthDeg = (x1 - x0) * k
  const heightDeg = y1 - y0
  const scale = W / Math.max(widthDeg, heightDeg * 1.0, 0.0001)
  const Wpx = Math.max(10, Math.round(widthDeg * scale))
  const Hpx = Math.max(10, Math.round(heightDeg * scale))
  const sx = (x) => (x - x0) * k * scale
  const sy = (y) => (y1 - y) * scale

  const regions = []
  for (const { f, rings } of items) {
    const p = f.properties
    let d = ''
    for (const { r } of rings) {
      const pts = r.map(([x, y]) => [sx(x), sy(y)])
      // fuera del encuadre por completo → se omite (territorios remotos)
      if (pts.every(([x, y]) => x < -Wpx * 0.2 || x > Wpx * 1.2 || y < -Hpx * 0.2 || y > Hpx * 1.2)) continue
      const s = dp(pts, TOL)
      if (s.length < 4) continue
      d += 'M' + s.map(([x, y]) => `${+x.toFixed(1)} ${+y.toFixed(1)}`).join('L') + 'Z'
    }
    if (!d) continue
    regions.push({
      code: p.iso_3166_2 && !p.iso_3166_2.includes('~') ? p.iso_3166_2 : p.adm1_code,
      name: p.name_es || p.name,
      en: p.name,
      d,
    })
  }
  if (!regions.length) continue
  // España: Natural Earth trae las 52 provincias, pero Google Trends usa las 19 Comunidades Autónomas.
  let finalRegions = regions
  if (iso === 'ES') {
    const CCAA = [
      ['ES-AN', 'Andalucía', 'Andalusia', ['ES-AL', 'ES-CA', 'ES-CO', 'ES-GR', 'ES-H', 'ES-J', 'ES-MA', 'ES-SE']],
      ['ES-AR', 'Aragón', 'Aragon', ['ES-HU', 'ES-TE', 'ES-Z']],
      ['ES-AS', 'Principado de Asturias', 'Asturias', ['ES-O']],
      ['ES-CB', 'Cantabria', 'Cantabria', ['ES-S']],
      ['ES-CE', 'Ceuta', 'Ceuta', ['ES-CE']],
      ['ES-CL', 'Castilla y León', 'Castile and León', ['ES-AV', 'ES-BU', 'ES-LE', 'ES-P', 'ES-SA', 'ES-SG', 'ES-SO', 'ES-VA', 'ES-ZA']],
      ['ES-CM', 'Castilla-La Mancha', 'Castile-La Mancha', ['ES-AB', 'ES-CR', 'ES-CU', 'ES-GU', 'ES-TO']],
      ['ES-CN', 'Canarias', 'Canary Islands', ['ES-GC', 'ES-TF']],
      ['ES-CT', 'Cataluña', 'Catalonia', ['ES-B', 'ES-GI', 'ES-L', 'ES-T']],
      ['ES-EX', 'Extremadura', 'Extremadura', ['ES-BA', 'ES-CC']],
      ['ES-GA', 'Galicia', 'Galicia', ['ES-C', 'ES-LU', 'ES-OR', 'ES-PO']],
      ['ES-IB', 'Islas Baleares', 'Balearic Islands', ['ES-PM']],
      ['ES-MC', 'Región de Murcia', 'Region of Murcia', ['ES-MU']],
      ['ES-MD', 'Comunidad de Madrid', 'Community of Madrid', ['ES-M']],
      ['ES-ML', 'Melilla', 'Melilla', ['ES-ML']],
      ['ES-NC', 'Navarra', 'Navarre', ['ES-NA']],
      ['ES-PV', 'País Vasco', 'Basque Country', ['ES-BI', 'ES-SS', 'ES-VI']],
      ['ES-RI', 'La Rioja', 'La Rioja', ['ES-LO']],
      ['ES-VC', 'Comunidad Valenciana', 'Valencian Community', ['ES-A', 'ES-CS', 'ES-V']],
    ]
    const byCode = new Map(regions.map((r) => [r.code, r]))
    finalRegions = CCAA.map(([code, name, en, provs]) => ({ code, name, en, d: provs.map((p) => byCode.get(p)?.d ?? '').join('') })).filter((r) => r.d)
  }
  writeFileSync(`${OUT}/${iso}.json`, JSON.stringify({ viewBox: `0 0 ${Wpx} ${Hpx}`, regions: finalRegions }))
  index[iso] = finalRegions.length
  total += finalRegions.length
}
writeFileSync(`${OUT}/index.json`, JSON.stringify(index))
console.log(`${Object.keys(index).length} países, ${total} regiones`)
