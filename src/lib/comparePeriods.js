// Periodos de "Comparar términos" y sus límites. Los comparten la página y el servidor
// (server/services/compareService.js). Sin dependencias: se puede importar de los dos lados.
//
//   time: el periodo como lo pide Google Trends · step: cada cuánto viene un punto de la gráfica

export const COMPARE_PERIODS = [
  { value: '7d', label: '7 días', time: 'now 7-d', step: 'hora' },
  { value: '30d', label: '30 días', time: 'today 1-m', step: 'dia' },
  { value: '90d', label: '90 días', time: 'today 3-m', step: 'dia' },
  { value: '12m', label: '12 meses', time: 'today 12-m', step: 'semana' },
  { value: '5a', label: '5 años', time: 'today 5-y', step: 'semana' },
]
export const DEFAULT_COMPARE_PERIOD = '7d'
export const comparePeriod = (value) => COMPARE_PERIODS.find((p) => p.value === value)

export const MAX_TERMS = 5 // lo más que Google Trends compara a la vez
export const TERM_MAX = 60 // letras por término
