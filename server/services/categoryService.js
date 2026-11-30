// Categorías de los temas (alcance 2.3): las reglas viven en src/lib/categories.js (las comparten
// la página y el servidor); aquí, las correcciones manuales (tabla topic_categories).
//
//   overrides()                     Map(topicKey → categoría), con caché de 1 minuto
//   setCategory(user, key, cat)     corrige (cat = null vuelve a la regla automática)
//   version()                       cambia con cada corrección (para invalidar cachés)

import { categoryOf, isCategory } from '../../src/lib/categories.js'
import { topicKey } from '../../src/lib/trendKeys.js'
import * as Category from '../models/categoryModel.js'
import { badRequest } from '../utils/errors.js'

const TTL = 60_000
let cache = null
let cacheAt = 0
let changes = 0

export const version = () => changes

export async function overrides(now = Date.now()) {
  if (cache && now - cacheAt < TTL) return cache
  const rows = await Category.list()
  cache = new Map(rows.map((r) => [r.topicKey, r.category]))
  cacheAt = now
  return cache
}

// Correcciones como objeto (para la página): { topicKey: categoría }.
export async function overridesObject() {
  return Object.fromEntries(await overrides())
}

export async function setCategory(user, rawKey, category) {
  const key = topicKey(typeof rawKey === 'string' ? rawKey : '').slice(0, 200)
  if (!key) throw badRequest('Falta el tema')
  if (category != null && !isCategory(category)) throw badRequest('Categoría no válida')
  if (category == null) await Category.remove(key)
  else await Category.upsert({ topicKey: key, category, userId: user.id, at: Date.now() })
  cache = null
  changes++
  return { key, category: category ?? null }
}

// Categoría de un tema con las correcciones ya cargadas.
export const categorize = (map, { key, title, context }) => categoryOf({ key, title, context }, map)
