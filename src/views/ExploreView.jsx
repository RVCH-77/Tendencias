import { useEffect, useMemo, useRef, useState } from 'react'
import ArticleSearch from '../components/ArticleSearch.jsx'
import { CorrelationTable, DataTable, SpikesTable, StatsTable } from '../components/AnalysisTables.jsx'
import TrendChart from '../components/TrendChart.jsx'
import { Card, Segmented, SelectField } from '../components/ui.jsx'
import { analyzeSeries, correlationMatrix } from '../lib/analysis.js'
import { downloadCsv } from '../features/reports/csv.js'
import { addDays, aggregate, dateRange, today } from '../utils/dates.js'
import { fmtCompact, fmtDec, fmtInt } from '../utils/format.js'
import { movingAverage, normalize100 } from '../lib/stats.js'
import { LAB_EXAMPLES } from '../lib/labExamples.js'
import { articleUrl, fetchPageviews, FIRST_DAY, PROJECTS } from '../lib/wikipedia.js'

export const SLOT_COLORS = ['var(--series-1)', 'var(--series-2)', 'var(--series-3)', 'var(--series-4)']
export const MAX_SERIES = SLOT_COLORS.length

const EXAMPLES = LAB_EXAMPLES

const RANGES = [
  { value: '90d', label: '90 días', days: 90 },
  { value: '1a', label: '1 año', days: 365 },
  { value: '3a', label: '3 años', days: 365 * 3 },
  { value: 'todo', label: 'Todo', days: null },
]
const GRANULARITIES = [
  { value: 'dia', label: 'Día' },
  { value: 'semana', label: 'Semana' },
  { value: 'mes', label: 'Mes' },
]
const SCALES = [
  { value: 'lineal', label: 'Lineal' },
  { value: 'log', label: 'Logarítmica' },
  { value: 'indice', label: 'Índice 0–100' },
]
const SMOOTH_WINDOW = { dia: 7, semana: 4, mes: 3 }
// Volumen mínimo para contar un pico (evita "picos" de 3 → 20 visitas).
const MIN_SPIKE = { dia: 50, semana: 350, mes: 1500 }

export default function ExploreView({ project, setProject, selected, setSelected }) {
  const [range, setRange] = useState('3a')
  const [granularity, setGranularity] = useState('dia')
  const [scale, setScale] = useState('lineal')
  const [smooth, setSmooth] = useState('no')
  const [method, setMethod] = useState('robusto')
  const [threshold, setThreshold] = useState('3')
  const [mode, setMode] = useState('grafica')
  const [store, setStore] = useState({})
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState(null)
  const [notice, setNotice] = useState(null)

  // Wikipedia publica los datos con ~1 día de retraso: el rango termina ayer.
  const end = addDays(today(), -1)
  const days = RANGES.find((r) => r.value === range).days
  const start = days ? addDays(end, -days + 1) : FIRST_DAY
  const cacheKey = (title) => `${project}|${title}|${start}|${end}`

  const titlesKey = selected.map((s) => s.title).join('|')
  useEffect(() => {
    const missing = selected.filter((s) => !store[cacheKey(s.title)])
    if (!missing.length) return
    const ctrl = new AbortController()
    setLoading(true)
    setError(null)
    Promise.all(
      missing.map((s) =>
        fetchPageviews(project, s.title, start, end, ctrl.signal).then((r) =>
          setStore((prev) => ({ ...prev, [cacheKey(s.title)]: r })),
        ),
      ),
    )
      .catch((e) => e.name !== 'AbortError' && setError(e.message))
      .finally(() => !ctrl.signal.aborted && setLoading(false))
    return () => ctrl.abort()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [project, titlesKey, start, end])

  const addTitle = (title) => {
    setNotice(null)
    if (selected.some((s) => s.title === title)) return
    if (selected.length >= MAX_SERIES) {
      setNotice(`Máximo ${MAX_SERIES} temas a la vez. Quita uno para agregar "${title}".`)
      return
    }
    // El color se queda con el tema: el nuevo toma el primer lugar libre.
    const used = new Set(selected.map((s) => s.slot))
    const slot = [0, 1, 2, 3].find((i) => !used.has(i))
    setSelected([...selected, { title, slot }])
  }
  const removeTitle = (title) => setSelected(selected.filter((s) => s.title !== title))

  const lastComplete = useRef(null)
  const computed = useMemo(() => {
    const loaded = selected.map((s) => store[cacheKey(s.title)])
    if (!selected.length || loaded.some((x) => !x)) return null
    const dates = dateRange(start, end)
    const agg = aggregate(dates, loaded.map((x) => x.values), granularity)
    const series = selected.map((s, i) => {
      const raw = agg.seriesValues[i]
      let shown = smooth === 'si' ? movingAverage(raw, SMOOTH_WINDOW[granularity]) : raw
      if (scale === 'indice') shown = normalize100(shown)
      const analysis = analyzeSeries(agg.dates, raw, {
        granularity,
        method,
        threshold: Number(threshold),
        minValue: MIN_SPIKE[granularity],
      })
      return { key: `s${s.slot}`, label: s.title, color: SLOT_COLORS[s.slot], values: raw, shown, analysis }
    })
    const rows = agg.dates.map((date, j) => Object.fromEntries([['date', date], ...series.map((s) => [s.key, s.shown[j]])]))
    const markers = Object.fromEntries(series.map((s) => [s.key, new Set((s.analysis?.spikes ?? []).map((x) => x.date))]))
    const matrix = series.length > 1 ? correlationMatrix(series.map((s) => s.values)) : null
    return { dates: agg.dates, series, rows, markers, matrix }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [store, titlesKey, start, end, granularity, scale, smooth, method, threshold])
  if (computed) lastComplete.current = computed
  const view = computed ?? lastComplete.current

  const unit = { dia: 'diarias', semana: 'por semana', mes: 'por mes' }[granularity]
  const chartTitle = scale === 'indice' ? `Interés relativo (índice 0–100, visitas ${unit})` : `Visitas ${unit} en Wikipedia`
  const chartFormat = scale === 'indice' ? fmtDec : fmtCompact

  const exportCsv = () =>
    downloadCsv(
      `wikipedia_${project}_${granularity}.csv`,
      ['fecha', ...view.series.map((s) => s.label)],
      view.dates.map((d, i) => [d, ...view.series.map((s) => s.values[i])]),
    )

  return (
    <div className="view">
      <div className="filters">
        <SelectField
          label="Fuente"
          value={project}
          onChange={setProject}
          options={PROJECTS.map((p) => ({ value: p.id, label: p.label }))}
        />
        <div className="field" style={{ flex: '1 1 280px' }}>
          <span>Agregar tema ({selected.length}/{MAX_SERIES})</span>
          <ArticleSearch project={project} onPick={addTitle} />
        </div>
      </div>
      <div className="chips" aria-label="Ejemplos">
        {EXAMPLES[project].map((t) => (
          <button key={t} className="chip" type="button" onClick={() => addTitle(t)}>
            + {t}
          </button>
        ))}
      </div>
      {notice && <p className="note">{notice}</p>}

      <div className="filters">
        <Segmented label="Rango" options={RANGES} value={range} onChange={setRange} />
        <Segmented label="Agrupar por" options={GRANULARITIES} value={granularity} onChange={setGranularity} />
        <Segmented label="Escala" options={SCALES} value={scale} onChange={setScale} />
      </div>
      <details className="advanced">
        <summary>Opciones de análisis</summary>
        <div className="filters">
        <Segmented
          label={`Suavizar (promedio móvil de ${SMOOTH_WINDOW[granularity]})`}
          options={[
            { value: 'no', label: 'No' },
            { value: 'si', label: 'Sí' },
          ]}
          value={smooth}
          onChange={setSmooth}
        />
        <SelectField
          label="Detección de picos"
          value={method}
          onChange={setMethod}
          options={[
            { value: 'robusto', label: 'Robusta (mediana y MAD)' },
            { value: 'clasico', label: 'Clásica (media y desv. estándar)' },
          ]}
        />
        <SelectField
          label="Umbral z"
          value={threshold}
          onChange={setThreshold}
          options={['2', '2.5', '3', '4', '5'].map((v) => ({ value: v, label: `z ≥ ${v}` }))}
        />
        </div>
      </details>

      {error && <p className="error">{error}</p>}

      <Card
        title={chartTitle}
        subtitle="Solo personas, sin bots · los puntos son picos detectados"
        actions={
          <div className="filters">
            <Segmented
              label="Ver como"
              options={[
                { value: 'grafica', label: 'Gráfica' },
                { value: 'tabla', label: 'Tabla' },
              ]}
              value={mode}
              onChange={setMode}
            />
            <button className="btn" type="button" onClick={exportCsv} disabled={!view}>
              Descargar CSV
            </button>
          </div>
        }
      >
        {selected.length > 0 && (
          <div className="legend">
            {selected.map((s) => (
              <span className="legend-item" key={s.title}>
                <span className="line-key" style={{ background: SLOT_COLORS[s.slot] }} />
                <a href={articleUrl(project, s.title)} target="_blank" rel="noreferrer">
                  {s.title}
                </a>
                <button type="button" aria-label={`Quitar ${s.title}`} onClick={() => removeTitle(s.title)}>
                  ×
                </button>
              </span>
            ))}
          </div>
        )}
        <div className={`chart-wrap${loading ? ' loading' : ''}`}>
          {!selected.length ? (
            <div className="chart-empty">Agrega un tema con el buscador o con los ejemplos.</div>
          ) : !view ? (
            <div className="chart-empty">Cargando datos de Wikipedia…</div>
          ) : mode === 'grafica' ? (
            <TrendChart
              rows={view.rows}
              series={view.series}
              granularity={granularity}
              yScale={scale === 'log' ? 'log' : 'linear'}
              format={chartFormat}
              markers={view.markers}
            />
          ) : (
            <DataTable dates={view.dates} series={view.series} granularity={granularity} />
          )}
        </div>
      </Card>

      {view && (
        <>
          <Card title="Estadística descriptiva" subtitle="Sobre las visitas reales del rango">
            <StatsTable items={view.series} granularity={granularity} format={fmtInt} />
          </Card>

          <Card title="Picos detectados" subtitle={`z ≥ ${threshold} y al menos ×1.5 su nivel normal`}>
            <SpikesTable items={view.series} granularity={granularity} limit={10} />
          </Card>

          {view.matrix && (
            <Card title="Correlación entre temas" subtitle="1 = suben y bajan juntos · 0 = sin relación · no implica causa">
              <CorrelationTable items={view.series} matrix={view.matrix} />
            </Card>
          )}
        </>
      )}
    </div>
  )
}
