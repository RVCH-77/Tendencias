// Módulo de dominio REPORTES (configuración acotada para PDF y Excel).
export * from './csv.js'
export * from './xlsx.js'

export const REPORT_FORMATS = Object.freeze([
  { id: 'xlsx', label: 'Excel (.xlsx)', ready: true },
  { id: 'pdf', label: 'PDF (.pdf)', ready: false },
  { id: 'csv', label: 'CSV (.csv)', ready: true },
])

export const DEFAULT_REPORT_CONFIG = Object.freeze({
  format: 'xlsx',
  orientation: 'landscape', // 'portrait' | 'landscape'
  paperSize: 'letter', // 'letter' | 'a4'
  sections: {
    summaryKpis: true,
    categoryChart: true,
    topicsTable: true,
    demographicsEstimated: true,
  },
})
