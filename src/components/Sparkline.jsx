// Mini gráfica de tendencia para tablas. Decorativa: los valores están en la tabla.
export default function Sparkline({ values, width = 96, height = 28, color = 'var(--series-1)' }) {
  const pts = values.map((v, i) => [i, v]).filter(([, v]) => v != null)
  if (pts.length < 2) return null
  const max = Math.max(...pts.map(([, v]) => v))
  const min = Math.min(...pts.map(([, v]) => v))
  const pad = 4
  const x = (i) => pad + (i / (values.length - 1)) * (width - pad * 2)
  const y = (v) => height - pad - ((v - min) / (max - min || 1)) * (height - pad * 2)
  const [li, lv] = pts.at(-1)
  return (
    <svg width={width} height={height} aria-hidden="true" style={{ display: 'block', overflow: 'visible' }}>
      <polyline
        points={pts.map(([i, v]) => `${x(i)},${y(v)}`).join(' ')}
        fill="none"
        stroke={color}
        strokeWidth={2}
        strokeLinejoin="round"
        strokeLinecap="round"
      />
      <circle cx={x(li)} cy={y(lv)} r={3.5} fill={color} stroke="var(--surface)" strokeWidth={2} />
    </svg>
  )
}
