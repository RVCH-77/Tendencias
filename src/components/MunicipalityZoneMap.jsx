import { useEffect, useId, useMemo, useRef, useState } from 'react'
import { fetchDfsAutocomplete, fetchKeywordsVolume } from '../api/dataforseo.js'
import { fmtInt } from '../utils/format.js'
import { STATE_BY_CODE } from '../utils/geo/states.js'
import { loadMunicipalShapes } from './MunicipalMap.jsx'

const QUADRANTS = [
  { id: 'norte', label: 'Zona Norte', short: 'N' },
  { id: 'sur', label: 'Zona Sur', short: 'S' },
  { id: 'este', label: 'Zona Este', short: 'E' },
  { id: 'oeste', label: 'Zona Oeste', short: 'O' },
]

/**
 * Mapa geométrico del municipio seleccionado, usando el contorno real del INEGI
 * (public/geo/mx-mun/<MX-XXX>.json) dividido en 4 cuadrantes cardinales:
 * Zona Norte, Zona Sur, Zona Este y Zona Oeste.
 * No inventa cifras: deja los cuadrantes listos para recibir futuras fuentes hiperlocales.
 */
export default function MunicipalityZoneMap({ stateCode, municipality, topic = '', onSelectZone }) {
  const clipId = useId().replace(/:/g, '')
  const pathRef = useRef(null)
  const [shape, setShape] = useState(null)
  const [error, setError] = useState(null)
  const [bbox, setBbox] = useState(null)
  const [activeZone, setActiveZone] = useState('')
  const [munData, setMunData] = useState({ loading: false, volume: null, suggestions: [], error: null })

  useEffect(() => {
    let active = true
    if (!stateCode || !municipality?.id || !topic?.trim()) {
      setMunData({ loading: false, volume: null, suggestions: [], error: null })
      return
    }
    const ctrl = new AbortController()
    setMunData({ loading: true, volume: null, suggestions: [], error: null })
    const locName = `${municipality.name}, ${STATE_BY_CODE[stateCode]?.name ?? ''}, Mexico`
    Promise.allSettled([
      fetchKeywordsVolume({ keywords: [topic.trim()], stateCode, locationName: locName }, ctrl.signal),
      fetchDfsAutocomplete({ keyword: topic.trim(), stateCode, locationName: locName }, ctrl.signal),
    ]).then(([volRes, autoRes]) => {
      if (!active || ctrl.signal.aborted) return
      const volItem = volRes.status === 'fulfilled' ? volRes.value?.items?.[0] ?? null : null
      const suggestions = autoRes.status === 'fulfilled' ? autoRes.value?.suggestions ?? [] : []
      const firstErr =
        volRes.status === 'rejected' && autoRes.status === 'rejected'
          ? volRes.reason?.message ?? autoRes.reason?.message ?? 'Sin respuesta de DataForSEO'
          : null
      setMunData({ loading: false, volume: volItem, suggestions, error: firstErr })
    })
    return () => {
      active = false
      ctrl.abort()
    }
  }, [stateCode, municipality?.id, municipality?.name, topic])

  useEffect(() => {
    let alive = true
    setShape(null)
    setError(null)
    setBbox(null)
    setActiveZone('')
    if (!stateCode) return
    loadMunicipalShapes(stateCode)
      .then((s) => alive && setShape(s))
      .catch((e) => alive && setError(e.message))
    return () => {
      alive = false
    }
  }, [stateCode])

  const mun = useMemo(
    () => shape?.municipios?.find((m) => m.id === municipality?.id) ?? null,
    [shape, municipality?.id],
  )

  useEffect(() => {
    if (!mun || !pathRef.current) return
    try {
      const b = pathRef.current.getBBox()
      if (b.width > 0 && b.height > 0) {
        setBbox({ x: b.x, y: b.y, w: b.width, h: b.height })
      }
    } catch {
      setBbox(null)
    }
  }, [mun])

  if (!municipality) return null
  if (error) return <p className="td-empty">{error}</p>
  if (!shape || !mun) {
    return <p className="td-empty">Cargando contorno real de {municipality.name}…</p>
  }

  const stateName = STATE_BY_CODE[stateCode]?.name ?? stateCode
  const pad = bbox ? Math.max(bbox.w, bbox.h) * 0.14 : 10
  const vb = bbox
    ? `${bbox.x - pad} ${bbox.y - pad} ${bbox.w + pad * 2} ${bbox.h + pad * 2}`
    : shape.viewBox
  const cx = bbox ? bbox.x + bbox.w / 2 : 0
  const cy = bbox ? bbox.y + bbox.h / 2 : 0
  const sw = bbox ? Math.max(bbox.w, bbox.h) * 0.008 : 0.8
  const fs = bbox ? Math.max(bbox.w, bbox.h) * 0.052 : 8

  const pickZone = (id) => {
    const next = activeZone === id ? '' : id
    setActiveZone(next)
    onSelectZone?.(next)
  }

  return (
    <div
      style={{
        marginTop: 14,
        marginBottom: 14,
        padding: 16,
        borderRadius: 8,
        border: '1px solid var(--td-border-strong)',
        background: 'var(--td-inset)',
      }}
    >
      <div className="td-card-head" style={{ marginBottom: 12 }}>
        <div>
          <h4 style={{ margin: 0, fontSize: '0.98rem', fontFamily: 'var(--font-display)' }}>
            Mapa por zonas · {municipality.name}, {stateName}
          </h4>
          <p style={{ margin: '3px 0 0', fontSize: 12.5, color: 'var(--td-muted)' }}>
            Contorno real INEGI dividido en Norte, Sur, Este y Oeste
            {topic ? ` para «${topic}»` : ''}. Los valores por zona quedan pendientes de fuente hiperlocal (sin cifras inventadas).
          </p>
        </div>
        <span className="td-chip">Estructura lista · Sin API zonal</span>
      </div>

      <div className="td-two-col" style={{ alignItems: 'center' }}>
        <div style={{ background: 'var(--td-card)', border: '1px solid var(--td-border)', borderRadius: 8, padding: 10 }}>
          <svg
            viewBox={vb}
            role="group"
            aria-label={`Zonas cardinales de ${municipality.name}`}
            style={{ width: '100%', maxHeight: 300, display: 'block' }}
          >
            <defs>
              <clipPath id={`mun-clip-${clipId}`}>
                <path d={mun.d} />
              </clipPath>
            </defs>

            {/* Path base (usado también para medir el BBox real del municipio) */}
            <path ref={pathRef} d={mun.d} fill="#e2e8f0" stroke="none" />

            {/* 4 cuadrantes recortados exactamente al contorno real del municipio */}
            {bbox && (
              <g clipPath={`url(#mun-clip-${clipId})`}>
                {/* Zona Norte (triángulo superior) */}
                <polygon
                  points={`${bbox.x - pad},${bbox.y - pad} ${bbox.x + bbox.w + pad},${bbox.y - pad} ${cx},${cy}`}
                  fill={activeZone === 'norte' ? '#2563eb' : '#bfdbfe'}
                  stroke="#ffffff"
                  strokeWidth={sw}
                  style={{ cursor: 'pointer', transition: 'fill 0.15s ease' }}
                  onClick={() => pickZone('norte')}
                />
                {/* Zona Este (triángulo derecho) */}
                <polygon
                  points={`${bbox.x + bbox.w + pad},${bbox.y - pad} ${bbox.x + bbox.w + pad},${bbox.y + bbox.h + pad} ${cx},${cy}`}
                  fill={activeZone === 'este' ? '#2563eb' : '#dbeafe'}
                  stroke="#ffffff"
                  strokeWidth={sw}
                  style={{ cursor: 'pointer', transition: 'fill 0.15s ease' }}
                  onClick={() => pickZone('este')}
                />
                {/* Zona Sur (triángulo inferior) */}
                <polygon
                  points={`${bbox.x - pad},${bbox.y + bbox.h + pad} ${bbox.x + bbox.w + pad},${bbox.y + bbox.h + pad} ${cx},${cy}`}
                  fill={activeZone === 'sur' ? '#2563eb' : '#93c5fd'}
                  stroke="#ffffff"
                  strokeWidth={sw}
                  style={{ cursor: 'pointer', transition: 'fill 0.15s ease' }}
                  onClick={() => pickZone('sur')}
                />
                {/* Zona Oeste (triángulo izquierdo) */}
                <polygon
                  points={`${bbox.x - pad},${bbox.y - pad} ${bbox.x - pad},${bbox.y + bbox.h + pad} ${cx},${cy}`}
                  fill={activeZone === 'oeste' ? '#2563eb' : '#e0f2fe'}
                  stroke="#ffffff"
                  strokeWidth={sw}
                  style={{ cursor: 'pointer', transition: 'fill 0.15s ease' }}
                  onClick={() => pickZone('oeste')}
                />
              </g>
            )}

            {/* Contorno exterior nítido del municipio */}
            <path d={mun.d} fill="none" stroke="#1e3a8a" strokeWidth={sw * 1.4} pointerEvents="none" />

            {/* Etiquetas cardinales */}
            {bbox && (
              <g pointerEvents="none" fontFamily="var(--font-display)" fontWeight="700" fontSize={fs} textAnchor="middle">
                <text x={cx} y={bbox.y + bbox.h * 0.22} fill={activeZone === 'norte' ? '#ffffff' : '#0f172a'}>
                  N
                </text>
                <text x={cx} y={bbox.y + bbox.h * 0.84} fill={activeZone === 'sur' ? '#ffffff' : '#0f172a'}>
                  S
                </text>
                <text x={bbox.x + bbox.w * 0.8} y={cy + fs * 0.35} fill={activeZone === 'este' ? '#ffffff' : '#0f172a'}>
                  E
                </text>
                <text x={bbox.x + bbox.w * 0.2} y={cy + fs * 0.35} fill={activeZone === 'oeste' ? '#ffffff' : '#0f172a'}>
                  O
                </text>
              </g>
            )}
          </svg>
        </div>

        <div style={{ display: 'grid', gap: 8 }}>
          {QUADRANTS.map((q) => {
            const isActive = activeZone === q.id
            return (
              <button
                key={q.id}
                type="button"
                className={`td-outlet-row${isActive ? ' is-selected' : ''}`}
                onClick={() => pickZone(q.id)}
                aria-pressed={isActive}
              >
                <div className="td-outlet-row-top">
                  <span className="td-outlet-name">{q.label}</span>
                  <span className="td-pill-total">Pendiente</span>
                </div>
                <div className="td-outlet-meta">
                  <span>{municipality.name} · lista para conectar API geo-etiquetada (Apify / Meta / redes)</span>
                </div>
              </button>
            )
          })}
          <div className="td-outlet-row" style={{ cursor: 'default', marginTop: 4 }}>
            <div className="td-outlet-row-top">
              <span className="td-outlet-name">Datos del municipio · {municipality.name}</span>
              <span className="td-pill-total">
                {munData.loading
                  ? 'Consultando…'
                  : munData.volume?.searchVolume != null
                    ? `${fmtInt(munData.volume.searchVolume)} /mes`
                    : 'DataForSEO'}
              </span>
            </div>
            {munData.error ? (
              <div className="td-outlet-meta">
                <span>{munData.error}</span>
              </div>
            ) : munData.suggestions.length > 0 ? (
              <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6, marginTop: 4 }}>
                {munData.suggestions.slice(0, 10).map((s) => (
                  <span key={typeof s === 'string' ? s : s.keyword} className="td-chip">
                    {typeof s === 'string' ? s : s.keyword}
                  </span>
                ))}
              </div>
            ) : !munData.loading ? (
              <div className="td-outlet-meta">
                <span>Sin sugerencias locales adicionales reportadas para «{topic}» en {municipality.name}.</span>
              </div>
            ) : null}
          </div>
        </div>
      </div>
    </div>
  )
}
