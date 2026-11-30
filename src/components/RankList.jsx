import { useState } from 'react'
import Icon from './Icon.jsx'

/**
 * Lista numerada con barra de magnitud por fila.
 * items: [{ key, title, href?, meta?, value?, valueLabel?, thumb? }]
 * onAnalyze(title): si se pasa, cada fila muestra un botón para analizar ese tema.
 * barHint: qué significa la barra (se muestra al pasar el mouse).
 */
export default function RankList({ items, limit = Infinity, onAnalyze, showBars = true, barHint }) {
  const [expanded, setExpanded] = useState(false)
  if (!items.length) return <p className="empty">Sin resultados por ahora.</p>
  const max = Math.max(...items.map((it) => it.value ?? 0), 0)
  const shown = expanded ? items : items.slice(0, limit)
  return (
    <>
      <ol className="rank-list">
        {shown.map((it, i) => (
          <li key={it.key ?? it.title} className="rank-row">
            <span className="rank-num">{i + 1}</span>
            {it.thumb && <img className="rank-thumb" src={it.thumb} alt="" loading="lazy" referrerPolicy="no-referrer" />}
            <div className="rank-main">
              {it.href ? (
                <a className="rank-title" href={it.href} target="_blank" rel="noreferrer" title={it.title}>
                  {it.title}
                </a>
              ) : (
                <span className="rank-title" title={it.title}>
                  {it.title}
                </span>
              )}
              {it.meta && <div className="rank-meta">{it.meta}</div>}
              {showBars && max > 0 && (
                <div className="rank-bar" aria-hidden="true" title={barHint}>
                  <span style={{ width: `${Math.max(2, ((it.value ?? 0) / max) * 100)}%` }} />
                </div>
              )}
            </div>
            {it.valueLabel != null && <span className="rank-value">{it.valueLabel}</span>}
            {onAnalyze && (
              <button className="icon-btn rank-analyze" type="button" onClick={() => onAnalyze(it.topic ?? it.title)} title="Analizar este tema" aria-label={`Analizar ${it.title}`}>
                <Icon name="target" size={15} />
              </button>
            )}
          </li>
        ))}
      </ol>
      {items.length > limit && (
        <button className="more-btn" type="button" onClick={() => setExpanded((e) => !e)}>
          {expanded ? 'Ver menos' : `Ver ${items.length - limit} más`}
        </button>
      )}
    </>
  )
}
