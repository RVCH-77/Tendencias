import { useState } from 'react'
import { CATEGORIES, categoryLabel } from '../lib/categories.js'
import { estimateProfile } from '../lib/demographics.js'
import { fmtInt, fmtPct, searchesLabel, titleCase } from '../utils/format.js'
import { MOMENTUM, MOMENTUM_ORDER } from '../lib/momentum.js'
import { STATE_BY_CODE, STATES } from '../utils/geo/states.js'
import DemographicsCard from './DemographicsCard.jsx'
import Icon from './Icon.jsx'
import MexicoMap from './MexicoMap.jsx'
import Sparkline from './Sparkline.jsx'
import { Card, Help } from './ui.jsx'

const PREV_TEXT = { dia: 'las 24 horas anteriores', semana: 'la semana anterior', mes: 'el mes anterior' }
const SPAN_TEXT = { dia: 'últimas 24 horas', semana: 'últimos 7 días', mes: 'últimos 30 días' }
const HELP =
  'Sale del historial que el servidor guarda cada hora: en qué estados es tendencia cada tema en Google. Se compara el periodo con el anterior ' +
  'del mismo largo, midiendo "estados-hora" (cuántos estados lo tenían en tendencia, sumado hora por hora). La gráfica muestra ambos periodos: ' +
  'la línea punteada marca dónde empieza el actual.'

// Evolución de un tema: periodo anterior y actual, con una marca donde empieza el actual.
function Evolution({ series }) {
  const w = 260
  const h = 64
  const max = Math.max(...series, 1)
  const x = (i) => 4 + (i / (series.length - 1)) * (w - 8)
  const y = (v) => h - 4 - (v / max) * (h - 8)
  const mid = x(series.length / 2 - 0.5)
  return (
    <svg className="momentum-evo" viewBox={`0 0 ${w} ${h}`} role="img" aria-label="Evolución: periodo anterior y actual">
      <line x1={mid} x2={mid} y1={2} y2={h - 2} className="momentum-split" />
      <polyline points={series.map((v, i) => `${x(i)},${y(v)}`).join(' ')} fill="none" stroke="var(--series-1)" strokeWidth={2} strokeLinejoin="round" />
    </svg>
  )
}

/**
 * Cómo se mueven las tendencias (alcances 2.5 y 2.8): temas en crecimiento, nuevos, en su punto
 * máximo, estables, en disminución y perdiendo relevancia, con su evolución y en qué estados.
 * `state` = useAsync(fetchMovers).
 */
export default function MomentumCard({ state, period, onAnalyze, onSelectState, overrides = {} }) {
  const [tabChoice, setTab] = useState(null) // null = el primer grupo con temas
  const [picked, setPicked] = useState(null)
  const [cat, setCat] = useState('') // filtro por categoría ('' = todas)
  const data = state.data
  // La categoría la manda el servidor; una corrección hecha en esta pestaña manda sobre ella.
  const catOf = (t) => overrides[t.key] ?? t.category
  const visible = (data?.topics ?? []).filter((t) => !cat || catOf(t) === cat)
  const groups = Object.fromEntries(MOMENTUM_ORDER.map((s) => [s, visible.filter((t) => t.status === s)]))
  const shownTabs = MOMENTUM_ORDER.filter((s) => groups[s].length > 0)
  const tab = shownTabs.includes(tabChoice) ? tabChoice : (shownTabs[0] ?? 'subiendo')
  const list = groups[tab]
  const sel = list.find((t) => t.key === picked) ?? list[0]
  const maxHours = Math.max(...(sel?.states ?? []).map((s) => s.hours), 1)
  const levels = Object.fromEntries((sel?.states ?? []).map((s) => [s.code, s.hours >= maxHours / 2 ? 2 : 1]))
  const describe = (code) => {
    const hit = sel?.states.find((s) => s.code === code)
    const base = `${STATE_BY_CODE[code].name}: ${hit ? `${fmtInt(hit.hours)} h en tendencia` : 'no fue tendencia'}`
    return onSelectState ? `${base} · Clic: ver estado y sus municipios` : base
  }

  let body
  if (state.error && !data) body = <p className="empty">No se pudo cargar el historial: {state.error.message}</p>
  else if (!data) body = <p className="empty">Cargando el historial…</p>
  else if (!data.topics.length) body = <p className="empty">Aún no hay historial. Vuelve en unas horas.</p>
  else
    body = (
      <>
        {(!data.prevKnown || (data.hours && data.hours.recent < data.hours.expected * 0.8)) && (
          <p
            className="momentum-warn"
            role="status"
            title={data.hours ? `${fmtInt(data.hours.recent)} de ${fmtInt(data.hours.expected)} horas guardadas en ${SPAN_TEXT[period]}; ${fmtInt(data.hours.prev)} en ${PREV_TEXT[period]}.` : undefined}
          >
            <Icon name="info" size={14} /> Historial incompleto: datos aproximados.
          </p>
        )}
        <label className="momentum-filter">
          <span>Categoría</span>
          <select className="select select-sm" value={cat} onChange={(e) => { setCat(e.target.value); setPicked(null) }}>
            <option value="">Todas</option>
            {CATEGORIES.map((c) => (
              <option key={c.id} value={c.id}>
                {c.label}
              </option>
            ))}
          </select>
        </label>
        <div className="momentum-tabs" role="tablist" aria-label="Movimiento">
          {shownTabs.map((s) => (
            <button
              key={s}
              type="button"
              role="tab"
              aria-selected={tab === s}
              className={`momentum-tab tone-${MOMENTUM[s].tone}`}
              onClick={() => {
                setTab(s)
                setPicked(null)
              }}
              title={MOMENTUM[s].tip}
            >
              <Icon name={MOMENTUM[s].icon} size={14} /> {MOMENTUM[s].label} <span className="momentum-count">{groups[s].length}</span>
            </button>
          ))}
        </div>
        {!list.length ? (
          <p className="empty">{cat ? 'Sin temas de esta categoría.' : 'Sin temas por ahora.'}</p>
        ) : (
          <div className="momentum-body">
            <ol className="momentum-list">
              {list.map((t) => (
                <li key={t.key}>
                  <button type="button" className="momentum-row" aria-pressed={t.key === sel?.key} onClick={() => setPicked(t.key)}>
                    <span className="momentum-name">{titleCase(t.title)}</span>
                    <Sparkline values={t.series} width={80} height={24} color={MOMENTUM[t.status].tone === 'down' ? 'var(--down)' : 'var(--series-1)'} />
                    <span className="momentum-num">
                      {t.change != null ? (
                        <span className={t.change >= 0 ? 'up' : 'down'}>
                          {t.change >= 0 ? '↑' : '↓'} {fmtPct(Math.abs(t.change))}
                        </span>
                      ) : t.status === 'nuevo' ? (
                        <span className="up">Nuevo</span>
                      ) : null}
                      {t.traffic > 0 && <strong style={{ fontSize: '12px', color: 'var(--text)' }}>{searchesLabel(t.traffic)}</strong>}
                      <small>{fmtInt(t.states.length)} estados</small>
                    </span>
                  </button>
                </li>
              ))}
            </ol>
            {sel && (
              <div className="momentum-detail">
                <div className="momentum-detail-head">
                  <h3>{titleCase(sel.title)}</h3>
                  {sel.traffic > 0 && <span className="summary-cat">{searchesLabel(sel.traffic)}</span>}
                  {catOf(sel) !== 'otros' && <span className="summary-cat">{categoryLabel(catOf(sel))}</span>}
                  {onAnalyze && (
                    <button type="button" className="btn btn-sm no-print" onClick={() => onAnalyze(sel.title)}>
                      <Icon name="target" size={14} /> Analizar
                    </button>
                  )}
                </div>
                <Evolution series={sel.series} />
                <MexicoMap
                  levels={levels}
                  describe={describe}
                  onSelect={onSelectState}
                  label={`Dónde fue tendencia ${sel.title}`}
                />
                <p className="muted small">
                  {sel.states.length
                    ? `${sel.states.length} de ${STATES.length} estados: ${sel.states.slice(0, 5).map((s) => STATE_BY_CODE[s.code].name).join(', ')}${sel.states.length > 5 ? '…' : ''}`
                    : `Sin estados en ${SPAN_TEXT[period]}.`}
                </p>
                <DemographicsCard compact profile={estimateProfile({ weights: Object.fromEntries(sel.states.map((s) => [s.code, s.hours])), category: catOf(sel) })} />
                {sel.news && (
                  <a className="momentum-news" href={sel.news.url} target="_blank" rel="noreferrer">
                    {sel.news.title}
                    {sel.news.source && <span> · {sel.news.source}</span>}
                  </a>
                )}
              </div>
            )}
          </div>
        )}
      </>
    )

  return (
    <Card
      title={
        <>
          Cómo se mueven las tendencias{' '}
          <Help tip={HELP}>
            <Icon name="info" size={14} />
          </Help>
        </>
      }
      subtitle={`${SPAN_TEXT[period][0].toUpperCase()}${SPAN_TEXT[period].slice(1)} vs. ${PREV_TEXT[period]}`}
    >
      {body}
    </Card>
  )
}
