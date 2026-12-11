import { useEffect, useState } from 'react'
import { GT_CATEGORIES } from '../lib/categories.js'
import { api } from './api.js'
import { periodInfo } from '../utils/periods.js'
import { STATE_BY_CODE } from '../utils/geo/states.js'
import { STATE_PERIODS } from './trendHistory.js'
import { comparePeriod } from '../lib/comparePeriods.js'

// Consultas guardadas ("Mis consultas", server/controllers/savedQueryController.js). La lista se
// carga una vez y se comparte entre el botón "Guardar" de cada pantalla y "Mis consultas": todos
// se enteran cuando cambia.
//
//   tema      { topic, period }    busqueda  { query }    estado  { state, compare?, period? }
//   comparacion { terms, period, geo? }

export const KINDS = {
  tema: { label: 'Tema', icon: 'target', permission: 'tema.ver' },
  busqueda: { label: 'Búsqueda', icon: 'search', permission: 'busquedas.ver' },
  estado: { label: 'Estado', icon: 'pin', permission: 'estados.ver' },
  comparacion: { label: 'Comparación', icon: 'compare', permission: 'comparar.ver' },
}

async function call(path, body) {
  const res = await fetch(api(path), {
    method: body ? 'POST' : 'GET',
    headers: body ? { 'Content-Type': 'application/json' } : undefined,
    body: body ? JSON.stringify(body) : undefined,
    credentials: 'same-origin',
  })
  const data = await res.json().catch(() => ({}))
  if (!res.ok) throw new Error(data.error ?? `El servidor respondió ${res.status}`)
  return data
}

// ---------------------------------------------------------------- lista compartida
let items = null // null = aún no se carga
let loading = null
const listeners = new Set()
const emit = () => listeners.forEach((fn) => fn(items))

function load() {
  loading ??= call('/api/saved')
    .then((d) => {
      items = d.items
      emit()
    })
    .finally(() => {
      loading = null
    })
  return loading
}

// Olvida la lista (al cambiar de usuario en la misma pestaña: las consultas son de cada quien).
export function clearSavedQueries() {
  items = null
  emit()
}

// → { items, error }. items es null mientras carga.
export function useSavedQueries() {
  const [state, setState] = useState({ items, error: null })
  useEffect(() => {
    const update = (next) => setState({ items: next, error: null })
    listeners.add(update)
    if (items === null) load().catch((e) => setState({ items: [], error: e.message }))
    return () => listeners.delete(update)
  }, [])
  return state
}

export async function saveQuery({ name, kind, params }) {
  const { item } = await call('/api/saved', { name, kind, params })
  items = [item, ...(items ?? [])]
  emit()
  return item
}

export async function renameQuery(id, name) {
  await call('/api/saved/rename', { id, name })
  items = items.map((q) => (q.id === id ? { ...q, name: name.trim() } : q))
  emit()
}

export async function deleteQuery(id) {
  await call('/api/saved/delete', { id })
  items = items.filter((q) => q.id !== id)
  emit()
}

// Anota cuándo se abrió (para "abierta hace…"); si falla, igual se abre.
export function markOpened(id) {
  const at = Date.now()
  items = items.map((q) => (q.id === id ? { ...q, openedAt: at } : q))
  emit()
  call('/api/saved/open', { id }).catch(() => {})
}

// ---------------------------------------------------------------- comparar y describir
// Como en el servidor: el tema se compara sin acentos, mayúsculas ni signos.
const norm = (s) =>
  String(s ?? '')
    .normalize('NFD')
    .replace(/\p{Diacritic}/gu, '')
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, ' ')
    .trim()

export function sameQuery(a, kind, params) {
  if (a.kind !== kind) return false
  if (kind === 'tema') return norm(a.params.topic) === norm(params.topic) && a.params.period === params.period
  if (kind === 'busqueda') return norm(a.params.query) === norm(params.query)
  if (kind === 'comparacion') {
    const set = (terms) => terms.map(norm).sort().join('|')
    return set(a.params.terms) === set(params.terms) && a.params.period === params.period && (a.params.geo ?? 'MX') === (params.geo ?? 'MX') && (a.params.cat ?? 0) === (params.cat ?? 0)
  }
  return a.params.state === params.state && (a.params.compare ?? null) === (params.compare ?? null) && (a.params.period ?? 'ahora') === (params.period ?? 'ahora')
}

const stateName = (code) => STATE_BY_CODE[code]?.name ?? code
// Periodo de Por estado ('ahora' no se muestra): " · Semana".
const statePeriod = (p) => (p && p !== 'ahora' ? ` · ${STATE_PERIODS.find((x) => x.value === p)?.label ?? p}` : '')

// Términos y periodo de una comparación: "Bad Bunny vs Peso Pluma · 90 días · Jalisco".
const comparison = (p) => [p.terms.join(' vs '), comparePeriod(p.period)?.label ?? p.period, p.geo && stateName(p.geo), p.cat && GT_CATEGORIES.find((c) => c.value === p.cat)?.label].filter(Boolean).join(' · ')

// Nombre que se propone al guardar: "Bad Bunny · Esta semana", "Jalisco vs Nuevo León".
export function suggestName(kind, params) {
  if (kind === 'tema') return `${params.topic} · ${periodInfo(params.period).label}`
  if (kind === 'busqueda') return params.query
  if (kind === 'comparacion') return comparison(params)
  return (params.compare ? `${stateName(params.state)} vs ${stateName(params.compare)}` : stateName(params.state)) + statePeriod(params.period)
}

// Detalle para la lista: "Bad Bunny · Esta semana", "Jalisco, comparado con Nuevo León".
export function describe({ kind, params }) {
  if (kind === 'tema') return `${params.topic} · ${periodInfo(params.period).label}`
  if (kind === 'busqueda') return `«${params.query}»`
  if (kind === 'comparacion') return comparison(params)
  return (params.compare ? `${stateName(params.state)}, comparado con ${stateName(params.compare)}` : stateName(params.state)) + statePeriod(params.period)
}
