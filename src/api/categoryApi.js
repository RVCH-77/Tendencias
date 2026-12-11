// Categorías desde la página: el resumen por categoría del historial, las correcciones manuales
// (compartidas por todas las pantallas) y corregir la categoría de un tema.
import { useEffect, useState } from 'react'
import { api } from './api.js'
import { SESSION_EXPIRED } from './auth.js'
import { categoryOf } from '../lib/categories.js'
import { fetchOk } from './http.js'
import { topicKey } from '../lib/trendKeys.js'

// → { period, step, buckets, recentFrom, prevKnown, hours, total, categories } (ver trendHistoryService)
export async function fetchCategoriesHistory(period, signal) {
  const res = await fetchOk(api(`/api/history/categories?period=${period}`), { signal, source: 'El historial' })
  return { ...(await res.json()), updated: new Date() }
}

// ---------------------------------------------------------------- correcciones (compartidas)
let overrides = null // { topicKey: categoría }; null = aún no se carga
let loading = null
const listeners = new Set()
const emit = () => listeners.forEach((fn) => fn(overrides))

function load() {
  loading ??= fetchOk(api('/api/categories/overrides'), { source: 'Las categorías' })
    .then((r) => r.json())
    .then((d) => {
      overrides = d.overrides ?? {}
      emit()
    })
    .catch(() => {
      overrides ??= {} // sin correcciones, las reglas siguen funcionando
      emit()
    })
    .finally(() => {
      loading = null
    })
  return loading
}

// Correcciones manuales; se vuelven a pedir cuando alguien corrige desde esta pestaña.
export function useCategoryOverrides() {
  const [state, setState] = useState(overrides)
  useEffect(() => {
    listeners.add(setState)
    if (overrides === null) load()
    return () => listeners.delete(setState)
  }, [])
  return state ?? {}
}

// Categoría de un tema visto en la página (con las correcciones): { category, matched, manual }.
export const topicCategory = (title, context, ov) => categoryOf({ key: topicKey(title ?? ''), title, context }, ov)

// category null = volver a la regla automática.
export async function setTopicCategory(title, category) {
  const res = await fetch(api('/api/categories/set'), {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ key: title, category }),
    credentials: 'same-origin',
  })
  if (res.status === 401) window.dispatchEvent(new Event(SESSION_EXPIRED))
  const data = await res.json().catch(() => ({}))
  if (!res.ok) throw new Error(data.error ?? `El servidor respondió ${res.status}`)
  overrides = { ...(overrides ?? {}) }
  if (data.category) overrides[data.key] = data.category
  else delete overrides[data.key]
  emit()
  return data
}
