import { useMemo, useState } from 'react'
import CategoryBadge from '../components/CategoryBadge.jsx'
import DemographicsCard, { PROFILE_HEADER, profileRows } from '../components/DemographicsCard.jsx'
import ExportButtons from '../components/ExportButtons.jsx'
import Icon from '../components/Icon.jsx'
import MexicoMap from '../components/MexicoMap.jsx'
import PageHeader, { PeriodSelect } from '../components/PageHeader.jsx'
import Sparkline from '../components/Sparkline.jsx'
import TrendChart from '../components/TrendChart.jsx'
import { Card, Delta, Segmented, Tip } from '../components/ui.jsx'
import useAsync from '../hooks/useAsync.js'
import { CATEGORY_BY_ID, categoryLabel } from '../lib/categories.js'
import { fetchCategoriesHistory } from '../api/categoryApi.js'
import { AGE_GROUPS, estimateProfile } from '../lib/demographics.js'
import { pointDate } from '../api/compare.js'
import { fmtInt, fmtPct, titleCase } from '../utils/format.js'
import { MOMENTUM } from '../lib/momentum.js'
import { periodInfo } from '../utils/periods.js'
import { STATE_BY_CODE, STATES } from '../utils/geo/states.js'
import { fileSlug } from '../features/reports/xlsx.js'

// Categorías (alcances 2.3 y 2.7): las tendencias de Google en los 32 estados (historial que el
// servidor guarda cada hora), agrupadas por categoría. Se comparan entre sí en el tiempo, contra
// el periodo anterior y por estado; de cada una se ven sus temas y su movimiento.

const COLORS = [
  'var(--series-1)',
  'var(--series-2)',
  'var(--series-3)',
  'var(--series-4)',
  'var(--series-5)',
  'var(--series-6)',
  'var(--series-7)',
  'var(--series-8)',
  '#a855f7',
  '#22d3ee',
  '#84cc16',
  '#fb923c',
  '#e879f9',
  '#facc15',
  '#34d399',
  '#60a5fa',
  '#f43f5e',
]
const PREV_TEXT = { dia: 'las 24 horas anteriores', semana: 'la semana anterior', mes: 'el mes anterior' }
const HELP =
  'Cada tema que fue tendencia en Google (en algún estado) se clasifica en una categoría por palabras clave; quien tiene permiso puede corregirla. ' +
  'La presencia se mide en "estados-hora": cuántos estados tenían el tema en tendencia, sumado hora por hora. La participación es la parte ' +
  'de toda la presencia del periodo que le toca a la categoría.'
const MODES = [
  { value: 'share', label: 'Participación %' },
  { value: 'abs', label: 'Estados-hora' },
]

const share = (part, whole) => (whole > 0 ? part / whole : null)

function Kpi({ label, value, sub }) {
  return (
    <div className="kpi kpi-plain">
      <div className="kpi-label">{label}</div>
      <div className="kpi-value">{value}</div>
      {sub && <div className="kpi-sub">{sub}</div>}
    </div>
  )
}

export default function CategoriesView({ period, setPeriod, canEdit, onAnalyze }) {
  const p = periodInfo(period)
  const state = useAsync((signal) => fetchCategoriesHistory(period, signal), [period])
  const data = state.data
  const [picked, setPicked] = useState(null) // categorías elegidas para la gráfica (null = las 4 primeras)
  const [focus, setFocus] = useState(null) // categoría que se explora
  const [mode, setMode] = useState('share')

  const cats = useMemo(() => (data?.categories ?? []).filter((c) => c.recent > 0 || c.prev > 0), [data])
  const total = data?.total
  const chosen = (picked ?? cats.slice(0, 4).map((c) => c.id)).filter((id) => cats.some((c) => c.id === id))
  const current = cats.find((c) => c.id === focus) ?? cats[0]

  // Gráfica: una línea por categoría elegida, en ambos periodos; se sombrea el actual.
  const rows = useMemo(() => {
    if (!data?.buckets?.length) return []
    return data.buckets.map((at, i) => {
      const row = { date: pointDate(at, data.step) }
      for (const id of chosen) {
        const c = cats.find((x) => x.id === id)
        const v = c?.series[i] ?? 0
        row[id] = mode === 'share' ? (total.series[i] > 0 ? (v / total.series[i]) * 100 : null) : v
      }
      return row
    })
  }, [data, chosen.join(','), mode]) // eslint-disable-line react-hooks/exhaustive-deps
  const colorFor = (i) => COLORS[i % COLORS.length]
  const series = chosen.map((id, i) => ({ key: id, label: categoryLabel(id), color: colorFor(i) }))
  const toggle = (id) => {
    const list = chosen.includes(id) ? chosen.filter((x) => x !== id) : [...chosen, id]
    setPicked(list)
  }

  // KPIs
  const top = cats[0]
  const withChange = cats.filter((c) => c.change != null && c.recent + c.prev >= 10)
  const rising = [...withChange].sort((a, b) => b.change - a.change)[0]
  const falling = [...withChange].sort((a, b) => a.change - b.change)[0]
  const topicTotal = cats.reduce((n, c) => n + c.topicCount, 0)
  const others = cats.find((c) => c.id === 'otros')

  // Mapa de la categoría explorada: dónde pesa más que en el promedio del país.
  const national = current ? share(current.recent, total.recent) : null
  const stateShare = (code) => share(current?.byState[code] ?? 0, total?.byState[code] ?? 0)
  const levels = {}
  for (const s of STATES) {
    const sh = stateShare(s.code)
    if (sh) levels[s.code] = national && sh >= national * 1.25 ? 2 : 1
  }
  const strongest = current
    ? STATES.map((s) => ({ code: s.code, share: stateShare(s.code) ?? 0 }))
        .filter((s) => s.share > 0)
        .sort((a, b) => b.share - a.share)
        .slice(0, 5)
    : []
  const describe = (code) => {
    const sh = stateShare(code)
    return `${STATE_BY_CODE[code].name}: ${sh ? `${fmtPct(sh)} de sus tendencias son de ${categoryLabel(current.id)}` : `sin tendencias de ${categoryLabel(current?.id)}`}`
  }

  // Perfil estimado de cada categoría: estados donde fue tendencia + su actividad en la ENDUTIH.
  const profileOf = (c) => estimateProfile({ weights: c.byState, category: c.id })
  const profile = current ? profileOf(current) : null

  const excel = () => ({
    filename: `categorias-${fileSlug(p.label)}-${new Date().toLocaleDateString('en-CA')}.xlsx`,
    sheets: [
      {
        name: 'Ranking',
        header: ['#', 'Categoría', 'Participación', 'Estados-hora', `Estados-hora (${PREV_TEXT[period]})`, 'Cambio', 'Temas'],
        rows: cats.map((c, i) => [i + 1, categoryLabel(c.id), share(c.recent, total.recent), c.recent, data.prevKnown ? c.prev : null, c.change, c.topicCount]),
      },
      {
        name: 'En el tiempo',
        header: ['Desde', ...cats.map((c) => categoryLabel(c.id)), 'Total'],
        rows: data.buckets.map((at, i) => [pointDate(at, data.step).replace('T', ' '), ...cats.map((c) => c.series[i]), total.series[i]]),
      },
      {
        name: 'Temas',
        header: ['Categoría', 'Tema', 'Movimiento', 'Estados-hora', 'Anterior', 'Cambio', 'Estados', 'Clasificación'],
        rows: cats.flatMap((c) =>
          c.topics.map((t) => [categoryLabel(c.id), titleCase(t.title), MOMENTUM[t.status].label, t.recent, t.prev, t.change, t.states, t.manual ? 'Corregida a mano' : t.matched.join(', ') || 'Sin palabras clave']),
        ),
      },
      {
        name: 'Perfiles estimados',
        header: ['Categoría · ESTIMADO (INEGI ENDUTIH)', 'Hombres', 'Mujeres', ...AGE_GROUPS.map((a) => `${a} años`), 'Actividad usada'],
        rows: cats.map((c) => {
          const p = profileOf(c)
          return [categoryLabel(c.id), p?.bySex[0] ?? null, p?.bySex[1] ?? null, ...(p?.byAge ?? AGE_GROUPS.map(() => null)), p?.activity?.label ?? 'Ninguna (perfil de los usuarios de internet)']
        }),
      },
      ...(profile ? [{ name: 'Perfil categoría explorada', header: [`${categoryLabel(current.id)} · ESTIMADO`, ...PROFILE_HEADER.slice(1)], rows: profileRows(profile) }] : []),
      {
        name: 'Por estado',
        header: ['Estado', ...cats.map((c) => `${categoryLabel(c.id)} (%)`)],
        rows: STATES.map((s) => [s.name, ...cats.map((c) => share(c.byState[s.code] ?? 0, total.byState[s.code] ?? 0))]),
      },
    ],
  })

  return (
    <div className="page">
      <PageHeader title="Categorías">
        <PeriodSelect period={period} setPeriod={setPeriod} />
        <Tip tip={HELP} className="help-pill" label="¿Cómo se calcula?">
          <Icon name="info" size={15} />
        </Tip>
        <ExportButtons excel={excel} report={{ title: 'Tendencias por categoría', subtitle: `Periodo: ${p.label} · vs. ${PREV_TEXT[period]}` }} disabled={!cats.length} />
      </PageHeader>

      {state.error && !data ? (
        <Card>
          <p className="empty">No se pudo cargar el historial: {state.error.message}</p>
        </Card>
      ) : !data ? (
        <div className="view-loading" />
      ) : !cats.length ? (
        <Card>
          <p className="empty">Todavía no hay historial guardado. El servidor lo junta cada hora; vuelve más tarde.</p>
        </Card>
      ) : (
        <>
          {!data.prevKnown && (
            <p className="momentum-warn" role="status">
              <Icon name="info" size={14} /> Historial incompleto: sin comparación con el periodo anterior.
            </p>
          )}

          <div className="kpis">
            <Kpi label="Categoría con más presencia" value={categoryLabel(top.id)} sub={`${fmtPct(share(top.recent, total.recent))} de las tendencias`} />
            <Kpi
              label="La que más crece"
              value={rising && rising.change > 0 ? categoryLabel(rising.id) : '—'}
              sub={rising && rising.change > 0 ? <Delta value={rising.change} format={(v) => `${fmtPct(Math.abs(v))} vs. ${PREV_TEXT[period]}`} /> : 'Sin datos del periodo anterior'}
            />
            <Kpi
              label="La que más baja"
              value={falling && falling.change < 0 ? categoryLabel(falling.id) : '—'}
              sub={falling && falling.change < 0 ? <Delta value={falling.change} format={(v) => `${fmtPct(Math.abs(v))} vs. ${PREV_TEXT[period]}`} /> : 'Ninguna bajó'}
            />
            <Kpi label="Temas clasificados" value={fmtInt(topicTotal)} sub={others ? `${fmtPct(share(others.topicCount, topicTotal))} quedaron en "Otros"` : 'Todos con categoría'} />
          </div>

          <Card
            title="Comparar categorías"
            actions={
              <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                <button type="button" className="topbar-btn" onClick={() => setPicked(cats.map((c) => c.id))}>
                  Todas ({cats.length})
                </button>
                <button type="button" className="topbar-btn" onClick={() => setPicked(cats.slice(0, 4).map((c) => c.id))}>
                  Top 4
                </button>
                <button type="button" className="topbar-btn" onClick={() => setPicked([])}>
                  Limpiar
                </button>
                <Segmented options={MODES} value={mode} onChange={setMode} />
              </div>
            }
          >
            <div className="cat-chips" role="group" aria-label="Categorías en la gráfica">
              {cats.map((c) => {
                const i = chosen.indexOf(c.id)
                return (
                  <button key={c.id} type="button" className="chip cat-chip" aria-pressed={i >= 0} onClick={() => toggle(c.id)} style={i >= 0 ? { '--chip': colorFor(i) } : undefined}>
                    {i >= 0 && <i className="cat-dot" />}
                    {categoryLabel(c.id)}
                  </button>
                )
              })}
            </div>
            {chosen.length ? (
              <TrendChart
                rows={rows}
                series={series}
                granularity={data.step}
                format={mode === 'share' ? (v) => (v == null ? '—' : `${fmtInt(v)} %`) : fmtInt}
                labelMax={false}
                highlightFrom={pointDate(data.recentFrom, data.step)}
                height={300}
              />
            ) : (
              <p className="empty">Elige al menos una categoría.</p>
            )}
          </Card>

          <Card title="Ranking de categorías" subtitle={`Cambio vs. ${PREV_TEXT[period]}`}>
            <div className="table-wrap">
              <table className="table cat-table">
                <thead>
                  <tr>
                    <th>Categoría</th>
                    <th className="num">Participación</th>
                    <th className="num">Estados-hora</th>
                    <th className="num">Cambio</th>
                    <th className="num">Temas</th>
                    <th className="hide-sm">Evolución</th>
                  </tr>
                </thead>
                <tbody>
                  {cats.map((c) => (
                    <tr key={c.id} className={c.id === current?.id ? 'is-selected' : undefined}>
                      <td>
                        <button type="button" className="btn-link" onClick={() => setFocus(c.id)}>
                          <Icon name={CATEGORY_BY_ID[c.id].icon} size={14} /> {categoryLabel(c.id)}
                        </button>
                      </td>
                      <td className="num">
                        <span className="cat-share">
                          <span style={{ width: `${(share(c.recent, total.recent) ?? 0) * 100}%` }} />
                        </span>
                        {fmtPct(share(c.recent, total.recent))}
                      </td>
                      <td className="num">{fmtInt(c.recent)}</td>
                      <td className="num">
                        <Delta value={c.change} format={(v) => fmtPct(Math.abs(v))} />
                      </td>
                      <td className="num">{fmtInt(c.topicCount)}</td>
                      <td className="hide-sm">
                        <Sparkline values={c.series} width={110} height={26} />
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </Card>

          {current && (
            <Card title={`Explorar: ${categoryLabel(current.id)}`} subtitle={`${fmtInt(current.topicCount)} temas ${p.text} · ${fmtPct(national)} de todas las tendencias del país`}>
              <div className="momentum-body">
                <ol className="momentum-list">
                  {current.topics.map((t) => (
                    <li key={t.key} className="cat-topic">
                      <div className="cat-topic-main">
                        <strong>{titleCase(t.title)}</strong>
                        <span className="cat-topic-meta">
                          <span className={`badge status-tone tone-${MOMENTUM[t.status].tone}`}>{MOMENTUM[t.status].short}</span>
                          {canEdit && <CategoryBadge iconOnly title={t.title} info={{ category: current.id, matched: t.matched, manual: t.manual }} canEdit onChanged={state.reload} />}
                          <span className="muted small">
                            {fmtInt(t.recent)} estados-hora · {fmtInt(t.states)} estados
                            {t.change != null && (
                              <>
                                {' · '}
                                <Delta value={t.change} format={(v) => fmtPct(Math.abs(v))} />
                              </>
                            )}
                          </span>
                        </span>
                      </div>
                      {onAnalyze && (
                        <button type="button" className="icon-btn no-print" onClick={() => onAnalyze(t.title)} title="Analizar este tema" aria-label={`Analizar ${t.title}`}>
                          <Icon name="target" size={15} />
                        </button>
                      )}
                    </li>
                  ))}
                </ol>
                <div className="momentum-detail">
                  <h3>¿Dónde pesa más?</h3>
                  <MexicoMap levels={levels} describe={describe} label={`Dónde pesa más ${categoryLabel(current.id)}`} />
                  <ul className="map-legend">
                    <li>
                      <i className="mx-l2" /> Más que el promedio
                    </li>
                    <li>
                      <i className="mx-l1" /> Con tendencias
                    </li>
                  </ul>
                  {strongest.length > 0 && (
                    <p className="muted small">
                      Pesa más en: {strongest.map((s) => `${STATE_BY_CODE[s.code].name} (${fmtPct(s.share)})`).join(', ')}
                    </p>
                  )}
                </div>
              </div>
            </Card>
          )}

          {profile && <DemographicsCard profile={profile} title={`Perfil estimado · ${categoryLabel(current.id)}`} />}
        </>
      )}
    </div>
  )
}
