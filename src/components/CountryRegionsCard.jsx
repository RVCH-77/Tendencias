import { useMemo, useRef, useState } from 'react'
import useAsync from '../hooks/useAsync.js'
import { fetchComparison } from '../api/compare.js'
import { fmtInt, titleCase } from '../utils/format.js'
import { COUNTRY_BY_CODE } from './WorldMap.jsx'
import { Card } from './ui.jsx'

// Subdivisiones (estados, provincias, regiones…) de cualquier país: la forma sale de
// public/geo/<ISO2>.json (scripts/build-regions.mjs) y el interés por región, de Google Trends.

const SERIES = ['var(--series-1)', 'var(--series-2)', 'var(--series-3)', 'var(--series-4)', 'var(--series-5)']
const base = import.meta.env.BASE_URL ?? '/'
const cache = new Map()

// No pasa AbortSignal de un componente a la promesa compartida para no cancelar lecturas en caché.
export function loadShape(iso) {
  if (!cache.has(iso)) {
    cache.set(
      iso,
      fetch(`${base}geo/${iso}.json`)
        .then((r) => {
          if (!r.ok) throw new Error('Sin mapa de regiones para este país')
          return r.json()
        })
        .catch((e) => {
          cache.delete(iso)
          throw e
        }),
    )
  }
  return cache.get(iso)
}

const norm = (s) =>
  String(s ?? '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/\b(state of|province of|province|region|department|county|prefecture|governorate|district|oblast|autonomous|community|comunidad|de|del|la|las|los|of)\b/g, '')
    .replace(/[^a-z0-9]+/g, '')

// Une cada región del mapa con su fila de Google: por código ISO 3166-2 y, si no, por nombre.
export function matchRows(regions, rows) {
  const byCode = new Map(rows.map((r) => [r.code, r]))
  const byName = new Map(rows.map((r) => [norm(r.name), r]))
  const out = new Map()
  for (const reg of regions) {
    const row = byCode.get(reg.code) ?? byName.get(norm(reg.en)) ?? byName.get(norm(reg.name))
    if (row) out.set(reg.code, row)
  }
  return out
}

function fillOf(row, n) {
  if (!row) return undefined
  const vals = row.values.map((v) => v ?? 0)
  const best = Math.max(...vals)
  if (!best) return undefined
  const i = vals.indexOf(best)
  const strength = n > 1 ? Math.max(0, (best - 100 / n) / (100 - 100 / n)) : Math.sqrt(best / 100)
  return `color-mix(in srgb, ${SERIES[i]} ${Math.round(32 + 68 * strength)}%, var(--map-none))`
}

export default function CountryRegionsCard({ iso, terms = [], period = '7d', prefetched, onClose }) {
  const activeTerms = terms.filter(Boolean)
  const name = COUNTRY_BY_CODE[iso]?.name ?? iso
  const shape = useAsync(() => loadShape(iso), [iso])
  const geo = useAsync(
    (signal) => fetchComparison({ terms: activeTerms, geo: iso, period, bg: true }, signal),
    [iso, activeTerms.join('\n'), period],
    { enabled: !prefetched && activeTerms.length > 0 },
  )
  const [tip, setTip] = useState(null)
  const ref = useRef(null)

  const rows = prefetched ?? geo.data?.regions ?? []
  const regions = shape.data?.regions ?? []
  const matched = useMemo(() => matchRows(regions, rows), [regions, rows])
  const single = activeTerms.length <= 1
  const unmatched = rows.filter((r) => ![...matched.values()].includes(r))

  const describe = (reg) => {
    const row = matched.get(reg.code)
    if (!row) return activeTerms.length ? `${reg.name}: sin datos suficientes` : reg.name
    return single ? `${reg.name}: interés ${row.values[0]} de 100` : `${reg.name}: ${activeTerms.map((t, i) => `${t} ${row.values[i] ?? 0} %`).join(' · ')}`
  }
  const show = (text, e) => {
    if (!ref.current) return
    const r = ref.current.getBoundingClientRect()
    setTip({ text, x: e.clientX - r.left, y: e.clientY - r.top })
  }

  return (
    <Card
      title={`Regiones de ${name}`}
      subtitle={
        !activeTerms.length
          ? `Mapa de estados / provincias de ${name}`
          : single
            ? `Interés por estado / provincia para «${titleCase(activeTerms[0])}» (100 = donde más se busca)`
            : 'Término que gana en cada región'
      }
      actions={
        onClose && (
          <button type="button" className="btn btn-sm" onClick={onClose}>
            Cerrar
          </button>
        )
      }
    >
      {shape.error ? (
        <p className="empty">No hay mapa de subdivisiones disponible para {name}.</p>
      ) : !shape.data ? (
        <p className="empty">Cargando mapa de {name}…</p>
      ) : (
        <>
          {!single && (
            <ul className="map-legend compare-legend">
              {activeTerms.map((t, i) => (
                <li key={t}>
                  <i style={{ background: SERIES[i] }} />
                  {t}
                </li>
              ))}
            </ul>
          )}
          {!prefetched && geo.error && (
            <div className="page-actions" style={{ marginBottom: 10 }}>
              <p className="note" style={{ margin: 0 }}>
                Google Trends no entregó el desglose numérico en este momento ({geo.error.message}). Se muestra el mapa de las {regions.length} regiones de {name}.
              </p>
              <button type="button" className="btn btn-sm" onClick={geo.reload}>
                Reintentar
              </button>
            </div>
          )}
          <div className="compare-geo">
            <div className="mx-map world-map" ref={ref} onPointerLeave={() => setTip(null)} style={{ maxWidth: 560 }}>
              <svg viewBox={shape.data.viewBox} role="group" aria-label={`Mapa de regiones de ${name}`} style={{ width: '100%', height: 'auto', display: 'block' }}>
                {regions.map((reg) => {
                  const desc = describe(reg)
                  const fill = fillOf(matched.get(reg.code), Math.max(activeTerms.length, 1))
                  return (
                    <path
                      key={reg.code + reg.name}
                      d={reg.d}
                      className="mx-state mx-l0"
                      style={{ fill, strokeWidth: 0.8 }}
                      aria-label={desc}
                      onPointerMove={(e) => e.pointerType === 'mouse' && show(desc, e)}
                    />
                  )
                })}
              </svg>
              {tip && (
                <div className="mx-tip" style={{ left: tip.x, top: tip.y }} role="tooltip">
                  {tip.text}
                </div>
              )}
            </div>
            <ol className="compare-states" aria-label="Regiones" style={{ maxHeight: 420, overflowY: 'auto' }}>
              {!prefetched && geo.loading && !geo.data ? (
                <li className="empty">Consultando interés por región en Google Trends…</li>
              ) : rows.length > 0 ? (
                rows.map((r) => (
                  <li key={r.code}>
                    <div style={{ display: 'flex', alignItems: 'center', gap: '0.75rem', padding: '0.3rem 0', width: '100%' }}>
                      <span className="compare-state-name" style={{ minWidth: 120, fontWeight: 500 }}>
                        {r.name}
                      </span>
                      <span className="share-bar" style={{ flex: 1 }}>
                        {r.values.map((v, i) => (v ? <span key={i} style={{ width: `${v}%`, background: SERIES[i] }} /> : null))}
                      </span>
                      <span className="compare-state-value" style={{ minWidth: 45, textAlign: 'right' }}>
                        {single ? fmtInt(r.values[0]) : `${fmtInt(r.values[0])} %`}
                      </span>
                    </div>
                  </li>
                ))
              ) : (
                regions.map((reg) => (
                  <li key={reg.code + reg.name} style={{ padding: '0.25rem 0', color: 'var(--text-2)' }}>
                    {reg.name}
                  </li>
                ))
              )}
            </ol>
          </div>
          {unmatched.length > 0 && rows.length > 0 && (
            <p className="note" style={{ marginTop: 8 }}>
              {unmatched.length} {unmatched.length === 1 ? 'región aparece' : 'regiones aparecen'} en la lista pero no en el mapa (distinto nombre o código).
            </p>
          )}
        </>
      )}
    </Card>
  )
}
