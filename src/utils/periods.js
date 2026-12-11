// Filtro de tiempo que comparten las pantallas. Cada fuente lo traduce a lo que acepta
// (Reddit: t=day/week/month, Google Noticias: when:1d/7d/30d, Wikipedia: días sumados…).
export const PERIODS = [
  { value: 'dia', label: 'Hoy', text: 'hoy', days: 1 },
  { value: 'semana', label: 'Esta semana', text: 'esta semana', days: 7 },
  { value: 'mes', label: 'Último mes', text: 'el último mes', days: 30 },
]

export const periodInfo = (value) => PERIODS.find((p) => p.value === value) ?? PERIODS[0]
