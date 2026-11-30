// Mini columnas (p. ej. 7 días de un hashtag). El último periodo va en color pleno y los
// anteriores atenuados. Decorativo: el valor principal siempre está escrito al lado.
export default function MiniBars({ values, labels = [], color = 'var(--src)', width = 76, height = 26 }) {
  const n = values.length
  if (!n) return null
  const max = Math.max(...values, 1)
  const gap = 2
  const bw = Math.min(8, (width - gap * (n - 1)) / n)
  const total = bw * n + gap * (n - 1)
  return (
    <svg width={total} height={height} className="minibars">
      {values.map((v, i) => {
        const h = Math.max(2, (v / max) * height)
        return (
          <rect key={i} x={i * (bw + gap)} y={height - h} width={bw} height={h} rx={Math.min(2, bw / 2)} fill={color} opacity={i === n - 1 ? 1 : 0.35}>
            <title>{`${labels[i] ?? ''} ${v}`.trim()}</title>
          </rect>
        )
      })}
    </svg>
  )
}
