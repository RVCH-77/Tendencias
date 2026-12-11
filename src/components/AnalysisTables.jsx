import { RECENT_WINDOW } from '../lib/analysis.js'
import { addDays } from '../utils/dates.js'
import { fmtCompact, fmtDate, fmtDec, fmtInt, fmtPct, fmtRatio, PERIOD_NAMES } from '../utils/format.js'
import { Delta, Help } from './ui.jsx'

function SeriesCell({ color, label }) {
  return (
    <span className="cell-series">
      <span className="dot-key" style={{ background: color }} />
      {label}
    </span>
  )
}

// items: [{ key, label, color, analysis }]
export function StatsTable({ items, granularity, format = fmtInt, showTotal = true }) {
  const p = PERIOD_NAMES[granularity] ?? PERIOD_NAMES.dia
  const n = RECENT_WINDOW[granularity]
  return (
    <div className="table-wrap">
      <table>
        <thead>
          <tr>
            <th>Serie</th>
            {showTotal && <th className="num">Total</th>}
            <th className="num">Promedio / {p.one}</th>
            <th className="num">
              <Help tip="El valor de en medio al ordenar los datos. A diferencia del promedio, los picos no la jalan hacia arriba.">Mediana</Help>
            </th>
            <th className="num">
              <Help tip="Qué tanto se alejan los datos del promedio. Una desviación grande significa una serie con picos o muy irregular.">Desv. estándar</Help>
            </th>
            <th className="num">
              <Help tip="Coeficiente de variación = desviación ÷ promedio. Permite comparar qué tan volátiles son temas de tamaños distintos.">CV</Help>
            </th>
            <th className="num">Máximo</th>
            <th className="num">
              <Help tip="Periodos que se salen mucho de lo normal (z-score ≥ umbral) comparados con su línea base.">Picos</Help>
            </th>
            <th className="num">
              <Help tip={`Cuántos ${p.many} tardó el pico más grande en bajar a la mitad del camino hacia su línea base. Mide qué tan rápido se enfría el interés.`}>
                Vida media
              </Help>
            </th>
            <th className="num">
              <Help tip={`Suma de los últimos ${n} ${p.many} contra los ${n} anteriores.`}>Cambio reciente</Help>
            </th>
          </tr>
        </thead>
        <tbody>
          {items.map(({ key, label, color, analysis: a }) => (
            <tr key={key}>
              <td>
                <SeriesCell color={color} label={label} />
              </td>
              {!a ? (
                <td colSpan={showTotal ? 9 : 8} className="note">
                  Sin datos en este rango
                </td>
              ) : (
                <>
                  {showTotal && <td className="num">{fmtInt(a.summary.total)}</td>}
                  <td className="num">{format(a.summary.mean)}</td>
                  <td className="num">{format(a.summary.median)}</td>
                  <td className="num">{format(a.summary.stdDev)}</td>
                  <td className="num">{fmtDec(a.summary.cv)}</td>
                  <td className="num">
                    {format(a.summary.max)}
                    <div className="note">{fmtDate(a.summary.maxDate, granularity)}</div>
                  </td>
                  <td className="num">{a.spikes.length}</td>
                  <td className="num">{a.halfLife == null ? '—' : `${a.halfLife} ${a.halfLife === 1 ? p.one : p.many}`}</td>
                  <td className="num">
                    <Delta value={a.change} format={(v) => fmtPct(Math.abs(v))} />
                  </td>
                </>
              )}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  )
}

// Búsqueda de noticias en Google alrededor de la fecha del pico: "¿qué pasó ese día?"
function newsUrl(label, date) {
  const us = (s) => {
    const [y, m, d] = s.slice(0, 10).split('-')
    return `${Number(m)}/${Number(d)}/${y}`
  }
  const params = new URLSearchParams({
    q: label,
    tbm: 'nws',
    tbs: `cdr:1,cd_min:${us(addDays(date.slice(0, 10), -3))},cd_max:${us(addDays(date.slice(0, 10), 1))}`,
  })
  return `https://www.google.com/search?${params}`
}

export function SpikesTable({ items, granularity, format = fmtInt, limit = 25 }) {
  const rows = items
    .flatMap(({ key, label, color, analysis }) => (analysis?.spikes ?? []).map((s) => ({ ...s, key, label, color })))
    .sort((a, b) => b.date.localeCompare(a.date))
  if (!rows.length) {
    return <p className="note">No hay picos con este umbral. Prueba bajarlo o ampliar el rango de fechas.</p>
  }
  return (
    <div className="table-wrap">
      <table>
        <thead>
          <tr>
            <th>Fecha</th>
            <th>Serie</th>
            <th className="num">Valor</th>
            <th className="num">
              <Help tip="Nivel normal antes del pico: mediana (o promedio) de los periodos anteriores.">Línea base</Help>
            </th>
            <th className="num">
              <Help tip="Cuántas veces la línea base alcanzó el pico.">Veces</Help>
            </th>
            <th className="num">
              <Help tip="Cuántas desviaciones se alejó el pico de lo normal. Más de 3 es muy raro por puro azar.">z</Help>
            </th>
            <th>Contexto</th>
          </tr>
        </thead>
        <tbody>
          {rows.slice(0, limit).map((s) => (
            <tr key={`${s.key}-${s.date}`}>
              <td>{fmtDate(s.date, granularity)}</td>
              <td>
                <SeriesCell color={s.color} label={s.label} />
              </td>
              <td className="num">{format(s.value)}</td>
              <td className="num">{format(s.baseline)}</td>
              <td className="num">{fmtRatio(s.ratio)}</td>
              <td className="num">{fmtDec(s.z)}</td>
              <td>
                <a href={newsUrl(s.label, s.date)} target="_blank" rel="noreferrer">
                  ¿Qué pasó?
                </a>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
      {rows.length > limit && <p className="note">Mostrando los {limit} más recientes de {rows.length}.</p>}
    </div>
  )
}

export function CorrelationTable({ items, matrix }) {
  return (
    <div className="table-wrap">
      <table>
        <thead>
          <tr>
            <th />
            {items.map((it) => (
              <th key={it.key} className="num">
                <SeriesCell color={it.color} label={it.label} />
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {items.map((row, i) => (
            <tr key={row.key}>
              <td>
                <SeriesCell color={row.color} label={row.label} />
              </td>
              {items.map((col, j) => (
                <td key={col.key} className="num">
                  {i === j ? '—' : fmtDec(matrix[i][j])}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  )
}

// Vista de tabla de los datos graficados (lo más reciente primero).
export function DataTable({ dates, series, granularity, format = fmtInt, limit = 400 }) {
  const idx = dates.map((_, i) => i).reverse().slice(0, limit)
  return (
    <div className="table-wrap" style={{ maxHeight: 420, overflowY: 'auto' }}>
      <table>
        <thead>
          <tr>
            <th>Fecha</th>
            {series.map((s) => (
              <th key={s.key} className="num">
                <SeriesCell color={s.color} label={s.label} />
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {idx.map((i) => (
            <tr key={dates[i]}>
              <td>{fmtDate(dates[i], granularity)}</td>
              {series.map((s) => (
                <td key={s.key} className="num">
                  {format(s.values[i])}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
      {dates.length > limit && <p className="note">Mostrando {limit} de {fmtCompact(dates.length)} filas. Descarga el CSV para verlas todas.</p>}
    </div>
  )
}
