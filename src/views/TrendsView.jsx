import { useMemo, useState } from 'react'
import ArticleSearch from '../components/ArticleSearch.jsx'
import { SpikesTable, StatsTable } from '../components/AnalysisTables.jsx'
import TrendChart from '../components/TrendChart.jsx'
import { Card, SelectField } from '../components/ui.jsx'
import { analyzeSeries } from '../lib/analysis.js'
import { parseGoogleTrends } from '../features/reports/csv.js'
import { addDays, bucketByStarts, diffDays, today } from '../utils/dates.js'
import { fmtDec, fmtInt, PERIOD_NAMES } from '../utils/format.js'
import { crossCorrelation, normalize100, pearson } from '../lib/stats.js'
import { fetchPageviews, PROJECTS } from '../lib/wikipedia.js'
import { SLOT_COLORS } from './ExploreView.jsx'

const PERIODS = [
  { value: 'today 3-m', label: 'Últimos 90 días (diario)' },
  { value: 'today 12-m', label: 'Últimos 12 meses (semanal)' },
  { value: 'today 5-y', label: 'Últimos 5 años (semanal)' },
  { value: 'all', label: 'Desde 2004 (mensual)' },
]

function TrendsLink() {
  const [term, setTerm] = useState('gta 6')
  const [period, setPeriod] = useState('today 5-y')
  const params = new URLSearchParams({ q: term, date: period, geo: 'MX', hl: 'es' })
  return (
    <div className="filters">
      <label className="field" style={{ flex: '1 1 200px', maxWidth: 320 }}>
        <span>Términos (separa con coma para comparar)</span>
        <input className="input" value={term} onChange={(e) => setTerm(e.target.value)} />
      </label>
      <SelectField label="Periodo" value={period} onChange={setPeriod} options={PERIODS} />
      <a className="btn" style={{ display: 'inline-flex', alignItems: 'center', textDecoration: 'none' }} href={`https://trends.google.com/trends/explore?${params}`} target="_blank" rel="noreferrer">
        Abrir en Google Trends ↗
      </a>
    </div>
  )
}

function Dropzone({ onText }) {
  const [over, setOver] = useState(false)
  const read = (file) => file && file.text().then(onText)
  return (
    <label
      className={`dropzone${over ? ' over' : ''}`}
      onDragOver={(e) => {
        e.preventDefault()
        setOver(true)
      }}
      onDragLeave={() => setOver(false)}
      onDrop={(e) => {
        e.preventDefault()
        setOver(false)
        read(e.dataTransfer.files[0])
      }}
    >
      <input type="file" accept=".csv,text/csv" hidden onChange={(e) => read(e.target.files[0])} />
      Arrastra aquí el CSV de Google Trends o <u>elige un archivo</u>
    </label>
  )
}

// Compara una serie de Google Trends con las visitas de Wikipedia en los mismos periodos.
function CompareWithWikipedia({ trends }) {
  const [project, setProject] = useState('es.wikipedia')
  const [seriesIndex, setSeriesIndex] = useState('0')
  const [wiki, setWiki] = useState(null)
  const [status, setStatus] = useState({ loading: false, error: null })

  const { dates, granularity } = trends
  const step = diffDays(dates.at(-2) ?? dates[0], dates.at(-1)) || 1
  const load = async (title) => {
    setStatus({ loading: true, error: null })
    try {
      const start = dates[0] < '2015-07-01' ? '2015-07-01' : dates[0]
      // Wikipedia publica con ~1 día de retraso; la última semana/mes de Trends puede estar en curso.
      const lastPublished = addDays(today(), -1)
      const periodEnd = addDays(dates.at(-1), step - 1)
      const end = periodEnd < lastPublished ? periodEnd : lastPublished
      const r = await fetchPageviews(project, title, start, end)
      setWiki({ title, ...r })
      setStatus({ loading: false, error: null })
    } catch (e) {
      setStatus({ loading: false, error: e.message })
    }
  }

  const comparison = useMemo(() => {
    if (!wiki) return null
    const t = trends.series[Number(seriesIndex)]
    const w = normalize100(bucketByStarts(wiki.dates, wiki.values, dates))
    const tv = normalize100(t.values)
    const rows = dates.map((date, i) => ({ date, t: tv[i], w: w[i] }))
    const maxLag = granularity === 'dia' ? 14 : granularity === 'semana' ? 8 : 6
    const lags = crossCorrelation(tv, w, maxLag).filter((x) => x.r != null)
    const best = lags.reduce((m, x) => (!m || x.r > m.r ? x : m), null)
    return { label: t.label, rows, r: pearson(tv, w), lags, best }
  }, [wiki, trends, seriesIndex, dates, granularity])

  if (granularity === 'hora') {
    return <p className="note">Para comparar con Wikipedia exporta un periodo de 90 días o más (datos diarios, semanales o mensuales).</p>
  }

  const p = PERIOD_NAMES[granularity]
  const series = comparison && [
    { key: 't', label: `Google Trends: ${comparison.label}`, color: SLOT_COLORS[0] },
    { key: 'w', label: `Wikipedia: ${wiki.title}`, color: SLOT_COLORS[1] },
  ]
  const lagText = (lag) =>
    lag === 0
      ? 'Se mueven al mismo tiempo.'
      : lag > 0
        ? `Google Trends se adelanta ${lag} ${lag === 1 ? p.one : p.many} a Wikipedia.`
        : `Wikipedia se adelanta ${-lag} ${lag === -1 ? p.one : p.many} a Google Trends.`

  return (
    <div className="view">
      <div className="filters">
        {trends.series.length > 1 && (
          <SelectField
            label="Serie de Google Trends"
            value={seriesIndex}
            onChange={setSeriesIndex}
            options={trends.series.map((s, i) => ({ value: String(i), label: s.label }))}
          />
        )}
        <SelectField label="Wikipedia" value={project} onChange={setProject} options={PROJECTS.map((x) => ({ value: x.id, label: x.label }))} />
        <div className="field" style={{ flex: '1 1 260px' }}>
          <span>Artículo a comparar</span>
          <ArticleSearch project={project} onPick={load} placeholder="Busca el artículo equivalente…" />
        </div>
      </div>
      {status.error && <p className="error">{status.error}</p>}
      {status.loading && <p className="note">Cargando Wikipedia…</p>}
      {comparison && (
        <>
          <div className="legend">
            {series.map((s) => (
              <span className="legend-item" key={s.key}>
                <span className="line-key" style={{ background: s.color }} />
                {s.label}
              </span>
            ))}
          </div>
          <TrendChart rows={comparison.rows} series={series} granularity={granularity} format={fmtDec} labelMax={false} />
          <div className="tiles">
            <div className="tile">
              <div className="tile-label">Correlación (Pearson)</div>
              <div className="tile-value">{fmtDec(comparison.r)}</div>
              <div className="tile-sub">1 = idénticas · 0 = sin relación</div>
            </div>
            {comparison.best && (
              <div className="tile">
                <div className="tile-label">Mejor desfase</div>
                <div className="tile-value">
                  {comparison.best.lag > 0 ? '+' : ''}
                  {comparison.best.lag} {Math.abs(comparison.best.lag) === 1 ? p.one : p.many}
                </div>
                <div className="tile-sub">
                  r = {fmtDec(comparison.best.r)}. {lagText(comparison.best.lag)}
                </div>
              </div>
            )}
          </div>
          <p className="note">
            Ambas series están escaladas a 0–100 para compararlas en un solo eje. El desfase se calcula moviendo una serie contra la otra y buscando dónde
            se parecen más (correlación cruzada).
          </p>
        </>
      )}
    </div>
  )
}

export default function TrendsView() {
  const [data, setData] = useState(null)
  const [error, setError] = useState(null)

  const onText = (text) => {
    try {
      setData(parseGoogleTrends(text))
      setError(null)
    } catch (e) {
      setData(null)
      setError(e.message)
    }
  }

  const timeline = useMemo(() => {
    if (data?.kind !== 'timeline') return null
    const series = data.series.slice(0, 4).map((s, i) => ({
      key: `t${i}`,
      label: s.region ? `${s.label} (${s.region})` : s.label,
      color: SLOT_COLORS[i],
      values: s.values,
      analysis: analyzeSeries(data.dates, s.values, { granularity: data.granularity === 'hora' ? 'hora' : data.granularity }),
    }))
    const rows = data.dates.map((date, j) => Object.fromEntries([['date', date], ...series.map((s) => [s.key, s.values[j]])]))
    const markers = Object.fromEntries(series.map((s) => [s.key, new Set(s.analysis?.spikes.map((x) => x.date))]))
    return { series, rows, markers }
  }, [data])

  return (
    <div className="view">
      <p className="intro">
        Google Trends no tiene API abierta: exporta el CSV desde su sitio y analízalo aquí. Sus valores son un <strong>índice 0–100</strong>, no búsquedas.
      </p>

      <Card title="1. Descarga los datos">
        <ol className="steps">
          <li>Arma tu búsqueda y ábrela en Google Trends.</li>
          <li>
            En <em>Interés a lo largo del tiempo</em> da clic en el ícono de descarga (⤓). También puedes descargar <em>Consultas relacionadas</em>.
          </li>
          <li>Arrastra el archivo aquí abajo.</li>
        </ol>
        <div style={{ marginTop: 12 }}>
          <TrendsLink />
        </div>
      </Card>

      <Dropzone onText={onText} />
      {error && <p className="error">{error}</p>}

      {timeline && (
        <>
          <Card title="Interés a lo largo del tiempo" subtitle={`Índice 0–100 de Google Trends · datos por ${PERIOD_NAMES[data.granularity]?.one ?? 'hora'}. Los puntos marcan picos detectados.`}>
            {timeline.series.length > 1 && (
              <div className="legend">
                {timeline.series.map((s) => (
                  <span className="legend-item" key={s.key}>
                    <span className="line-key" style={{ background: s.color }} />
                    {s.label}
                  </span>
                ))}
              </div>
            )}
            <TrendChart rows={timeline.rows} series={timeline.series} granularity={data.granularity} format={fmtDec} markers={timeline.markers} />
          </Card>
          <Card title="Estadística descriptiva" subtitle="El total no aplica: los valores son un índice relativo, no búsquedas.">
            <StatsTable items={timeline.series} granularity={data.granularity} format={fmtDec} showTotal={false} />
          </Card>
          <Card title="Picos detectados">
            <SpikesTable items={timeline.series} granularity={data.granularity} format={fmtDec} />
          </Card>
          <Card title="Comparar con Wikipedia" subtitle="¿Buscar en Google y leer en Wikipedia se mueven igual? ¿Uno se adelanta al otro?">
            <CompareWithWikipedia trends={data} />
          </Card>
        </>
      )}

      {data?.kind === 'related' && (
        <div className="grid-2">
          {data.sections.map((s) => (
            <Card key={s.title} title={s.title} subtitle={`${fmtInt(s.rows.length)} consultas`}>
              <table>
                <thead>
                  <tr>
                    <th>Consulta</th>
                    <th className="num">Valor</th>
                  </tr>
                </thead>
                <tbody>
                  {s.rows.map((r) => (
                    <tr key={r.query}>
                      <td>{r.query}</td>
                      <td className="num">{r.value}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </Card>
          ))}
        </div>
      )}
    </div>
  )
}
