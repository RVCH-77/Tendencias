import { useEffect, useMemo, useRef, useState } from 'react'
import { fmtInt, titleCase } from '../utils/format.js'
import { citiesByMunicipality } from '../utils/geo/munGeo.js'
import { STATE_BY_CODE } from '../utils/geo/states.js'

// Submapa municipal: contornos de todos los municipios del estado (public/geo/mx-mun/<MX-XXX>.json,
// generado por scripts/build-mx-municipios.mjs con límites del INEGI), en el mismo sistema de
// coordenadas que el mapa de estados.
//
//   cities: [{ name, lat, lng, values: [n] }] → interés por ciudad de Google Trends (gratis). Cada ciudad
//           se asigna al municipio donde cae (punto en polígono) y el municipio toma el valor más alto.
//   selectedId / onSelect(m): municipio elegido ({ id, name }) para consultar su volumen con DataForSEO.

const base = import.meta.env.BASE_URL ?? '/'
const cache = new Map()

export function loadMunicipalShapes(code) {
  if (!cache.has(code)) {
    cache.set(
      code,
      fetch(`${base}geo/mx-mun/${code}.json`)
        .then((r) => {
          if (!r.ok) throw new Error('No hay mapa municipal para este estado')
          return r.json()
        })
        .catch((e) => {
          cache.delete(code)
          throw e
        }),
    )
  }
  return cache.get(code)
}

// "M1 2L3 4Z M…" → rings, punto en polígono y asignación de ciudades: lib/munGeo.js
export { citiesByMunicipality }

export default function MunicipalMap({
  stateCode,
  cities,
  topic,
  loading,
  selectedId,
  onSelect,
  onMeasureAll,
  measuringAll = false,
  measureError = null,
  isDfsVolume = false,
}) {
  const [shape, setShape] = useState(null)
  const [error, setError] = useState(null)
  const [tip, setTip] = useState(null)
  const [filter, setFilter] = useState('')
  const ref = useRef(null)

  useEffect(() => {
    let alive = true
    setShape(null)
    setError(null)
    loadMunicipalShapes(stateCode)
      .then((s) => alive && setShape(s))
      .catch((e) => alive && setError(e.message))
    return () => {
      alive = false
    }
  }, [stateCode])

  const byMun = useMemo(() => (shape ? citiesByMunicipality(shape.municipios, cities ?? []) : new Map()), [shape, cities])
  const ranked = useMemo(
    () =>
      (shape?.municipios ?? [])
        .map((m) => ({ ...m, value: byMun.get(m.id)?.value ?? 0, cities: byMun.get(m.id)?.cities ?? [] }))
        .sort((a, b) => b.value - a.value || a.name.localeCompare(b.name, 'es')),
    [shape, byMun],
  )

  const stateName = STATE_BY_CODE[stateCode]?.name ?? stateCode
  const withData = ranked.filter((m) => m.value > 0)
  const fillOf = (v) => (v > 0 ? `color-mix(in srgb, var(--map-high) ${Math.round(28 + 72 * Math.sqrt(v / 100))}%, var(--map-none))` : undefined)
  const describe = (m) => {
    const info = byMun.get(m.id)
    const head = `${m.name}`
    if (!topic) return head
    return info
      ? `${head}: interés ${fmtInt(info.value)} de 100 para «${titleCase(topic)}» (${info.cities.slice(0, 3).join(', ')})`
      : `${head}: sin datos suficientes de Google para «${titleCase(topic)}» · Clic para medir con DataForSEO`
  }
  const show = (text, e) => {
    const r = ref.current.getBoundingClientRect()
    setTip({ text, x: e.clientX - r.left, y: e.clientY - r.top })
  }

  if (error) return <p className="error">{error}</p>
  if (!shape) return <p className="empty">Cargando municipios de {stateName}…</p>

  const selected = shape.municipios.find((m) => m.id === selectedId)
  const q = filter.trim().toLowerCase()
  const listItems = (q ? ranked.filter((m) => m.name.toLowerCase().includes(q)) : withData.length ? withData : ranked).slice(0, 60)

  return (
    <div className="mun-map-wrap">
      <div className="mx-map mun-map is-zoomed" ref={ref} onPointerLeave={() => setTip(null)}>
        <svg viewBox={shape.viewBox} role="group" aria-label={`Municipios de ${stateName}`}>
          {shape.municipios.map((m) => {
            const v = byMun.get(m.id)?.value ?? 0
            return (
              <path
                key={m.id}
                d={m.d}
                className={`mx-state mun-shape mx-l0${m.id === selectedId ? ' mx-selected' : ''}`}
                style={v > 0 ? { fill: fillOf(v) } : undefined}
                role="button"
                tabIndex={0}
                aria-label={describe(m)}
                aria-pressed={m.id === selectedId}
                onPointerMove={(e) => e.pointerType === 'mouse' && show(describe(m), e)}
                onClick={() => onSelect?.({ id: m.id, name: m.name })}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' || e.key === ' ') {
                    e.preventDefault()
                    onSelect?.({ id: m.id, name: m.name })
                  }
                }}
              />
            )
          })}
          {selected && <path d={selected.d} className="mx-selected-ring mun-selected-ring" aria-hidden="true" />}
        </svg>
        {tip && (
          <div className="mx-tip" style={{ left: tip.x, top: tip.y }} role="presentation">
            {tip.text}
          </div>
        )}
      </div>

      <div className="mun-side">
        <p className="note" style={{ marginTop: 0 }}>
          {loading
            ? `Consultando ${measuringAll ? 'volumen municipal en DataForSEO' : 'interés por ciudad'} para «${titleCase(topic ?? '')}»…`
            : withData.length
              ? isDfsVolume
                ? `«${titleCase(topic ?? '')}» tiene volumen medido en ${withData.length} de ${shape.municipios.length} municipios (DataForSEO).`
                : `«${titleCase(topic ?? '')}» se busca en ${withData.length} de ${shape.municipios.length} municipios.`
              : `${shape.municipios.length} municipios. Sin datos por ciudad para este tema: puedes medir los municipios con DataForSEO o tocar uno.`}
        </p>
        {onMeasureAll && topic && !isDfsVolume && (
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8, alignItems: 'center', marginBottom: 10 }}>
            <button type="button" className="btn btn-sm" onClick={onMeasureAll} disabled={measuringAll}>
              {measuringAll ? 'Midiendo municipios…' : 'Medir municipios con DataForSEO'}
            </button>
          </div>
        )}
        {measureError && <p className="error" style={{ marginTop: 0, marginBottom: 8 }}>{measureError}</p>}
        <label className="field">
          <span className="sr-only">Buscar municipio</span>
          <input className="input" type="search" placeholder={`Buscar entre ${shape.municipios.length} municipios…`} value={filter} onChange={(e) => setFilter(e.target.value)} />
        </label>
        <ol className="compare-states mun-list" aria-label="Municipios">
          {listItems.map((m) => (
            <li key={m.id}>
              <button type="button" className={`city-row mun-row${m.id === selectedId ? ' is-active' : ''}`} onClick={() => onSelect?.({ id: m.id, name: m.name })} title={describe(m)}>
                <span className="compare-state-name">{m.name}</span>
                <span className="share-bar">{m.value > 0 && <span style={{ width: `${m.value}%`, background: 'var(--map-high)' }} />}</span>
                <span className="compare-state-value">{m.value > 0 ? fmtInt(m.value) : '—'}</span>
              </button>
            </li>
          ))}
        </ol>
        <ul className="map-legend" aria-label="Leyenda">
          <li>
            <i style={{ background: 'var(--map-high)' }} /> Más interés (Google Trends, gratis)
          </li>
          <li>
            <i className="mx-l0" /> Sin datos · clic para medir con DataForSEO
          </li>
        </ul>
      </div>
    </div>
  )
}
