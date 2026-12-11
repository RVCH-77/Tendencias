import { useEffect, useState } from 'react'
import Sparkline from '../components/Sparkline.jsx'
import { Card, Help, Segmented } from '../components/ui.jsx'
import { downloadCsv } from '../features/reports/csv.js'
import { addDays, today } from '../utils/dates.js'
import { fmtDate, fmtDec, fmtInt, fmtRatio } from '../utils/format.js'
import { mad, median } from '../lib/stats.js'
import { articleUrl, fetchPageviews, fetchTopMexico, mapLimit } from '../lib/wikipedia.js'

const HOW_MANY = 40
const BASELINE_DAYS = 28

// Qué tan "en tendencia" está un artículo: su día contra los 28 anteriores.
function score(values) {
  const current = values.at(-1)
  const past = values.slice(0, -1)
  const base = median(past) ?? 0
  const scale = Math.max(1.4826 * (mad(past) ?? 0), Math.sqrt(Math.max(base, 1)))
  return { current, base, ratio: current / Math.max(base, 1), z: (current - base) / scale }
}

export default function TopView({ onExplore }) {
  const [date, setDate] = useState(addDays(today(), -1))
  const [sort, setSort] = useState('tendencia')
  const [rows, setRows] = useState([])
  const [status, setStatus] = useState({ loading: false, error: null, progress: 0 })

  useEffect(() => {
    const ctrl = new AbortController()
    ;(async () => {
      setStatus({ loading: true, error: null, progress: 0 })
      try {
        const top = await fetchTopMexico(date, ctrl.signal)
        if (!top) {
          setRows([])
          setStatus({ loading: false, error: `Wikipedia aún no publica los datos del ${fmtDate(date)}. Prueba un día antes.`, progress: 0 })
          return
        }
        const candidates = top.slice(0, HOW_MANY)
        let done = 0
        // La historia diaria por país no existe: la tendencia se mide con las visitas
        // totales del artículo (de todo el mundo) contra su propio nivel normal.
        const enriched = await mapLimit(candidates, 6, async (a) => {
          const { values } = await fetchPageviews(a.project, a.title, addDays(date, -BASELINE_DAYS), date, ctrl.signal)
          done++
          setStatus((s) => ({ ...s, progress: done / candidates.length }))
          return { ...a, values, ...score(values.map((v) => v ?? 0)) }
        })
        setRows(enriched)
        setStatus({ loading: false, error: null, progress: 1 })
      } catch (e) {
        if (e.name !== 'AbortError') setStatus({ loading: false, error: e.message, progress: 0 })
      }
    })()
    return () => ctrl.abort()
  }, [date])

  const sorted = [...rows].sort((a, b) => (sort === 'tendencia' ? b.z - a.z : b.views - a.views))

  const exportCsv = () =>
    downloadCsv(
      `top_mexico_${date}.csv`,
      ['articulo', 'wikipedia', 'visitas_desde_mexico', 'visitas_totales', 'mediana_28d', 'veces', 'z'],
      sorted.map((r) => [r.title, r.project, r.views, r.current, r.base, r.ratio.toFixed(2), r.z.toFixed(2)]),
    )

  return (
    <div className="view">
      <p className="intro">
        Lo más leído desde México. Ordena por <strong>visitas</strong> (lo popular) o por <strong>tendencia</strong> (lo que se salió de su normalidad):
        casi nunca coinciden.
      </p>

      <div className="filters">
        <label className="field">
          <span>Día</span>
          <input
            className="input"
            type="date"
            value={date}
            max={addDays(today(), -1)}
            min="2021-01-01"
            onChange={(e) => e.target.value && setDate(e.target.value)}
          />
        </label>
        <Segmented
          label="Ordenar por"
          options={[
            { value: 'tendencia', label: 'Tendencia (z)' },
            { value: 'visitas', label: 'Visitas desde México' },
          ]}
          value={sort}
          onChange={setSort}
        />
      </div>

      {status.error && <p className="error">{status.error}</p>}

      <Card
        title={`Top ${HOW_MANY} en México · ${fmtDate(date)}`}
        subtitle={`La mini gráfica muestra los ${BASELINE_DAYS} días previos`}
        actions={
          <button className="btn" type="button" onClick={exportCsv} disabled={!rows.length}>
            Descargar CSV
          </button>
        }
      >
        {status.loading && (
          <div className="progress" role="progressbar" aria-valuenow={Math.round(status.progress * 100)} aria-valuemin={0} aria-valuemax={100}>
            <div style={{ width: `${status.progress * 100}%` }} />
          </div>
        )}
        <div className={`table-wrap chart-wrap${status.loading ? ' loading' : ''}`}>
          <table>
            <thead>
              <tr>
                <th className="num">#</th>
                <th>Artículo</th>
                <th className="num">
                  <Help tip="Visitas desde México ese día. Wikimedia las redondea hacia arriba por privacidad.">Desde México</Help>
                </th>
                <th className="num">
                  <Help tip="Visitas del artículo ese día desde todo el mundo.">Totales</Help>
                </th>
                <th className="num">
                  <Help tip={`Mediana de visitas totales de los ${BASELINE_DAYS} días anteriores: su nivel "normal".`}>Normal</Help>
                </th>
                <th className="num">
                  <Help tip="Visitas totales del día ÷ su nivel normal.">Veces</Help>
                </th>
                <th className="num">
                  <Help tip="z-score robusto: cuántas desviaciones se alejó de lo normal. ≥ 3 es muy inusual.">z</Help>
                </th>
                <th>Últimos {BASELINE_DAYS + 1} días</th>
                <th />
              </tr>
            </thead>
            <tbody>
              {sorted.map((r, i) => (
                <tr key={`${r.project}|${r.article}`}>
                  <td className="num">{i + 1}</td>
                  <td>
                    <a href={articleUrl(r.project, r.title)} target="_blank" rel="noreferrer">
                      {r.title}
                    </a>{' '}
                    {r.project !== 'es.wikipedia' && <span className="badge">en inglés</span>}{' '}
                    {r.z >= 3 && r.ratio >= 3 && <span className="badge">↑ en tendencia</span>}
                    {r.base < 50 && r.current > 1000 && <span className="badge">✦ despertó</span>}
                    {r.ratio < 1.5 && <span className="badge">= popular estable</span>}
                  </td>
                  <td className="num">{fmtInt(r.views)}</td>
                  <td className="num">{fmtInt(r.current)}</td>
                  <td className="num">{fmtInt(r.base)}</td>
                  <td className="num">{fmtRatio(r.ratio)}</td>
                  <td className="num">{fmtDec(r.z)}</td>
                  <td>
                    <Sparkline values={r.values} color="var(--series-6)" />
                  </td>
                  <td>
                    <button className="btn-link" type="button" onClick={() => onExplore(r.title, r.project)}>
                      Analizar
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <p className="note" style={{ marginTop: 8 }}>
          Ojo: a veces un artículo sube por bots que Wikimedia no detectó (picos de un solo día sin noticia detrás). Detectar ese ruido también es parte del
          análisis.
        </p>
      </Card>
    </div>
  )
}
