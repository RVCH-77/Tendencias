import { useEffect, useMemo, useRef, useState } from 'react'
import { fetchMetaAds, metaAdLibraryUrl } from '../api/meta.js'
import useKeywordVolumes from '../hooks/useKeywordVolumes.js'
import { categoryLabel } from '../lib/categories.js'
import { SOURCES } from '../lib/sources/index.js'
import { STATUS } from '../lib/summary.js'
import { searchesLabel } from '../utils/format.js'
import { safeUrl } from '../utils/safeUrl.js'
import { timeAgo } from '../utils/time.js'
import Icon, { SourceDot } from './Icon.jsx'
import { Segmented, Tip } from './ui.jsx'

const capitalize = (w) => w.charAt(0).toUpperCase() + w.slice(1)

const SORT_OPTIONS = [
  { value: 'relevancia', label: 'Relevancia' },
  { value: 'busquedas', label: 'Más buscados' },
]

function TopicSourcesDrawer({ topic, effectiveSources, matches, volumeLabel, country, metaCacheRef }) {
  const cacheKey = `${country}|${topic}`
  const [metaState, setMetaState] = useState(() => {
    const cached = metaCacheRef.current.get(cacheKey)
    return cached ? { loading: false, data: cached, error: null } : { loading: true, data: null, error: null }
  })

  useEffect(() => {
    const cached = metaCacheRef.current.get(cacheKey)
    if (cached) {
      setMetaState({ loading: false, data: cached, error: null })
      return
    }
    const controller = new AbortController()
    setMetaState({ loading: true, data: null, error: null })
    fetchMetaAds({ query: topic, country, limit: 6 }, controller.signal)
      .then((data) => {
        if (controller.signal.aborted) return
        metaCacheRef.current.set(cacheKey, data)
        setMetaState({ loading: false, data, error: null })
      })
      .catch((err) => {
        if (controller.signal.aborted) return
        setMetaState({ loading: false, data: null, error: err?.message || 'No se pudo consultar Meta Ad Library' })
      })
    return () => controller.abort()
  }, [cacheKey, topic, country, metaCacheRef])

  const adLibHref = safeUrl(metaState.data?.libraryUrl) || safeUrl(metaAdLibraryUrl(topic, country))

  return (
    <div className="summary-drawer" role="region" aria-label={`Fuentes de ${topic}`}>
      <div className="summary-drawer-head">
        <span>Desglose por fuente ({effectiveSources.length})</span>
      </div>
      <div className="summary-drawer-list">
        {effectiveSources.map((srcId) => {
          const src = SOURCES[srcId]
          if (!src) return null

          if (srcId === 'dataforseo') {
            return (
              <div key={srcId} className="summary-drawer-item">
                <div className="summary-drawer-src">
                  <SourceDot id={srcId} />
                  <strong>{src.name}</strong>
                </div>
                <div className="summary-drawer-evidence">
                  <span className="summary-drawer-val">{volumeLabel}</span>
                  <span className="muted"> · Volumen mensual promedio en Google Ads (México)</span>
                </div>
              </div>
            )
          }

          const items = matches?.[srcId] ?? []
          const fallbackUrl = safeUrl(src.home)
          return (
            <div key={srcId} className="summary-drawer-item">
              <div className="summary-drawer-src">
                <SourceDot id={srcId} />
                <strong>{src.name}</strong>
              </div>
              {items.length > 0 ? (
                <ul className="summary-drawer-hits">
                  {items.map((it, idx) => {
                    const href = safeUrl(it.url)
                    return (
                      <li key={`${it.label}-${idx}`}>
                        {href ? (
                          <a href={href} target="_blank" rel="noreferrer">
                            {it.label}
                          </a>
                        ) : (
                          <span>{it.label}</span>
                        )}
                        {it.meta && <small className="muted"> · {it.meta}</small>}
                      </li>
                    )
                  })}
                </ul>
              ) : (
                <div className="summary-drawer-evidence">
                  <span className="muted">Coincidencia detectada en esta fuente</span>
                  {fallbackUrl && (
                    <>
                      {' · '}
                      <a href={fallbackUrl} target="_blank" rel="noreferrer">
                        Abrir fuente <Icon name="external" size={11} />
                      </a>
                    </>
                  )}
                </div>
              )}
            </div>
          )
        })}
      </div>

      <div className="summary-meta-box">
        <div className="summary-meta-head">
          <span className="summary-drawer-src">
            <SourceDot id="meta" />
            <strong>Meta Ad Library ({country})</strong>
          </span>
          {adLibHref && (
            <a href={adLibHref} target="_blank" rel="noreferrer" className="summary-meta-link">
              Ver en Meta Ad Library <Icon name="external" size={12} />
            </a>
          )}
        </div>
        {metaState.loading ? (
          <p className="muted">Consultando anuncios activos en Facebook e Instagram…</p>
        ) : metaState.error ? (
          <p className="muted">{metaState.error}. Puedes explorar los anuncios directamente en Meta Ad Library.</p>
        ) : metaState.data?.configured ? (
          metaState.data.items.length > 0 ? (
            <ul className="summary-meta-ads">
              {metaState.data.items.map((ad, idx) => {
                const adHref = safeUrl(ad.url)
                return (
                  <li key={ad.id || idx}>
                    <div className="summary-meta-ad-top">
                      <strong>{ad.pageName}</strong>
                      {ad.platforms?.length > 0 && <span className="muted">{ad.platforms.join(', ')}</span>}
                      {adHref && (
                        <a href={adHref} target="_blank" rel="noreferrer">
                          Ver anuncio <Icon name="external" size={11} />
                        </a>
                      )}
                    </div>
                    {ad.text && <p>{ad.text}</p>}
                  </li>
                )
              })}
            </ul>
          ) : (
            <p className="muted">No se encontraron anuncios activos recientes para este tema en {country}.</p>
          )
        ) : (
          <p className="muted">
            API de anuncios activa al configurar <code>META_ACCESS_TOKEN</code> en <code>.env</code> ($0/mes). Mientras tanto puedes abrir la biblioteca pública con el enlace de la derecha.
          </p>
        )}
      </div>
    </div>
  )
}

/**
 * Principales tendencias del periodo (hasta 30 o todas las detectadas): el tema, su estado
 * (subiendo, nuevo…), las fuentes visibles con desglose desplegable y el titular que explica qué pasó.
 */
export default function TrendSummary({
  title,
  topics,
  headlines,
  sourceMatches = {},
  country = 'MX',
  period = 'dia',
  others = [],
  loading,
  onAnalyze,
  categoryInfo,
  withVolume = false,
}) {
  const trafficSuffix = period === 'dia' ? 'hoy' : period === 'semana' ? 'esta sem.' : 'este mes'
  const [viewLimit, setViewLimit] = useState(30)
  const [sortBy, setSortBy] = useState('relevancia')
  const [expandedTopic, setExpandedTopic] = useState(null)
  const metaCacheRef = useRef(new Map())

  // Volumen mensual real (Google Ads vía DataForSEO) de los primeros 40 temas; estable ante cambios de filtro/orden.
  const volTexts = useMemo(() => topics.slice(0, 40).map((t) => t.topic), [topics])
  const vols = useKeywordVolumes(volTexts, { enabled: withVolume })

  const sortedTopics = useMemo(() => {
    if (sortBy !== 'busquedas') return topics
    return [...topics].sort((a, b) => {
      const aMax = Math.max(vols.get(a.topic) ?? 0, a.traffic ?? 0)
      const bMax = Math.max(vols.get(b.topic) ?? 0, b.traffic ?? 0)
      if (bMax !== aMax) return bMax - aMax
      const aSum = (vols.get(a.topic) ?? 0) + (a.traffic ?? 0)
      const bSum = (vols.get(b.topic) ?? 0) + (b.traffic ?? 0)
      if (bSum !== aSum) return bSum - aSum
      return (b.score ?? 0) - (a.score ?? 0)
    })
  }, [topics, sortBy, vols])

  const shown = viewLimit === 'all' ? sortedTopics : sortedTopics.slice(0, viewLimit)

  return (
    <section className="summary-card">
      <div className="summary-head" style={{ flexWrap: 'wrap', gap: 10 }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 8, flex: 1, minWidth: 220 }}>
          <Icon name="trending" size={20} />
          <h2>
            {title} {topics.length > 0 && <small className="muted" style={{ fontWeight: 500 }}>({shown.length})</small>}
          </h2>
          <Tip
            className="hint"
            label="Cómo se eligen"
            tip="Se reúnen los temas con presencia en Google Tendencias, Noticias, Meta (Facebook/Instagram), Redes sociales, Compras, Apple, YouTube y DataForSEO. Usa Relevancia para cruce entre fuentes o Más buscados para ordenar por volumen."
          >
            <Icon name="info" size={15} />
          </Tip>
        </div>
        <div className="summary-controls">
          {topics.length > 1 && <Segmented options={SORT_OPTIONS} value={sortBy} onChange={setSortBy} />}
          {topics.length > 10 && (
            <Segmented
              options={[
                { value: 10, label: 'Top 10' },
                { value: 30, label: `Top ${Math.min(30, topics.length)}` },
                ...(topics.length > 30 ? [{ value: 'all', label: `Todas (${topics.length})` }] : []),
              ]}
              value={viewLimit}
              onChange={setViewLimit}
            />
          )}
        </div>
      </div>

      {!topics.length ? (
        <p className="empty">{loading ? 'Reuniendo las fuentes…' : 'Todavía no hay temas suficientes en las fuentes.'}</p>
      ) : (
        <ol className="summary-list" style={shown.length > 12 ? { maxHeight: 620, overflowY: 'auto', paddingRight: 6 } : undefined}>
          {shown.map((t, i) => {
            const status = STATUS[t.status]
            const news = headlines?.[t.topic]
            const volNum = vols.get(t.topic)
            const volLabel = vols.label(t.topic)
            const effectiveSources = volNum > 0 && !t.sources.includes('dataforseo') ? [...t.sources, 'dataforseo'] : t.sources
            const visibleTags = effectiveSources.slice(0, 3)
            const extraCount = effectiveSources.length - visibleTags.length
            const isOpen = expandedTopic === t.topic

            return (
              <li key={t.topic} className="summary-item">
                <div className="summary-row">
                  <span className="summary-rank">{i + 1}</span>
                  <div className="summary-main">
                    <div className="summary-topic">
                      <button type="button" className="summary-name" onClick={() => onAnalyze(t.topic)} disabled={!onAnalyze} title={onAnalyze ? 'Analizar este tema' : undefined}>
                        {capitalize(t.topic)}
                      </button>
                      <span className={`badge status status-${t.status}`}>
                        <Icon name={status.icon} size={12} /> {status.label}
                      </span>
                      {categoryInfo && categoryInfo(t).category !== 'otros' && <span className="summary-cat">{categoryLabel(categoryInfo(t).category)}</span>}
                    </div>
                    {news ? (
                      <a className="summary-why" href={safeUrl(news.url) || undefined} target="_blank" rel="noreferrer" title={news.title}>
                        {news.title}
                        <span>{news.outlet ? ` · ${news.outlet}` : ''}{news.published ? ` · ${timeAgo(news.published)}` : ''}</span>
                      </a>
                    ) : (
                      <span className="summary-why muted">{headlines ? 'Tendencia detectada en las fuentes del país.' : 'Buscando contexto…'}</span>
                    )}
                  </div>
                  <div className="summary-sources">
                    {(t.traffic > 0 || t.statesCount > 0 || volLabel) && (
                      <span className="summary-vols">
                        {t.traffic > 0 ? (
                          <strong
                            title={
                              t.statesCount > 0
                                ? `Búsquedas aproximadas en Google Tendencias · presente en ${t.statesCount} estados`
                                : 'Búsquedas aproximadas en Google Tendencias'
                            }
                          >
                            {searchesLabel(t.traffic)} {trafficSuffix}
                          </strong>
                        ) : t.statesCount > 0 ? (
                          <strong title="Presente en tendencias estatales de México">{t.statesCount} estados</strong>
                        ) : null}
                        {volLabel && (
                          <span
                            title={
                              volLabel === '< 10 /mes'
                                ? 'Volumen mensual histórico en Google Ads (DataForSEO). En temas nuevos del día o frases muy específicas suele ser < 10 /mes.'
                                : 'Volumen mensual de búsquedas (Google Ads vía DataForSEO)'
                            }
                          >
                            {volLabel}
                          </span>
                        )}
                      </span>
                    )}
                    <div className="summary-source-tags" title={effectiveSources.map((s) => SOURCES[s]?.name ?? s).join(' · ')}>
                      {visibleTags.map((s) => (
                        <span key={s} className="summary-source-tag">
                          <SourceDot id={s} />
                          <span>{SOURCES[s]?.short ?? s}</span>
                        </span>
                      ))}
                      {extraCount > 0 && <span className="summary-source-more">+{extraCount}</span>}
                    </div>
                    <button
                      type="button"
                      className="summary-sources-btn"
                      aria-expanded={isOpen}
                      onClick={() => setExpandedTopic((cur) => (cur === t.topic ? null : t.topic))}
                      title="Ver detalle de todas las fuentes y Meta Ad Library"
                    >
                      <span>
                        {effectiveSources.length} {effectiveSources.length === 1 ? 'fuente' : 'fuentes'}
                      </span>
                      <Icon name="chevron-right" size={13} className="summary-chevron" />
                    </button>
                  </div>
                </div>
                {isOpen && (
                  <TopicSourcesDrawer
                    topic={t.topic}
                    effectiveSources={effectiveSources}
                    matches={sourceMatches[t.topic]}
                    volumeLabel={volLabel}
                    country={country}
                    metaCacheRef={metaCacheRef}
                  />
                )}
              </li>
            )
          })}
        </ol>
      )}

      {others.length > 0 && (
        <div className="summary-others">
          <span>También coinciden:</span>
          {others.map((o) => (
            <button key={o.word} type="button" className="chip" onClick={() => onAnalyze(o.word)} disabled={!onAnalyze} title={o.sources.map((s) => SOURCES[s]?.name ?? s).join(' · ')}>
              {capitalize(o.word)}
            </button>
          ))}
        </div>
      )}
    </section>
  )
}
