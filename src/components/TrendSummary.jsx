import { useState } from 'react'
import { categoryLabel } from '../lib/categories.js'
import { SOURCES } from '../lib/sources/index.js'
import { STATUS } from '../lib/summary.js'
import { timeAgo } from '../utils/time.js'
import Icon, { SourceDot } from './Icon.jsx'
import { Segmented, Tip } from './ui.jsx'

const capitalize = (w) => w.charAt(0).toUpperCase() + w.slice(1)

/**
 * Principales tendencias del periodo (hasta 30 o todas las detectadas): el tema, su estado
 * (subiendo, nuevo…), en qué fuentes aparece y el titular que explica qué pasó.
 */
export default function TrendSummary({ title, topics, headlines, others = [], loading, onAnalyze, categoryInfo }) {
  const [viewLimit, setViewLimit] = useState(30)
  const shown = viewLimit === 'all' ? topics : topics.slice(0, viewLimit)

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
            tip="Se reúnen los temas con más presencia entre fuentes y señales de crecimiento (búsquedas disparadas en Google, titulares principales del país y redes sociales)."
          >
            <Icon name="info" size={15} />
          </Tip>
        </div>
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

      {!topics.length ? (
        <p className="empty">{loading ? 'Reuniendo las fuentes…' : 'Todavía no hay temas suficientes en las fuentes.'}</p>
      ) : (
        <ol className="summary-list" style={shown.length > 12 ? { maxHeight: 620, overflowY: 'auto', paddingRight: 6 } : undefined}>
          {shown.map((t, i) => {
            const status = STATUS[t.status]
            const news = headlines?.[t.topic]
            return (
              <li key={t.topic} className="summary-row">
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
                    <a className="summary-why" href={news.url} target="_blank" rel="noreferrer" title={news.title}>
                      {news.title}
                      <span>{news.outlet ? ` · ${news.outlet}` : ''}{news.published ? ` · ${timeAgo(news.published)}` : ''}</span>
                    </a>
                  ) : (
                    <span className="summary-why muted">{headlines ? 'Tendencia detectada en las fuentes del país.' : 'Buscando contexto…'}</span>
                  )}
                </div>
                <div className="summary-sources" title={t.sources.map((s) => SOURCES[s].name).join(' · ')}>
                  <span className="summary-dots">
                    {t.sources.map((s) => (
                      <SourceDot key={s} id={s} />
                    ))}
                  </span>
                  <span>
                    {t.sources.length} {t.sources.length === 1 ? 'fuente' : 'fuentes'}
                  </span>
                </div>
              </li>
            )
          })}
        </ol>
      )}

      {others.length > 0 && (
        <div className="summary-others">
          <span>También coinciden:</span>
          {others.map((o) => (
            <button key={o.word} type="button" className="chip" onClick={() => onAnalyze(o.word)} disabled={!onAnalyze} title={o.sources.map((s) => SOURCES[s].name).join(' · ')}>
              {capitalize(o.word)}
            </button>
          ))}
        </div>
      )}
    </section>
  )
}
