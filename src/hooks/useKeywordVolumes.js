import { useMemo } from 'react'
import { fetchKeywordsVolume } from '../api/dataforseo.js'
import { fmtInt } from '../utils/format.js'
import { normKey } from '../utils/text.js'
import useAsync from './useAsync.js'

/**
 * Volumen mensual real (Google Ads vía DataForSEO) de una lista de búsquedas, en una sola
 * petición en lote (el servidor la guarda 24 h). Solo aplica a México.
 *   const vols = useKeywordVolumes(texts, { enabled })
 *   vols.get(text)   → número | undefined
 *   vols.label(text) → '12,300 /mes' | '< 10 /mes' | undefined
 */
export default function useKeywordVolumes(texts = [], { enabled = true, max = 40 } = {}) {
  const list = useMemo(() => [...new Set(texts.map((t) => String(t ?? '').trim()).filter(Boolean))].slice(0, max), [texts, max])
  const key = list.join('|')
  const state = useAsync(
    async (signal) => (list.length ? fetchKeywordsVolume({ keywords: list }, signal).catch(() => null) : null),
    [key],
    { enabled: enabled && list.length > 0 },
  )
  const map = useMemo(() => {
    const out = new Map()
    for (const item of state.data?.items ?? []) {
      const vol = Number(item.searchVolume ?? 0)
      for (const k of [normKey(item.title), normKey(item.keyword)]) if (k && !out.has(k)) out.set(k, vol)
    }
    return out
  }, [state.data])
  const ready = Boolean(state.data)
  return {
    ready,
    loading: state.loading,
    get: (text) => map.get(normKey(text)),
    label: (text) => {
      const v = map.get(normKey(text))
      if (!ready || v == null) return undefined
      return v > 0 ? `${fmtInt(v)} /mes` : '< 10 /mes'
    },
  }
}
