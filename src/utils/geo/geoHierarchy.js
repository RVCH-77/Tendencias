// Modelo geográfico jerárquico extensible: País -> Estado -> Ciudad/Municipio -> Colonia.
// Permite conectar futuras fuentes hiperlocales (colonias) sin cambiar la interfaz ni los filtros.
import { COUNTRY_NAME } from './countries.js'
import { STATE_BY_CODE, STATES } from './states.js'
import { mergeMunicipalities } from './mxLocations.js'

export const GEO_LEVELS = Object.freeze([
  { id: 'country', label: 'País', liveSupported: true },
  { id: 'state', label: 'Estado', liveSupported: true },
  { id: 'city', label: 'Ciudad / Municipio', liveSupported: true },
  { id: 'neighborhood', label: 'Colonia', liveSupported: false, statusNote: 'Próximamente (pendiente de fuente hiperlocal)' },
])

export function getStatesForCountry(countryCode = 'MX') {
  if (countryCode === 'MX') return STATES
  return []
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
  if (state) parts.push(STATE_BY_CODE[state]?.name ?? state)
  if (country) parts.push(COUNTRY_NAME[country] ?? country)
  else parts.push('Mundial')
  return parts.join(', ')
}
