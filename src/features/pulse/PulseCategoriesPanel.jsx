import { useEffect, useMemo, useState } from 'react'
import TrendChart from '../../components/TrendChart.jsx'
import { Card, Delta, Segmented } from '../../components/ui.jsx'
import useAsync from '../../hooks/useAsync.js'
import { fetchCategoriesHistory } from '../../api/categoryApi.js'
import { pointDate } from '../../api/compare.js'
import { categoryLabel } from '../../lib/categories.js'
import { fmtInt, fmtPct } from '../../utils/format.js'
import { evaluateCategoryInfluenceAlerts } from '../alerts/index.js'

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

export default function PulseCategoriesPanel({ period = 'dia', onAlertsChange, onCategoriesChange }) {
  const state = useAsync((signal) => fetchCategoriesHistory(period, signal), [period])
  const data = state.data
  const [picked, setPicked] = useState(null)
  const [mode, setMode] = useState('share')

  const cats = useMemo(() => (data?.categories ?? []).filter((c) => c.recent > 0 || c.prev > 0), [data])
  const total = data?.total
  const chosen = (picked ?? cats.slice(0, 4).map((c) => c.id)).filter((id) => cats.some((c) => c.id === id))

  // Evalúa alertas reales por influencia de categoría y notifica a PulseWorkspace.
  useEffect(() => {
    if (!cats.length || !total?.recent) {
      onAlertsChange?.([])
      onCategoriesChange?.([])
      return
    }
    const prevTotal = total.prev ?? 0
    const currentSnapshot = cats.map((c) => ({
      id: c.id,
      label: categoryLabel(c.id),
      sharePct: (c.recent / total.recent) * 100,
      prevSharePct: prevTotal > 0 ? ((c.prev ?? 0) / prevTotal) * 100 : null,
      changePct: c.change != null ? c.change * 100 : 0,
      growthPct: c.change != null ? c.change * 100 : 0,
      recent: c.recent,
      prev: c.prev ?? 0,
    }))
    onCategoriesChange?.(currentSnapshot)
    if (!onAlertsChange) return
    const prevSnapshot =
      prevTotal > 0
        ? cats.map((c) => ({
            id: c.id,
            label: categoryLabel(c.id),
            sharePct: ((c.prev ?? 0) / prevTotal) * 100,
          }))
        : []
    onAlertsChange(evaluateCategoryInfluenceAlerts(currentSnapshot, prevSnapshot))
  }, [cats, onAlertsChange, onCategoriesChange, total])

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
  const selectAll = () => setPicked(cats.map((c) => c.id))
  const selectTop4 = () => setPicked(cats.slice(0, 4).map((c) => c.id))
  const clearAll = () => setPicked([])

  if (state.error && !data) {
    return (
      <section className="ws-card">
        <p className="empty">No se pudo cargar la comparativa de categorías: {state.error.message}</p>
      </section>
    )
  }
  if (!data) {
    return (
      <section className="ws-card" aria-busy="true">
        <div className="view-loading" />
      </section>
    )
  }
  if (!cats.length) return null

  const top = cats[0]
  const withChange = cats.filter((c) => c.change != null && c.recent + c.prev >= 10)
  const rising = [...withChange].sort((a, b) => b.change - a.change)[0]
  const falling = [...withChange].sort((a, b) => a.change - b.change)[0]
  const topicTotal = cats.reduce((n, c) => n + c.topicCount, 0)
  const others = cats.find((c) => c.id === 'otros')

  return (
    <section className="ws-categories-wrap" aria-label="Resumen y comparativa de categorías">
      <div className="kpis">
        <Kpi
          label="Categoría con más presencia"
          value={categoryLabel(top.id)}
          sub={`${fmtPct(share(top.recent, total.recent))} de las tendencias`}
        />
        <Kpi
          label="La que más crece"
          value={rising && rising.change > 0 ? categoryLabel(rising.id) : '—'}
          sub={
            rising && rising.change > 0 ? (
              <Delta value={rising.change} format={(v) => `${fmtPct(Math.abs(v))} vs. ${PREV_TEXT[period]}`} />
            ) : (
              'Sin datos del periodo anterior'
            )
          }
        />
        <Kpi
          label="La que más baja"
          value={falling && falling.change < 0 ? categoryLabel(falling.id) : '—'}
          sub={
            falling && falling.change < 0 ? (
              <Delta value={falling.change} format={(v) => `${fmtPct(Math.abs(v))} vs. ${PREV_TEXT[period]}`} />
            ) : (
              'Ninguna bajó'
            )
          }
        />
        <Kpi
          label="Temas clasificados"
          value={fmtInt(topicTotal)}
          sub={others ? `${fmtPct(share(others.topicCount, topicTotal))} quedaron en "Otros"` : 'Todos con categoría'}
        />
      </div>

      <Card
        title="Comparar categorías"
        actions={
          <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
            <button type="button" className="topbar-btn" onClick={selectAll}>
              Todas ({cats.length})
            </button>
            <button type="button" className="topbar-btn" onClick={selectTop4}>
              Top 4
            </button>
            <button type="button" className="topbar-btn" onClick={clearAll}>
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
              <button
                key={c.id}
                type="button"
                className="chip cat-chip"
                aria-pressed={i >= 0}
                onClick={() => toggle(c.id)}
                style={i >= 0 ? { '--chip': colorFor(i) } : undefined}
              >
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
    </section>
  )
}
