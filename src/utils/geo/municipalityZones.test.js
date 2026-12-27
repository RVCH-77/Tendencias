import assert from 'node:assert/strict'
import { test } from 'node:test'
import {
  buildMunicipalityZones,
  cleanMunicipalityName,
  computeZoneAnchors,
  extractZoneTopics,
  matchNeighborhoodsForMunicipality,
} from './municipalityZones.js'

test('municipalityZones: genera las 5 zonas con consultas válidas', () => {
  assert.equal(cleanMunicipalityName('Cancún (Benito Juárez)'), 'Cancún')
  const zones = buildMunicipalityZones({
    municipalityName: 'Guadalajara',
    stateName: 'Jalisco',
    stateCode: 'MX-JAL',
    topic: 'tráfico',
  })
  assert.equal(zones.length, 5)
  assert.deepEqual(
    zones.map((z) => z.id),
    ['centro', 'norte', 'sur', 'oriente', 'poniente'],
  )
  assert.match(zones[0].newsQuery, /Guadalajara/)
  assert.match(zones[0].newsQuery, /zona centro/)
  assert.match(zones[0].dfsKeyword, /tráfico/)
})

test('municipalityZones: empata colonias reales por municipio o respalda con las del estado', () => {
  const neighborhoods = [
    { name: 'Polanco', locationName: 'Polanco,Mexico City,Mexico', locationCode: 1 },
    { name: 'Santa Fe', locationName: 'Santa Fe,Mexico City,Mexico', locationCode: 2 },
    { name: 'El Bajío', locationName: 'El Bajio,Jalisco,Mexico', locationCode: 3 },
  ]
  const exact = matchNeighborhoodsForMunicipality(neighborhoods, 'Guadalajara')
  assert.ok(exact.length > 0)
  assert.equal(matchNeighborhoodsForMunicipality(neighborhoods, 'Mexico City').length, 2)
})

test('municipalityZones: extrae temas relevantes excluyendo stopwords y nombre del municipio', () => {
  const topics = extractZoneTopics(
    [
      { title: 'Obras viales en Guadalajara provocan cierres y tráfico intenso' },
      { title: 'Reportan obras viales y desvío de rutas de transporte' },
    ],
    'Guadalajara',
    5,
  )
  assert.ok(topics.length > 0)
  assert.ok(!topics.some((t) => t.term.toLowerCase() === 'guadalajara'))
  assert.ok(topics.some((t) => t.term.toLowerCase().includes('obras')))
})

test('municipalityZones: calcula anclajes para los 5 sectores sobre un polígono SVG', () => {
  const anchors = computeZoneAnchors({
    id: '14039',
    name: 'Guadalajara',
    cx: 50,
    cy: 50,
    d: 'M10 10L90 10L90 90L10 90Z',
  })
  assert.ok(anchors)
  assert.ok(anchors.points.norte.y < anchors.points.centro.y)
  assert.ok(anchors.points.sur.y > anchors.points.centro.y)
  assert.ok(anchors.points.oriente.x > anchors.points.centro.x)
  assert.ok(anchors.points.poniente.x < anchors.points.centro.x)
})
