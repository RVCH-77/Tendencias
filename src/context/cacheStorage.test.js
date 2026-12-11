import test from 'node:test'
import assert from 'node:assert/strict'
import { createClientCache } from './cacheStorage.js'

function mockStorage() {
  const map = new Map()
  return {
    get length() {
      return map.size
    },
    key: (i) => Array.from(map.keys())[i] ?? null,
    getItem: (k) => (map.has(k) ? map.get(k) : null),
    setItem: (k, v) => map.set(k, String(v)),
    removeItem: (k) => map.delete(k),
  }
}

test('cacheStorage: guarda, expira por TTL y limpia solo sus llaves con prefijo', () => {
  const storage = mockStorage()
  storage.setItem('otra:llave', 'intacta')
  const cache = createClientCache(storage)

  cache.set('pulso:MX', { count: 30 }, 5000, 1000)
  assert.deepEqual(cache.get('pulso:MX', 3000), { count: 30 })
  assert.equal(cache.get('pulso:MX', 7000), null)

  cache.set('geo:US', ['CA', 'TX'], 10_000, 1000)
  cache.clear()
  assert.equal(cache.get('geo:US', 2000), null)
  assert.equal(storage.getItem('otra:llave'), 'intacta')
})
