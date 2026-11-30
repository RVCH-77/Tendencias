// Movimiento de las tendencias (alcance 2.5): con el historial que el servidor guarda cada hora
// (en qué estados es tendencia cada tema) compara el periodo actual con el anterior del mismo
// largo y clasifica cada tema. La medida es "estados-hora": cuántos estados lo tenían en
// tendencia, sumado hora por hora. Lo usan el servidor (trendHistoryService.movers) y las pruebas.
//
//   nuevo         no aparecía en el periodo anterior
//   disminuyendo  el periodo actual es < 2/3 del anterior
//   y si no bajó, según su forma dentro del periodo actual (nivel de los últimos tramos contra
//   su máximo del periodo):
//   subiendo      sigue cerca de su máximo (≥ 85 %) y creció ≥ 50 % contra el anterior
//   estable       sigue cerca de su máximo, sin crecer tanto
//   pico          ya pasó su máximo y empieza a bajar (entre 50 % y 85 % del máximo)
//   perdiendo     cayó a menos de la mitad de su máximo: está perdiendo relevancia

export const MOMENTUM = {
  subiendo: { label: 'En crecimiento', short: 'Subiendo', icon: 'trending', tone: 'up', tip: 'Creció al menos 50 % contra el periodo anterior y sigue cerca de su máximo.' },
  nuevo: { label: 'Nuevas', short: 'Nuevo', icon: 'flame', tone: 'up', tip: 'No era tendencia en ningún estado durante el periodo anterior.' },
  pico: { label: 'En su punto máximo', short: 'Pico', icon: 'flame', tone: 'warn', tip: 'Alcanzó su máximo en este periodo y empieza a bajar (entre 50 % y 85 % de su máximo).' },
  estable: { label: 'Estables', short: 'Estable', icon: 'clock', tone: 'flat', tip: 'Se mantiene en un nivel parecido al del periodo anterior.' },
  disminuyendo: { label: 'En disminución', short: 'Bajando', icon: 'down', tone: 'down', tip: 'Tiene menos de 2/3 de la presencia que tuvo en el periodo anterior.' },
  perdiendo: { label: 'Perdiendo relevancia', short: 'Perdiendo', icon: 'down', tone: 'down', tip: 'Sigue igual o arriba del periodo anterior, pero ya cayó a menos de la mitad de su máximo.' },
}
export const MOMENTUM_ORDER = ['subiendo', 'nuevo', 'pico', 'estable', 'disminuyendo', 'perdiendo']

// Ventanas por periodo: largo del periodo actual y tamaño de cada tramo de la serie.
const HOUR = 3_600_000
export const MOMENTUM_WINDOWS = {
  dia: { span: 24 * HOUR, step: HOUR },
  semana: { span: 7 * 24 * HOUR, step: 24 * HOUR },
  mes: { span: 30 * 24 * HOUR, step: 24 * HOUR },
}

const sum = (xs) => xs.reduce((a, b) => a + b, 0)

/**
 * series: estados-hora por tramo, primero los del periodo anterior y luego los del actual (mismo
 *   número de tramos cada uno). prevKnown: si el historial cubre todo el periodo anterior (si no,
 *   no se puede decir "nuevo" ni "en disminución").
 * → { status, recent, prev, change }
 */
export function classifyMomentum(series, { prevKnown = true } = {}) {
  const n = Math.floor(series.length / 2)
  const prevPart = series.slice(0, n)
  const recentPart = series.slice(n)
  const recent = sum(recentPart)
  const prev = sum(prevPart)
  const change = prevKnown && prev > 0 ? recent / prev - 1 : null
  const result = (status) => ({ status, recent, prev: prevKnown ? prev : null, change })

  if (prevKnown && prev === 0) return result('nuevo')
  if (prevKnown && recent < (2 / 3) * prev) return result('disminuyendo')

  // Se suaviza con un promedio móvil de k tramos (1/8 del periodo; con horas, 3) para que una
  // hora suelta no decida. Nivel actual = último punto suavizado; se compara con el máximo
  // suavizado (así un tema que apenas apareció en la última hora no parece ir de bajada).
  const k = Math.max(1, Math.round(recentPart.length / 8))
  const smooth = recentPart.map((_, i) => sum(recentPart.slice(Math.max(0, i - k + 1), i + 1)) / k)
  const level = smooth[smooth.length - 1]
  const max = Math.max(...smooth)
  if (max <= 0) return result('disminuyendo')
  const share = level / max
  if (share >= 0.85) return result(change != null && change >= 0.5 ? 'subiendo' : 'estable')
  if (share >= 0.5) return result('pico')
  return result('perdiendo')
}
