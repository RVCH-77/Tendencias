import test from 'node:test'
import assert from 'node:assert/strict'
import { evaluateCategoryInfluenceAlerts } from './index.js'

test('alerts: detecta cambio de categoría líder y picos de crecimiento por influencia', () => {
  const previous = [
    { id: 'deportes', label: 'Deportes', sharePct: 45 },
    { id: 'entretenimiento', label: 'Cine, series y famosos', sharePct: 20 },
  ]
  const current = [
    { id: 'entretenimiento', label: 'Cine, series y famosos', sharePct: 48, growthPct: 140 },
    { id: 'deportes', label: 'Deportes', sharePct: 30, growthPct: -15 },
    { id: 'otros', label: 'Otros', sharePct: 5, growthPct: 200 }, // debajo de minSharePct
  ]

  const alerts = evaluateCategoryInfluenceAlerts(current, previous)
  assert.equal(alerts.length, 2)
  assert.equal(alerts[0].type, 'leader_change')
  assert.equal(alerts[0].categoryId, 'entretenimiento')
  assert.equal(alerts[1].type, 'growth_spike')
  assert.equal(alerts[1].categoryId, 'entretenimiento')
})

test('alerts: devuelve arreglo vacío cuando no hay categorías', () => {
  assert.deepEqual(evaluateCategoryInfluenceAlerts([], []), [])
})
