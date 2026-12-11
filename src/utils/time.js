const rtf = new Intl.RelativeTimeFormat('es', { numeric: 'auto', style: 'short' })

// "hace 5 min", "hace 3 h", "ayer"…
export function timeAgo(date, now = Date.now()) {
  if (!date) return ''
  const d = date instanceof Date ? date : new Date(date)
  const ms = d.getTime()
  if (Number.isNaN(ms)) return ''
  const s = Math.round((ms - now) / 1000)
  const abs = Math.abs(s)
  if (abs < 60) return 'justo ahora'
  if (abs < 3600) return rtf.format(Math.round(s / 60), 'minute')
  if (abs < 86400) return rtf.format(Math.round(s / 3600), 'hour')
  if (abs < 86400 * 30) return rtf.format(Math.round(s / 86400), 'day')
  return rtf.format(Math.round(s / (86400 * 30)), 'month')
}
