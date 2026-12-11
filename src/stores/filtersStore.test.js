import test from 'node:test'
import assert from 'node:assert/strict'
import { INITIAL_FILTERS, filtersStore } from './filtersStore.js'

test('filtersStore: inicializa con México y limpia jerarquía geográfica en cascada', () => {
  filtersStore.reset()
  assert.equal(filtersStore.getState().country, 'MX')
  assert.equal(filtersStore.getState().neighborhood, '')

  filtersStore.setState({ state: 'MX-JAL', city: 'Guadalajara', neighborhood: 'Americana' })
  assert.equal(filtersStore.getState().state, 'MX-JAL')
  assert.equal(filtersStore.getState().city, 'Guadalajara')
  assert.equal(filtersStore.getState().neighborhood, 'Americana')

  // Cambiar ciudad limpia colonia
  filtersStore.setState({ city: 'Zapopan' })
  assert.equal(filtersStore.getState().city, 'Zapopan')
  assert.equal(filtersStore.getState().neighborhood, '')

  // Cambiar estado limpia ciudad y colonia
  filtersStore.setState({ neighborhood: 'Providencia' })
  filtersStore.setState({ state: 'MX-NLE' })
  assert.equal(filtersStore.getState().state, 'MX-NLE')
  assert.equal(filtersStore.getState().city, '')
  assert.equal(filtersStore.getState().neighborhood, '')

  // Cambiar país limpia estado, ciudad y colonia
  filtersStore.setState({ state: 'MX-DIF', city: 'Cuauhtémoc', neighborhood: 'Roma Norte' })
  filtersStore.setState({ country: 'US' })
  assert.equal(filtersStore.getState().country, 'US')
  assert.equal(filtersStore.getState().state, '')
  assert.equal(filtersStore.getState().city, '')
  assert.equal(filtersStore.getState().neighborhood, '')

  filtersStore.reset()
  assert.deepEqual(filtersStore.getState(), INITIAL_FILTERS)
})

test('filtersStore: notifica a suscriptores y permite desuscribirse', () => {
  filtersStore.reset()
  let calls = 0
  const unsub = filtersStore.subscribe(() => {
    calls += 1
  })
  filtersStore.setState({ topic: 'elecciones', platform: 'tiktok' })
  assert.equal(calls, 1)
  assert.equal(filtersStore.getState().topic, 'elecciones')
  assert.equal(filtersStore.getState().platform, 'tiktok')

  unsub()
  filtersStore.setState({ topic: 'clima' })
  assert.equal(calls, 1)
  filtersStore.reset()
})
