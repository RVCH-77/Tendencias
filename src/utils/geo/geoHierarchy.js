// Modelo geográfico jerárquico extensible: País -> Estado -> Ciudad/Municipio -> Colonia.
// Permite conectar futuras fuentes hiperlocales (colonias) sin cambiar la interfaz ni los filtros.
import { COUNTRY_NAME } from './countries.js'
import { STATE_BY_CODE, STATES } from './states.js'
import { mergeMunicipalities } from './mxLocations.js'
import { COUNTRIES } from './worldMap.js'

const OTHER_COUNTRIES = COUNTRIES.filter((c) => c.code !== 'MX')

export const ALL_COUNTRY_OPTIONS = Object.freeze([
  { code: '', name: 'Mundial (Todos los países)' },
  { code: 'MX', name: COUNTRY_NAME.MX ?? 'México' },
  ...OTHER_COUNTRIES.map((c) => ({ code: c.code, name: c.name })),
])

const regionCache = new Map()

export const GEO_LEVELS = Object.freeze([
  { id: 'country', label: 'País', liveSupported: true },
  { id: 'state', label: 'Estado', liveSupported: true },
  { id: 'city', label: 'Ciudad / Municipio', liveSupported: true },
  { id: 'neighborhood', label: 'Colonia', liveSupported: false, statusNote: 'Próximamente (pendiente de fuente hiperlocal)' },
])

export function getStatesForCountry(countryCode = 'MX') {
  if (countryCode === 'MX') return STATES
  return regionCache.get(countryCode) ?? []
}

// Carga asíncronamente los estados/provincias/regiones de cualquier país desde public/geo/<ISO2>.json.
export async function loadStatesForCountry(countryCode) {
  if (!countryCode) return []
  if (countryCode === 'MX') return STATES
  if (regionCache.has(countryCode)) return regionCache.get(countryCode)
  const base = import.meta.env?.BASE_URL ?? '/'
  try {
    const res = await fetch(`${base}geo/${countryCode}.json`)
    if (!res.ok) return []
    const shape = await res.json()
    const list = (shape.regions ?? [])
      .map((r) => ({ code: r.code, name: r.name }))
      .sort((a, b) => a.name.localeCompare(b.name, 'es'))
    regionCache.set(countryCode, list)
    return list
  } catch {
    return []
  }
}

export function getCitiesForState(stateCode, liveItems = []) {
  if (!stateCode) return []
  return mergeMunicipalities(stateCode, liveItems)
}

// Contrato preparado para el futuro catálogo de colonias (p. ej. vía /api/geo/neighborhoods).
export function getNeighborhoodsForCity(cityId, liveItems = []) {
  if (!cityId) return []
  return liveItems.map((item) => ({
    id: item.id,
    name: item.name,
    postalCode: item.postalCode ?? null,
    cityId,
    hasLiveData: Boolean(item.hasLiveData),
  }))
}

export function formatGeoPath({ country = 'MX', state = '', city = '', neighborhood = '' } = {}) {
  const parts = []
  if (neighborhood) parts.push(neighborhood)
  if (city) parts.push(city)
  if (state) {
    const cachedState = regionCache.get(country)?.find((r) => r.code === state)?.name
    parts.push(STATE_BY_CODE[state]?.name ?? cachedState ?? state)
  }
  if (country) parts.push(COUNTRY_NAME[country] ?? country)
  else parts.push('Mundial')
  return parts.join(', ')
}
