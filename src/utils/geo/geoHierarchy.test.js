import test from 'node:test'
import assert from 'node:assert/strict'
import { GEO_LEVELS, formatGeoPath, getCitiesForState, getNeighborhoodsForCity, getStatesForCountry } from './geoHierarchy.js'

test('geoHierarchy: incluye nivel colonia preparado y cubre las 32 entidades de México', () => {
  const neighborhoodLevel = GEO_LEVELS.find((l) => l.id === 'neighborhood')
  assert.ok(neighborhoodLevel)
  assert.equal(neighborhoodLevel.liveSupported, false)

  const states = getStatesForCountry('MX')
  assert.equal(states.length, 32)
  assert.equal(getStatesForCountry('US').length, 0)
})

test('geoHierarchy: resuelve ciudades por estado, contrato de colonias y ruta legible', () => {
  const jalCities = getCitiesForState('MX-JAL')
  assert.ok(jalCities.length > 0)

  const colonias = getNeighborhoodsForCity('jal-gdl', [
    { id: 'col-1', name: 'Americana', postalCode: '44160', hasLiveData: false },
  ])
  assert.equal(colonias.length, 1)
  assert.equal(colonias[0].name, 'Americana')
  assert.equal(colonias[0].hasLiveData, false)

  assert.equal(
    formatGeoPath({ country: 'MX', state: 'MX-JAL', city: 'Guadalajara', neighborhood: 'Americana' }),
    'Americana, Guadalajara, Jalisco, México',
  )
  assert.equal(formatGeoPath({ country: '' }), 'Mundial')
})
