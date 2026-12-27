import { useEffect, useMemo, useState } from 'react'
import { fetchMunicipalityZones } from '../api/dataforseo.js'
import { fmtInt, titleCase } from '../utils/format.js'
import { cleanMunicipalityName, computeZoneAnchors } from '../utils/geo/municipalityZones.js'
import { normLocKey } from '../utils/geo/mxLocations.js'
import { STATE_BY_CODE } from '../utils/geo/states.js'
import { timeAgo } from '../utils/time.js'
import Icon from './Icon.jsx'
import { loadMunicipalShapes } from './MunicipalMap.jsx'
import { Card } from './ui.jsx'

/**
 * Muestra las tendencias por zonas (Centro, Norte, Sur, Oriente, Poniente) del municipio
 * seleccionado, con una tira de indicadores por zona, un mapa SVG proporcionado y noticias/temas
 * claramente separados sin solapamientos.
 */
export default function MunicipalityZonesCard({
  stateCode,
  municipality, // { id, name }
  topic = '',
  onAnalyze,
  onOpenPulse,
  onPickNeighborhood,
  onDataChange,
}) {
  const [data, setData] = useState(null)
  const [loading, setLoading] = useState(false)
  const [measuringDfs, setMeasuringDfs] = useState(false)
  const [error, setError] = useState(null)
  const [activeZoneId, setActiveZoneId] = useState('all')
  const [hoveredZoneId, setHoveredZoneId] = useState(null)
  const [munShape, setMunShape] = useState(null)

  const stateName = STATE_BY_CODE[stateCode]?.name ?? stateCode
  const munName = cleanMunicipalityName(municipality?.name ?? '')

  // Carga el polígono real del municipio (INEGI) para dibujar el mapa de zonas.
  useEffect(() => {
    if (!stateCode || !munName) {
      setMunShape(null)
      return
    }
    let alive = true
    loadMunicipalShapes(stateCode)
      .then((shape) => {
        if (!alive) return
        const targetKey = normLocKey(munName)
        const found =
          shape.municipios.find((m) => municipality?.id && m.id === municipality.id) ??
          shape.municipios.find((m) => normLocKey(m.name) === targetKey) ??
          shape.municipios.find((m) => {
            const k = normLocKey(m.name)
            return k.length >= 4 && (k.includes(targetKey) || targetKey.includes(k))
          }) ??
          null
        setMunShape(found)
      })
      .catch(() => {
        if (alive) setMunShape(null)
      })
    return () => {
      alive = false
    }
  }, [stateCode, municipality?.id, munName])

  // Consulta automática de tendencias por zona al seleccionar un municipio (fuente gratuita en vivo).
  useEffect(() => {
    if (!stateCode || !munName) {
      setData(null)
      setError(null)
      return
    }
    const ctrl = new AbortController()
    setLoading(true)
    setError(null)
    setActiveZoneId('all')
    fetchMunicipalityZones(
      {
        stateCode,
        municipalityName: munName,
        municipalityId: municipality?.id ?? null,
        topic: topic || '',
        includeDfsVolume: false,
      },
      ctrl.signal,
    )
      .then((res) => {
        setData(res)
        onDataChange?.(res)
        setLoading(false)
      })
      .catch((e) => {
        if (e.name === 'AbortError') return
        setError(e.message)
        setLoading(false)
      })
    return () => ctrl.abort()
  }, [stateCode, municipality?.id, munName, topic])

  const measureZonesWithDfs = async () => {
    if (!stateCode || !munName) return
    setMeasuringDfs(true)
    setError(null)
    try {
      const res = await fetchMunicipalityZones({
        stateCode,
        municipalityName: munName,
        municipalityId: municipality?.id ?? null,
        topic: topic || '',
        includeDfsVolume: true,
      })
      setData(res)
      onDataChange?.(res)
    } catch (e) {
      setError(e.message)
    } finally {
      setMeasuringDfs(false)
    }
  }

  const anchors = useMemo(() => (munShape ? computeZoneAnchors(munShape) : null), [munShape])
  const zones = data?.zones ?? []
  const activeZone = activeZoneId === 'all' ? null : zones.find((z) => z.id === activeZoneId) ?? null
  const hoveredZone = hoveredZoneId ? zones.find((z) => z.id === hoveredZoneId) ?? null : null
  const shownZones = activeZone ? [activeZone] : zones

  const allTopics = useMemo(() => {
    const map = new Map()
    for (const z of shownZones) {
      for (const t of z.topics ?? []) {
        const key = normLocKey(t.term)
        const cur = map.get(key) ?? { term: t.term, count: 0, zones: [] }
        cur.count += t.count
        if (!cur.zones.includes(z.shortLabel)) cur.zones.push(z.shortLabel)
        map.set(key, cur)
      }
    }
    return [...map.values()].sort((a, b) => b.count - a.count).slice(0, 16)
  }, [shownZones])

  const allNews = useMemo(() => {
    const list = []
    for (const z of shownZones) {
      for (const n of z.news ?? []) {
        list.push({ ...n, zoneId: z.id, zoneLabel: z.shortLabel, zoneColor: z.color })
      }
    }
    return list.sort((a, b) => {
      const ta = a.publishedAt ? Date.parse(a.publishedAt) : 0
      const tb = b.publishedAt ? Date.parse(b.publishedAt) : 0
      return tb - ta
    })
  }, [shownZones])

  if (!municipality?.name) return null

  const totalNews = zones.reduce((s, z) => s + (z.newsCount ?? 0), 0)
  const totalVolume = zones.reduce((s, z) => s + (z.searchVolume ?? 0), 0)
  const metricText = (z) =>
    data?.dfsUsed && z.searchVolume != null
      ? `${fmtInt(z.searchVolume)} / mes`
      : `${z.newsCount} ${z.newsCount === 1 ? 'nota' : 'notas'}`

  return (
    <Card
      title={`Tendencias por zonas · ${munName}`}
      subtitle={
        <span>
          <strong>{munName}, {stateName}</strong> · 5 zonas operativas
          {topic ? <> · filtrado por «{titleCase(topic)}»</> : null}
          {data?.dfsUsed ? ' · volumen real de DataForSEO' : ' · cobertura local de últimos 7 días'}
        </span>
      }
      actions={
        <div className="dfs-badges">
          {data?.postalCodesCount > 0 && (
            <span className="dfs-pill dfs-pill-muted" title="Códigos postales disponibles en el catálogo de DataForSEO para este estado">
              <Icon name="pin" size={13} /> {fmtInt(data.postalCodesCount)} C.P. en el estado
            </span>
          )}
          {onOpenPulse && (
            <button
              type="button"
              className="btn btn-sm"
              onClick={onOpenPulse}
              title={`Abrir ${munName} en Pulso`}
            >
              <Icon name="pulse" size={14} /> Ver en Pulso
            </button>
          )}
          <button
            type="button"
            className="btn btn-sm btn-primary"
            onClick={measureZonesWithDfs}
            disabled={loading || measuringDfs}
            title="Mide en 1 sola consulta en lote el volumen mensual real de búsquedas por zona (caché 24 h)"
          >
            <Icon name="trending" size={14} />{' '}
            {measuringDfs ? 'Midiendo zonas…' : data?.dfsUsed ? 'Actualizar volumen' : 'Medir volumen real (DataForSEO)'}
          </button>
        </div>
      }
    >
      {loading && (
        <div className="load-bar" role="status">
          <span>Analizando tendencias por zona en {munName}…</span>
          <progress />
        </div>
      )}

      {error && <p className="error">{error}</p>}
      {data?.dfsError && <p className="note warn">No se pudo medir volumen en DataForSEO: {data.dfsError}</p>}

      {!loading && data && (
        <div className="zones-board">
          {/* 1. Tira superior de tarjetas por zona (ancho completo) */}
          <div className="zones-strip" role="group" aria-label="Resumen por zona">
            <button
              type="button"
              className={`zone-kpi${activeZoneId === 'all' ? ' is-active' : ''}`}
              style={{ '--zone-color': 'var(--accent, var(--series-1))' }}
              onClick={() => setActiveZoneId('all')}
            >
              <span className="zone-kpi-top">
                <span className="zone-kpi-name">Todas</span>
                <span className="zone-kpi-badge">5 zonas</span>
              </span>
              <strong className="zone-kpi-value">
                {data.dfsUsed && totalVolume > 0 ? fmtInt(totalVolume) : totalNews}
              </strong>
              <span className="zone-kpi-sub">
                {data.dfsUsed && totalVolume > 0 ? 'búsquedas/mes' : totalNews === 1 ? 'nota reciente' : 'notas recientes'}
              </span>
            </button>

            {zones.map((z) => {
              const isActive = activeZoneId === z.id
              const topTopic = z.topics?.[0]?.term
              return (
                <button
                  key={z.id}
                  type="button"
                  className={`zone-kpi${isActive ? ' is-active' : ''}`}
                  style={{ '--zone-color': z.color }}
                  onClick={() => setActiveZoneId(isActive ? 'all' : z.id)}
                  onMouseEnter={() => setHoveredZoneId(z.id)}
                  onMouseLeave={() => setHoveredZoneId(null)}
                >
                  <span className="zone-kpi-top">
                    <span className="zone-dot-label">
                      <i className="zone-dot" style={{ background: z.color }} />
                      <span className="zone-kpi-name">{z.shortLabel}</span>
                    </span>
                    <span className="zone-kpi-pct">{z.activityScore}%</span>
                  </span>
                  <strong className="zone-kpi-value">
                    {data.dfsUsed && z.searchVolume != null ? fmtInt(z.searchVolume) : z.newsCount}
                  </strong>
                  <span className="zone-kpi-sub" title={topTopic ? `Tema principal: ${topTopic}` : z.description}>
                    {topTopic ? topTopic : data.dfsUsed ? 'búsquedas/mes' : 'sin notas recientes'}
                  </span>
                  <span className="zone-kpi-bar">
                    <span style={{ width: `${Math.max(z.activityScore, z.newsCount > 0 ? 8 : 0)}%`, background: z.color }} />
                  </span>
                </button>
              )
            })}
          </div>

          {/* 2. Cuerpo principal en 2 columnas amplias */}
          <div className="zones-grid">
            {/* Mapa interactivo del municipio */}
            <div className="zones-map-panel">
              <div className="zones-map-head">
                <div>
                  <p className="zones-section-label" style={{ margin: 0 }}>Mapa de sectores</p>
                  <p className="zones-map-caption">
                    {hoveredZone
                      ? `${hoveredZone.label} · ${metricText(hoveredZone)}`
                      : activeZone
                        ? `Mostrando: ${activeZone.label}`
                        : 'Toca un marcador para filtrar su zona'}
                  </p>
                </div>
              </div>

              {anchors && munShape ? (
                <div className="zones-minimap" aria-label={`Mapa de zonas de ${munName}`}>
                  <svg viewBox={anchors.viewBox} role="group" aria-label={`Zonas de ${munName}`}>
                    <path d={munShape.d} className="zones-mun-outline" />
                    <line
                      x1={anchors.points.poniente.x}
                      y1={anchors.cy}
                      x2={anchors.points.oriente.x}
                      y2={anchors.cy}
                      className="zones-axis"
                    />
                    <line
                      x1={anchors.cx}
                      y1={anchors.points.norte.y}
                      x2={anchors.cx}
                      y2={anchors.points.sur.y}
                      className="zones-axis"
                    />
                    {zones.map((z) => {
                      const pt = anchors.points[z.id]
                      if (!pt) return null
                      const isActive = activeZoneId === z.id
                      const isHovered = hoveredZoneId === z.id
                      const hasActivity = z.newsCount > 0 || (z.searchVolume ?? 0) > 0
                      const scale = isActive || isHovered ? 1.18 : hasActivity ? 1 + (z.activityScore / 100) * 0.22 : 0.88
                      const r = anchors.radius * scale
                      const fs = anchors.fontSize * (isActive || isHovered ? 1.08 : 0.96)
                      return (
                        <g
                          key={z.id}
                          className={`zones-pin${isActive ? ' is-active' : ''}`}
                          role="button"
                          tabIndex={0}
                          aria-label={`${z.label}: ${metricText(z)}`}
                          aria-pressed={isActive}
                          onClick={() => setActiveZoneId(isActive ? 'all' : z.id)}
                          onMouseEnter={() => setHoveredZoneId(z.id)}
                          onMouseLeave={() => setHoveredZoneId(null)}
                          onKeyDown={(e) => {
                            if (e.key === 'Enter' || e.key === ' ') {
                              e.preventDefault()
                              setActiveZoneId(isActive ? 'all' : z.id)
                            }
                          }}
                        >
                          {(isActive || hasActivity) && (
                            <circle
                              cx={pt.x}
                              cy={pt.y}
                              r={r * 1.42}
                              style={{
                                fill: z.color,
                                fillOpacity: isActive ? 0.28 : 0.14,
                                stroke: 'none',
                              }}
                            />
                          )}
                          <circle
                            cx={pt.x}
                            cy={pt.y}
                            r={r}
                            style={{
                              fill: hasActivity ? z.color : 'var(--surface-3, #2a3142)',
                              stroke: isActive ? '#ffffff' : 'rgba(15, 23, 42, 0.85)',
                            }}
                          />
                          <text
                            x={pt.x}
                            y={pt.y}
                            dy="0.36em"
                            textAnchor="middle"
                            style={{ fontSize: `${fs.toFixed(2)}px` }}
                            className="zones-pin-label"
                          >
                            {z.id === 'centro' ? 'C' : z.shortLabel[0]}
                          </text>
                        </g>
                      )
                    })}
                  </svg>
                </div>
              ) : (
                <div className="zones-minimap zones-minimap-empty">
                  <p className="empty">Contorno no disponible para este municipio.</p>
                </div>
              )}

              <ul className="zones-legend" aria-label="Leyenda de zonas">
                {zones.map((z) => (
                  <li key={z.id}>
                    <button
                      type="button"
                      className={`zones-legend-btn${activeZoneId === z.id ? ' is-active' : ''}`}
                      onClick={() => setActiveZoneId(activeZoneId === z.id ? 'all' : z.id)}
                    >
                      <i className="zone-dot" style={{ background: z.color }} />
                      <span>{z.label}</span>
                      <span className="zones-legend-metric">{metricText(z)}</span>
                    </button>
                  </li>
                ))}
              </ul>
            </div>

            {/* Panel derecho: temas y cobertura reciente */}
            <div className="zones-content-panel">
              <div className="zones-content-head">
                <div>
                  <h3>{activeZone ? `${activeZone.label} · ${munName}` : `Actividad de las 5 zonas · ${munName}`}</h3>
                  <p className="note" style={{ margin: '3px 0 0' }}>
                    {activeZone
                      ? activeZone.description
                      : 'Haz clic en cualquier zona superior o en el mapa para aislar sus temas y noticias locales.'}
                  </p>
                </div>
                {activeZone && (
                  <button type="button" className="btn btn-sm" onClick={() => setActiveZoneId('all')}>
                    Ver todas
                  </button>
                )}
              </div>

              {allTopics.length > 0 && (
                <div className="zones-block">
                  <p className="zones-section-label">
                    Temas detectados {activeZone ? `en ${activeZone.label}` : 'en las zonas'}
                  </p>
                  <div className="zones-chips">
                    {allTopics.map((t) => (
                      <button
                        key={t.term}
                        type="button"
                        className="chip"
                        onClick={() => onAnalyze?.(t.term)}
                        title={`Mencionado en: ${t.zones.join(', ')}`}
                      >
                        {t.term}
                        <span className="zone-chip-count">{t.count}</span>
                      </button>
                    ))}
                  </div>
                </div>
              )}

              <div className="zones-block">
                <p className="zones-section-label">
                  Lo más reciente {activeZone ? `en ${activeZone.label}` : `por zonas en ${munName}`} ({allNews.length})
                </p>
                {allNews.length === 0 ? (
                  <div className="zones-empty-box">
                    <p className="empty" style={{ margin: 0 }}>
                      No hubo cobertura reciente específica para {activeZone ? activeZone.label : 'las zonas'} de {munName}.
                      Puedes pulsar <strong>«Medir volumen real (DataForSEO)»</strong> o elegir otra zona.
                    </p>
                  </div>
                ) : (
                  <ol className="zones-news-list">
                    {allNews.slice(0, 15).map((n, idx) => (
                      <li key={`${n.zoneId}-${idx}-${n.url}`} className="zone-news-item">
                        <span className="zone-tag" style={{ '--zone-color': n.zoneColor }}>
                          {n.zoneLabel}
                        </span>
                        <div className="zone-news-body">
                          <a href={n.url} target="_blank" rel="noreferrer" className="zone-news-title">
                            {n.title}
                          </a>
                          <span className="zone-news-meta">
                            {n.source && <span>{n.source}</span>}
                            {n.publishedAt && <span>{n.source ? ' · ' : ''}{timeAgo(n.publishedAt)}</span>}
                          </span>
                        </div>
                      </li>
                    ))}
                  </ol>
                )}
              </div>

              {data.neighborhoods?.length > 0 && (
                <div className="zones-block zones-neighborhoods-box">
                  <p className="zones-section-label">
                    Subzonas / colonias catalogadas en DataForSEO ({data.neighborhoods.length})
                  </p>
                  <div className="zones-chips">
                    {data.neighborhoods.map((nb) => (
                      <button
                        key={nb.id}
                        type="button"
                        className="chip"
                        onClick={() => onPickNeighborhood?.(nb)}
                        title={`${nb.locationName} (${nb.locationType})`}
                      >
                        <Icon name="pin" size={12} /> {nb.name}
                      </button>
                    ))}
                  </div>
                </div>
              )}
            </div>
          </div>
        </div>
      )}
    </Card>
  )
}
