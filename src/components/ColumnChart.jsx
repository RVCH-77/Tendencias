import { Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts'
import { fmtCompact, fmtInt } from '../utils/format.js'

function ColumnTooltip({ active, payload, unit }) {
  if (!active || !payload?.length) return null
  const d = payload[0].payload
  return (
    <div className="tooltip">
      <div className="tooltip-date">{d.full ?? d.label}</div>
      <div className="tooltip-row">
        <span className="line-key" style={{ background: payload[0].color }} />
        <strong>{fmtInt(d.value)}</strong>
        <span className="tooltip-label">{unit}</span>
      </div>
    </div>
  )
}

// Columnas de una sola serie (conteos por día/mes). data: [{ label, full?, value }]
export default function ColumnChart({ data, color, unit = '', height = 180 }) {
  return (
    <ResponsiveContainer width="100%" height={height}>
      <BarChart data={data} margin={{ top: 8, right: 4, bottom: 0, left: 0 }} barCategoryGap="20%">
        <CartesianGrid vertical={false} stroke="var(--grid)" />
        <XAxis dataKey="label" tickLine={false} axisLine={{ stroke: 'var(--axis)' }} tick={{ fill: 'var(--muted)', fontSize: 11 }} interval="preserveStartEnd" minTickGap={12} />
        <YAxis tickFormatter={fmtCompact} tickLine={false} axisLine={false} tick={{ fill: 'var(--muted)', fontSize: 11 }} width={36} allowDecimals={false} />
        <Tooltip content={<ColumnTooltip unit={unit} />} cursor={{ fill: 'var(--surface-2)' }} isAnimationActive={false} />
        <Bar dataKey="value" fill={color} radius={[4, 4, 0, 0]} maxBarSize={24} isAnimationActive={false} />
      </BarChart>
    </ResponsiveContainer>
  )
}
