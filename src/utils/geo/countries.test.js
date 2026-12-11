import assert from 'node:assert/strict'
import test from 'node:test'
import { regionFor } from './countries.js'
import { storesFor } from '../../lib/shopping.js'
import { buildProbes } from '../../lib/suggest.js'

test('países: perfil de fuentes por país y ámbito mundial', () => {
  const mx = regionFor('MX')
  assert.equal(mx.edition, 'hl=es-419&gl=MX&ceid=MX:es-419')
  assert.equal(mx.apple, 'mx')
  assert.equal(mx.podcastCountry, 'mx')
  assert.equal(mx.isLatam, true)

  const br = regionFor('BR')
  assert.equal(br.edition, 'hl=pt-BR&gl=BR&ceid=BR:pt-BR')
  assert.equal(br.shopLang, 'pt')
  assert.equal(br.apple, 'br')

  const jp = regionFor('JP')
  assert.equal(jp.shopLang, 'en', 'japonés usa sondas en inglés como respaldo')
  assert.equal(buildProbes('nintendo', jp).length, 1 + 8 + 1 + 26)

  const world = regionFor('')
  assert.equal(world.world, true)
})

test('países: tiendas se adaptan al país', () => {
  assert.ok(storesFor(regionFor('AR')).some((s) => s.id === 'mercadolibre'), 'Mercado Libre en Latinoamérica')
  assert.ok(storesFor(regionFor('BR')).some((s) => s.id === 'mercadolibre'), 'Mercado Libre en Brasil')
  assert.ok(!storesFor(regionFor('ES')).some((s) => s.id === 'mercadolibre'), 'sin Mercado Libre en España')
})
