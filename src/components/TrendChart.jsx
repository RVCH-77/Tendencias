import { CartesianGrid, Line, LineChart, ReferenceArea, ReferenceDot, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts'
import { diffDays } from '../utils/dates.js'
import { fmtAxisDate, fmtCompact, fmtDate } from '../utils/format.js'

function ChartTooltip({ active, payload, label, series, granularity, format, markers }) {
  if (!active || !payload?.length) return null
  const row = payload[0].payload
  return (
    <div className="tooltip">
      <div className="tooltip-date">{fmtDate(label, granularity)}</div>
      {series.map((s) => (
        <div className="tooltip-row" key={s.key}>
          <span className="line-key" style={{ background: s.color }} />
          <strong>{format(row[s.key])}</strong>
          <span className="tooltip-label">{s.label}</span>
          {markers?.[s.key]?.has(label) && <span className="tooltip-flag">pico</span>}
        </div>
      ))}
    </div>
  )
}

// Marcas del eje logarítmico: potencias de 10 (y 2×, 5× si el rango es corto).
function logTicks(min, max) {
  const ticks = []
  for (let p = Math.floor(Math.log10(min)); p <= Math.ceil(Math.log10(max)); p++) ticks.push(10 ** p)
  if (ticks.length <= 3) {
    return ticks.flatMap((t) => [t, 2 * t, 5 * t]).filter((t) => t >= min / 2 && t <= max * 2)
  }
  return ticks
}

/**
 * Gráfica de líneas en el tiempo.
 * rows:    [{ date, [serie.key]: número | null }]
 * series:  [{ key, label, color }]
 * markers: { [serie.key]: Set(fechas con pico) }
 * highlightFrom: fecha desde la que se sombrea el fondo (el periodo elegido)
 */
export default function TrendChart({ rows, series, granularity = 'dia', yScale = 'linear', format = fmtCompact, markers, height = 340, labelMax = true, highlightFrom }) {
  const isLog = yScale === 'log'
  const plotRows = isLog
    ? rows.map((r) => Object.fromEntries(Object.entries(r).map(([k, v]) => [k, k !== 'date' && !(v > 0) ? null : v])))
    : rows

  const values = plotRows.flatMap((r) => series.map((s) => r[s.key])).filter((v) => v != null)
  if (!values.length) return <div className="chart-empty">Sin datos para este rango.</div>
  const max = Math.max(...values)
  const min = Math.min(...values)
  const spanDays = diffDays(plotRows[0].date.slice(0, 10), plotRows.at(-1).date.slice(0, 10))

  // Solo se etiqueta el máximo cuando hay una sola serie (con varias se encimarían).
  let maxPoint = null
  if (labelMax && series.length === 1) {
    const k = series[0].key
    const i = plotRows.reduce((best, r, j) => (r[k] != null && (best < 0 || r[k] > plotRows[best][k]) ? j : best), -1)
    if (i >= 0) {
      const pos = i / Math.max(plotRows.length - 1, 1)
      maxPoint = { date: plotRows[i].date, value: plotRows[i][k], position: pos > 0.85 ? 'left' : pos < 0.15 ? 'right' : 'top' }
    }
  }

  const spikeDots = series.flatMap((s) =>
    plotRows
      .filter((r) => markers?.[s.key]?.has(r.date) && r[s.key] != null)
      .map((r) => ({ key: `${s.key}-${r.date}`, x: r.date, y: r[s.key], color: s.color })),
  )

  return (
    <ResponsiveContainer width="100%" height={height}>
      <LineChart data={plotRows} margin={{ top: 24, right: 24, bottom: 4, left: 0 }}>
        <CartesianGrid vertical={false} stroke="var(--grid)" strokeWidth={1} />
        {highlightFrom && (
          <ReferenceArea x1={highlightFrom} x2={plotRows.at(-1).date} fill="var(--surface-3)" fillOpacity={0.7} ifOverflow="hidden" />
        )}
        <XAxis
          dataKey="date"
          tickFormatter={(d) => fmtAxisDate(d, granularity, spanDays)}
          minTickGap={48}
          tickLine={false}
          axisLine={{ stroke: 'var(--axis)' }}
          tick={{ fill: 'var(--muted)', fontSize: 12 }}
          tickMargin={8}
        />
        <YAxis
          scale={isLog ? 'log' : 'auto'}
          domain={isLog ? [min, max] : [0, 'auto']}
          ticks={isLog ? logTicks(min, max) : undefined}
          allowDataOverflow={isLog}
          tickFormatter={fmtCompact}
          tickLine={false}
          axisLine={false}
          tick={{ fill: 'var(--muted)', fontSize: 12 }}
          width={52}
        />
        <Tooltip
          content={<ChartTooltip series={series} granularity={granularity} format={format} markers={markers} />}
          cursor={{ stroke: 'var(--axis)', strokeWidth: 1 }}
          isAnimationActive={false}
        />
        {series.map((s) => (
          <Line
            key={s.key}
            type="linear"
            dataKey={s.key}
            name={s.label}
            stroke={s.color}
            strokeWidth={2}
            strokeLinejoin="round"
            strokeLinecap="round"
            dot={false}
            activeDot={{ r: 4, fill: s.color, stroke: 'var(--surface)', strokeWidth: 2 }}
            connectNulls={false}
            isAnimationActive={false}
          />
        ))}
        {spikeDots.map((d) => (
          <ReferenceDot key={d.key} x={d.x} y={d.y} r={4.5} fill={d.color} stroke="var(--surface)" strokeWidth={2} ifOverflow="visible" />
        ))}
        {maxPoint && (
          <ReferenceDot
            x={maxPoint.date}
            y={maxPoint.value}
            r={0}
            ifOverflow="visible"
            label={{
              value: `Máx. ${format(maxPoint.value)} · ${fmtDate(maxPoint.date, granularity)}`,
              position: maxPoint.position,
              offset: 10,
              fill: 'var(--text-2)',
              fontSize: 12,
            }}
          />
        )}
      </LineChart>
    </ResponsiveContainer>
  )
}
