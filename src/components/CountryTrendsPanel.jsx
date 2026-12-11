import { useMemo, useRef, useState } from 'react'
import useAsync from '../hooks/useAsync.js'
import { fetchComparison } from '../api/compare.js'
import { regionFor } from '../utils/geo/countries.js'
import { fmtInt, searchesLabel, titleCase } from '../utils/format.js'
import { searchNews } from '../lib/sources/googleNews.js'
import { fetchTrendingResilient } from '../lib/sources/googleTrends.js'
import { timeAgo } from '../utils/time.js'
import { loadShape, matchRows } from './CountryRegionsCard.jsx'
import Icon from './Icon.jsx'
import { COUNTRY_BY_CODE } from './WorldMap.jsx'
import { Card } from './ui.jsx'

// Explorador completo de cualquier país:
//   1. Carga de inmediato el mapa SVG local de sus estados/provincias/comunidades (public/geo/<ISO>.json).
//   2. Consulta en 1 sola petición las tendencias del país (con respaldo automático a Google Noticias si
//      Google Trends aplica límite temporal 429).
//   3. Colorea cada estado/provincia según el interés (0–100) del tema elegido y permite hacer clic en
//      cualquier región para ver las noticias locales de ese estado/provincia.
export default function CountryTrendsPanel({ iso, fallbackTopic, onClose, onAnalyze }) {
  const countryRegion = useMemo(() => regionFor(iso), [iso])
  const name = COUNTRY_BY_CODE[iso]?.name ?? countryRegion.label
  const shape = useAsync(() => loadShape(iso), [iso])
  const trends = useAsync((signal) => fetchTrendingResilient(countryRegion, signal), [iso])

  const [selectedTopic, setSelectedTopic] = useState(null)
  const [customTopic, setCustomTopic] = useState('')
  const [query, setQuery] = useState('')
  const [selectedRegion, setSelectedRegion] = useState(null)
  const [tip, setTip] = useState(null)
  const mapRef = useRef(null)
  const regionDetailRef = useRef(null)

  const items = trends.data?.items ?? []
  const filtered = query.trim()
    ? items.filter((it) => it.title.toLowerCase().includes(query.trim().toLowerCase()))
    : items

  const activeTopic = customTopic || selectedTopic || items[0]?.title || fallbackTopic || ''

  const geo = useAsync(
    (signal) => (activeTopic ? fetchComparison({ terms: [activeTopic], geo: iso, period: '7d', bg: true }, signal) : Promise.resolve(null)),
    [iso, activeTopic],
    { enabled: Boolean(activeTopic) },
  )

  const regions = shape.data?.regions ?? []
  const rows = geo.data?.regions ?? []
  const matched = useMemo(() => matchRows(regions, rows), [regions, rows])

  const chosenRegObj = regions.find((r) => r.code === selectedRegion) ?? null
  const regionNews = useAsync(
    (signal) =>
      chosenRegObj
        ? searchNews(`${chosenRegObj.name} ${name}`, 'semana', signal, countryRegion)
        : Promise.resolve(null),
    [iso, chosenRegObj?.code],
    { enabled: Boolean(chosenRegObj) },
  )

  const maxTraffic = Math.max(...items.map((i) => i.traffic ?? 0), 1)
  const strongCount = [...matched.values()].filter((r) => (r.values?.[0] ?? 0) >= 60).length

  const fillFor = (reg) => {
    const row = matched.get(reg.code)
    const val = row?.values?.[0] ?? 0
    if (!val) return undefined
    return `color-mix(in srgb, var(--series-1) ${Math.round(32 + 68 * Math.sqrt(val / 100))}%, var(--map-none))`
  }

  const describe = (reg) => {
    const row = matched.get(reg.code)
    const val = row?.values?.[0] ?? 0
    const baseText = activeTopic
      ? val > 0
        ? `${reg.name}: interés ${val} de 100 para «${titleCase(activeTopic)}»`
        : `${reg.name}: sin datos suficientes para «${titleCase(activeTopic)}»`
      : reg.name
    return `${baseText} · Clic para explorar ${reg.name}`
  }

  const show = (text, e) => {
    if (!mapRef.current) return
    const r = mapRef.current.getBoundingClientRect()
    setTip({ text, x: e.clientX - r.left, y: e.clientY - r.top })
  }

  const pickRegion = (regCode) => {
    setSelectedRegion(regCode)
    requestAnimationFrame(() => regionDetailRef.current?.scrollIntoView({ behavior: 'smooth', block: 'nearest' }))
  }

  return (
    <>
      <section className="kpi-row" aria-label={`Resumen de ${name}`} style={{ marginTop: '1.5rem' }}>
        <div className="kpi-tile">
          <span className="kpi-label">Tema #1 en {name}</span>
          {trends.loading && !trends.data ? (
            <span className="kpi-loading" />
          ) : (
            <span className="kpi-value">{items[0] ? titleCase(items[0].title) : activeTopic ? titleCase(activeTopic) : '—'}</span>
          )}
          <span className="kpi-sub">
            {trends.data?.fallback === 'gnews' ? 'Vía Google Noticias del país' : 'Tendencias actuales del país'}
          </span>
        </div>
        <div className="kpi-tile">
          <span className="kpi-label">Temas en tendencia</span>
          <span className="kpi-value">{trends.loading && !trends.data ? '…' : items.length}</span>
          <span className="kpi-sub">detectados hoy en {name}</span>
        </div>
        <div className="kpi-tile">
          <span className="kpi-label">Estados / Regiones</span>
          <span className="kpi-value">{shape.data ? regions.length : '…'}</span>
          <span className="kpi-sub">subdivisiones en el mapa de {name}</span>
        </div>
        <div className="kpi-tile">
          <span className="kpi-label">Regiones con interés</span>
          <span className="kpi-value">{geo.loading && !geo.data ? '…' : rows.length}</span>
          <span className="kpi-sub">
            {rows[0] ? `Lidera: ${rows[0].name} (${fmtInt(rows[0].values[0])}/100)` : 'Selecciona un tema para comparar'}
          </span>
        </div>
      </section>

      <section className="card trends-map" style={{ marginTop: '1rem' }}>
        <div className="trends-col">
          <div className="block-head" style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8 }}>
            <h2>Lo más buscado en {name} {filtered.length > 0 && <small className="muted" style={{ fontWeight: 500 }}>({filtered.length})</small>}</h2>
            {onClose && (
              <button type="button" className="btn btn-sm" onClick={onClose}>
                🌐 Ver todos los países
              </button>
            )}
          </div>

          <form
            onSubmit={(e) => {
              e.preventDefault()
              if (query.trim()) setCustomTopic(query.trim())
            }}
            style={{ display: 'flex', gap: 6 }}
          >
            <input
              className="input"
              type="search"
              placeholder={`Filtrar o escribir tema para ${name}…`}
              value={query}
              onChange={(e) => {
                setQuery(e.target.value)
                if (!e.target.value.trim()) setCustomTopic('')
              }}
              aria-label={`Buscar un tema en ${name}`}
            />
            {query.trim() && (
              <button type="submit" className="btn btn-sm" title="Pintar este término en el mapa">
                Pintar
              </button>
            )}
          </form>

          {trends.loading && !trends.data ? (
            <div className="skeleton">
              {[80, 70, 60, 50, 40].map((w) => (
                <div key={w} className="skeleton-row">
                  <span style={{ width: `${w}%` }} />
                </div>
              ))}
            </div>
          ) : filtered.length ? (
            <ol className="topic-rank" style={{ maxHeight: 540, overflowY: 'auto', paddingRight: 4 }}>
              {filtered.map((t, i) => {
                const isActive = !customTopic && t.title === activeTopic
                const pct = t.traffic ? Math.max(8, Math.round((t.traffic / maxTraffic) * 100)) : Math.max(12, 100 - i * 3)
                return (
                  <li key={t.title}>
                    <button
                      type="button"
                      className="topic-rank-row"
                      aria-pressed={isActive}
                      onClick={() => {
                        setCustomTopic('')
                        setSelectedTopic(t.title)
                      }}
                    >
                      <span className="topic-rank-num">{query.trim() ? '·' : i + 1}</span>
                      <span className="topic-rank-main">
                        <span className="topic-rank-title">{titleCase(t.title)}</span>
                        <span className="topic-rank-bar" aria-hidden="true">
                          <span style={{ width: `${pct}%` }} />
                        </span>
                      </span>
                      <span className="topic-rank-count">{t.traffic ? searchesLabel(t.traffic) : 'Tendencia'}</span>
                    </button>
                  </li>
                )
              })}
            </ol>
          ) : query.trim() ? (
            <p className="empty">
              Pulsa <strong>Pintar</strong> para consultar «{query.trim()}» en las regiones de {name}.
            </p>
          ) : (
            <p className="empty">Escribe cualquier tema arriba y pulsa Pintar para ver su interés por región en {name}.</p>
          )}
        </div>

        <div className="map-col">
          <div className="block-head">
            <h2>{activeTopic ? <>¿Dónde se busca «{titleCase(activeTopic)}» en {name}?</> : `Mapa de regiones de ${name}`}</h2>
            <p>
              {geo.loading && !geo.data
                ? `Consultando interés por estado / provincia de ${name}…`
                : rows.length > 0
                  ? `Con interés en ${rows.length} regiones${strongCount ? ` · interés alto en ${strongCount}` : ''}. Haz clic en cualquier región para explorarla.`
                  : `Haz clic en cualquier estado o región de ${name} para ver sus noticias locales.`}
            </p>
          </div>

          {geo.error && (
            <div className="page-actions" style={{ marginBottom: 8 }}>
              <p className="note" style={{ margin: 0 }}>
                Google Trends está limitando temporalmente el desglose numérico; el mapa interactivo de {name} sigue activo.
              </p>
              <button type="button" className="btn btn-sm" onClick={geo.reload}>
                Reintentar
              </button>
            </div>
          )}

          {shape.error ? (
            <p className="empty">No se encontró la cartografía regional de {name}.</p>
          ) : !shape.data ? (
            <p className="empty">Cargando mapa de {name}…</p>
          ) : (
            <div className="mx-map world-map" ref={mapRef} onPointerLeave={() => setTip(null)} style={{ maxWidth: 640 }}>
              <svg viewBox={shape.data.viewBox} role="group" aria-label={`Mapa de regiones de ${name}`} style={{ width: '100%', height: 'auto', display: 'block' }}>
                {regions.map((reg) => {
                  const desc = describe(reg)
                  const fill = fillFor(reg)
                  const isSel = reg.code === selectedRegion
                  return (
                    <path
                      key={reg.code + reg.name}
                      d={reg.d}
                      className={`mx-state mx-l0${isSel ? ' mx-selected' : ''}`}
                      style={{
                        fill,
                        strokeWidth: isSel ? 1.6 : 0.8,
                        stroke: isSel ? 'var(--text)' : undefined,
                        cursor: 'pointer',
                      }}
                      role="button"
                      tabIndex={0}
                      aria-label={desc}
                      aria-pressed={isSel}
                      onPointerMove={(e) => e.pointerType === 'mouse' && show(desc, e)}
                      onClick={() => pickRegion(reg.code)}
                      onKeyDown={(e) => (e.key === 'Enter' || e.key === ' ') && pickRegion(reg.code)}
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
          )}

          <ul className="map-legend" aria-label="Leyenda">
            <li>
              <i style={{ background: 'var(--series-1)' }} /> Interés alto (60–100)
            </li>
            <li>
              <i style={{ background: 'color-mix(in srgb, var(--series-1) 45%, var(--map-none))' }} /> Interés moderado (1–59)
            </li>
            <li>
              <i className="mx-l0" /> Sin datos suficientes
            </li>
          </ul>

          {rows.length > 0 && (
            <details className="map-text">
              <summary>Ver ranking de estados / regiones de {name} ({rows.length})</summary>
              <div style={{ maxHeight: 220, overflowY: 'auto', marginTop: 8 }}>
                <ol className="compare-states" style={{ margin: 0 }}>
                  {rows.map((r) => (
                    <li key={r.code} style={{ display: 'flex', justifyContent: 'space-between', padding: '3px 0' }}>
                      <span>{r.name}</span>
                      <strong>{fmtInt(r.values[0])} / 100</strong>
                    </li>
                  ))}
                </ol>
              </div>
            </details>
          )}
        </div>
      </section>

      {/* Explorador del estado / provincia elegido en el mapa */}
      {chosenRegObj && (
        <div ref={regionDetailRef} style={{ marginTop: '1.5rem', scrollMarginTop: 80 }}>
          <Card
            title={`Explora una región · ${chosenRegObj.name} (${name})`}
            subtitle={`Noticias y temas recientes en ${chosenRegObj.name}`}
            actions={
              <div style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
                <select
                  className="select select-sm"
                  value={selectedRegion}
                  onChange={(e) => setSelectedRegion(e.target.value)}
                  aria-label="Cambiar región"
                >
                  {regions.map((r) => (
                    <option key={r.code + r.name} value={r.code}>
                      {r.name}
                    </option>
                  ))}
                </select>
                <button type="button" className="btn btn-sm" onClick={() => setSelectedRegion(null)}>
                  Cerrar
                </button>
              </div>
            }
          >
            {regionNews.loading && !regionNews.data ? (
              <p className="empty">Consultando noticias locales de {chosenRegObj.name}…</p>
            ) : regionNews.error ? (
              <p className="empty">No se pudieron obtener las notas locales ({regionNews.error.message}).</p>
            ) : regionNews.data?.items?.length ? (
              <ol className="trend-list">
                {regionNews.data.items.slice(0, 30).map((it, i) => (
                  <li key={it.url || i} className="trend-row">
                    <span className="trend-rank">{i + 1}</span>
                    <div className="trend-main">
                      <p className="trend-title">
                        <a href={it.url} target="_blank" rel="noreferrer">
                          <strong>{it.title}</strong>
                        </a>
                      </p>
                      <p className="trend-why">
                        <span>{it.outlet}</span>
                        <span> · {timeAgo(it.published)}</span>
                      </p>
                    </div>
                    {onAnalyze && (
                      <div className="trend-side">
                        <button type="button" className="icon-btn" onClick={() => onAnalyze(it.title)} title="Analizar este tema">
                          <Icon name="target" size={15} />
                        </button>
                      </div>
                    )}
                  </li>
                ))}
              </ol>
            ) : (
              <p className="empty">No se encontraron notas recientes específicas para {chosenRegObj.name}.</p>
            )}
          </Card>
        </div>
      )}

      {/* Noticias de las tendencias nacionales del país */}
      {items.length > 0 && (
        <section className="card" style={{ marginTop: '1.5rem' }}>
          <div className="block-head">
            <h2>Contexto y cobertura en {name}</h2>
            <p>
              {trends.data?.fallback === 'gnews'
                ? `Principales titulares reportados por los medios en ${name} (Google Noticias).`
                : `Notas periodísticas asociadas a lo más buscado en ${name}.`}
            </p>
          </div>
          <ol className="trend-list">
            {items.map((it, i) => (
              <li key={it.title} className="trend-row">
                <span className="trend-rank">{i + 1}</span>
                <div className="trend-main">
                  <p className="trend-title">
                    <strong>{titleCase(it.title)}</strong>
                  </p>
                  <p className="trend-why">
                    {it.news?.[0] ? (
                      <>
                        <a href={it.news[0].url} target="_blank" rel="noreferrer">
                          {it.news[0].title}
                        </a>
                        <span> · {it.news[0].source}</span>
                      </>
                    ) : (
                      <a href={it.url} target="_blank" rel="noreferrer">
                        Ver cobertura en medios
                      </a>
                    )}
                    {it.started && <span> · {timeAgo(it.started)}</span>}
                  </p>
                </div>
                <div className="trend-side">
                  {it.traffic != null && (
                    <>
                      <span className="trend-searches">{searchesLabel(it.traffic)}</span>
                      <span className="trend-searches-label">búsquedas</span>
                    </>
                  )}
                  {onAnalyze && (
                    <span className="trend-actions">
                      <button type="button" className="icon-btn" onClick={() => onAnalyze(it.title)} title="Analizar a fondo">
                        <Icon name="target" size={15} />
                      </button>
                    </span>
                  )}
                </div>
              </li>
            ))}
          </ol>
        </section>
      )}
    </>
  )
}
