// Utilidad de zonas por municipio:
// Como Google Trends / Google Ads no siempre ofrecen datos por cada colonia individual de los
// 2,475 municipios de México, dividimos cada municipio en 5 zonas operativas (Centro, Norte,
// Sur, Oriente, Poniente) y las combinamos con las colonias/subzonas reales que existan en el
// catálogo de DataForSEO (Neighborhood / Borough).
import { normLocKey } from './mxLocations.js'
import { toRings } from './munGeo.js'

export const ZONE_DEFS = Object.freeze([
  {
    id: 'centro',
    label: 'Zona Centro',
    shortLabel: 'Centro',
    description: 'Centro histórico, comercio y trámites principales',
    queryTerms: ['centro', 'zona centro'],
    color: 'var(--series-1)',
  },
  {
    id: 'norte',
    label: 'Zona Norte',
    shortLabel: 'Norte',
    description: 'Sector norte del municipio y vialidades de acceso',
    queryTerms: ['norte', 'zona norte'],
    color: 'var(--series-2, #2563eb)',
  },
  {
    id: 'sur',
    label: 'Zona Sur',
    shortLabel: 'Sur',
    description: 'Sector sur, corredores residenciales y de servicios',
    queryTerms: ['sur', 'zona sur'],
    color: 'var(--series-3, #059669)',
  },
  {
    id: 'oriente',
    label: 'Zona Oriente',
    shortLabel: 'Oriente',
    description: 'Sector oriente del municipio',
    queryTerms: ['oriente', 'este', 'zona oriente'],
    color: 'var(--series-4, #d97706)',
  },
  {
    id: 'poniente',
    label: 'Zona Poniente',
    shortLabel: 'Poniente',
    description: 'Sector poniente del municipio',
    queryTerms: ['poniente', 'oeste', 'zona poniente'],
    color: 'var(--series-5, #7c3aed)',
  },
])

const STOP_WORDS = new Set([
  'para', 'como', 'sobre', 'entre', 'desde', 'hasta', 'donde', 'cuando', 'quien', 'cual',
  'esta', 'este', 'estos', 'estas', 'todo', 'todos', 'toda', 'todas', 'otro', 'otra', 'otros',
  'pero', 'porque', 'aunque', 'tras', 'hace', 'hacia', 'ante', 'bajo', 'contra', 'segun',
  'durante', 'mediante', 'tiene', 'tienen', 'sido', 'fueron', 'sera', 'seran', 'puede', 'pueden',
  'haber', 'habia', 'aqui', 'alla', 'algo', 'nada', 'cada', 'solo', 'tambien', 'ahora', 'hoy',
  'ayer', 'manana', 'anos', 'meses', 'dias', 'horas', 'zona', 'centro', 'norte', 'sur', 'oriente',
  'poniente', 'este', 'oeste', 'mexico', 'municipio', 'ciudad', 'estado', 'colonia', 'calle',
  'avenida', 'gobierno', 'personas', 'gente', 'video', 'fotos', 'nota', 'noticias', 'noticia',
  'ultima', 'hora', 'reportan', 'informa', 'asegura', 'confirma', 'anuncia', 'deja', 'tras',
  'nuevo', 'nueva', 'nuevos', 'nuevas', 'mayor', 'menor', 'mejor', 'peor', 'primer', 'primera',
  'segundo', 'segunda', 'cerca', 'parte', 'lugar', 'sitio', 'del', 'las', 'los', 'una', 'uno',
  'unas', 'unos', 'con', 'sin', 'por', 'que', 'mas', 'muy', 'sus', 'mis', 'tus', 'nos', 'les',
])

// Limpia el nombre visible de un municipio: "Cancún (Benito Juárez)" → "Cancún".
export function cleanMunicipalityName(raw = '') {
  const s = String(raw ?? '').trim()
  if (!s) return ''
  const noParen = s.replace(/\([^)]*\)/g, ' ').replace(/\s+/g, ' ').trim()
  return noParen || s
}

// Construye la lista de consultas de búsqueda por zona para un municipio y estado.
export function buildMunicipalityZones({ municipalityName, stateName = '', stateCode = '', topic = '' } = {}) {
  const cleanName = cleanMunicipalityName(municipalityName)
  const extraTopic = String(topic ?? '').trim()
  return ZONE_DEFS.map((z) => {
    const newsQuery = [
      `"${cleanName}"`,
      z.id === 'centro' ? '("zona centro" OR "centro")' : `("${z.queryTerms[0]}" OR "zona ${z.queryTerms[0]}")`,
      extraTopic ? `"${extraTopic}"` : '',
    ]
      .filter(Boolean)
      .join(' ')
    const dfsKeyword = extraTopic
      ? `${extraTopic} ${cleanName} ${z.queryTerms[0]}`
      : `${cleanName} ${z.queryTerms[0]}`
    return {
      ...z,
      municipalityName: cleanName,
      stateName,
      stateCode,
      newsQuery,
      dfsKeyword,
    }
  })
}

// Filtra las subzonas/colonias reales de DataForSEO (`Neighborhood`) asociadas al municipio o estado.
export function matchNeighborhoodsForMunicipality(neighborhoods = [], municipalityName = '') {
  if (!Array.isArray(neighborhoods) || !neighborhoods.length) return []
  const munKey = normLocKey(cleanMunicipalityName(municipalityName))
  const exact = munKey
    ? neighborhoods.filter((n) => {
        const parts = String(n.locationName ?? '').split(',').map((p) => normLocKey(p))
        return parts.some((p) => p && (p === munKey || (munKey.length >= 5 && p.includes(munKey))))
      })
    : []
  return exact.length ? exact : neighborhoods.slice(0, 12)
}

// Extrae los temas / términos más frecuentes a partir de los titulares de una zona.
export function extractZoneTopics(items = [], municipalityName = '', limit = 8) {
  const munTokens = new Set(normLocKey(cleanMunicipalityName(municipalityName)).split(' ').filter(Boolean))
  const counts = new Map() // norm -> { label, count }

  for (const it of items) {
    const raw = String(it?.title ?? '')
    if (!raw) continue
    const words = raw
      .replace(/[^\p{L}\p{N}\s-]/gu, ' ')
      .split(/\s+/)
      .filter(Boolean)

    const seenInTitle = new Set()
    for (let i = 0; i < words.length; i++) {
      const w = words[i]
      const nw = normLocKey(w)
      if (nw.length < 4 || /^\d+$/.test(nw) || STOP_WORDS.has(nw) || munTokens.has(nw)) continue
      if (!seenInTitle.has(nw)) {
        seenInTitle.add(nw)
        const cur = counts.get(nw) ?? { label: w, count: 0 }
        cur.count += 1
        // Preferir la forma con mayúscula inicial si aparece como nombre propio.
        if (w[0] === w[0]?.toUpperCase() && cur.label[0] !== cur.label[0]?.toUpperCase()) cur.label = w
        counts.set(nw, cur)
      }
      // Bigrama cuando ambas palabras son significativas
      if (i + 1 < words.length) {
        const w2 = words[i + 1]
        const nw2 = normLocKey(w2)
        if (nw2.length >= 4 && !/^\d+$/.test(nw2) && !STOP_WORDS.has(nw2) && !munTokens.has(nw2)) {
          const bk = `${nw} ${nw2}`
          if (!seenInTitle.has(bk)) {
            seenInTitle.add(bk)
            const cur = counts.get(bk) ?? { label: `${w} ${w2}`, count: 0 }
            cur.count += 1.3 // ligero peso extra a frases de 2 palabras
            counts.set(bk, cur)
          }
        }
      }
    }
  }

  return [...counts.values()]
    .filter((c) => c.count >= 1)
    .sort((a, b) => b.count - a.count || b.label.length - a.label.length)
    .slice(0, limit)
    .map((c) => ({ term: c.label, count: Math.round(c.count) }))
}

// Calcula el cuadro delimitador (bbox) y los puntos de anclaje de las 5 zonas sobre el polígono
// real del municipio (usando sus coordenadas SVG del archivo public/geo/mx-mun/*.json).
export function computeZoneAnchors(municipio) {
  if (!municipio?.d) return null
  const rings = toRings(municipio.d)
  let minX = Infinity
  let minY = Infinity
  let maxX = -Infinity
  let maxY = -Infinity

  for (const ring of rings) {
    for (const [x, y] of ring) {
      if (!Number.isFinite(x) || !Number.isFinite(y)) continue
      if (x < minX) minX = x
      if (y < minY) minY = y
      if (x > maxX) maxX = x
      if (y > maxY) maxY = y
    }
  }
  if (!Number.isFinite(minX)) return null

  const w = Math.max(maxX - minX, 1)
  const h = Math.max(maxY - minY, 1)
  const cx = Number.isFinite(municipio.cx) ? municipio.cx : (minX + maxX) / 2
  const cy = Number.isFinite(municipio.cy) ? municipio.cy : (minY + maxY) / 2
  const pad = Math.max(w, h) * 0.22
  const span = Math.min(w, h)
  const radius = span * 0.085
  const fontSize = radius * 1.12
  const offsetX = Math.max(w * 0.34, radius * 2.7)
  const offsetY = Math.max(h * 0.34, radius * 2.7)

  return {
    viewBox: `${(minX - pad).toFixed(2)} ${(minY - pad).toFixed(2)} ${(w + pad * 2).toFixed(2)} ${(h + pad * 2).toFixed(2)}`,
    cx,
    cy,
    minX,
    maxX,
    minY,
    maxY,
    radius,
    fontSize,
    points: {
      centro: { x: cx, y: cy },
      norte: { x: cx, y: cy - offsetY },
      sur: { x: cx, y: cy + offsetY },
      oriente: { x: cx + offsetX, y: cy },
      poniente: { x: cx - offsetX, y: cy },
    },
  }
}
