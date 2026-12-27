// Módulo de dominio REPORTES (Excel ejecutivo multi-hoja, PDF vectorial imprimible y CSV analítico).
export * from './csv.js'
export * from './xlsx.js'
export * from './reportBuilder.js'
export * from './pdfReport.js'

export const REPORT_FORMATS = Object.freeze([
  {
    id: 'xlsx',
    label: 'Excel (.xlsx)',
    description: 'Libro multi-hoja con banner, KPIs, filtros, cebra y colores de variación.',
    ready: true,
  },
  {
    id: 'pdf',
    label: 'PDF ejecutivo (.pdf)',
    description: 'Vista editorial clara con gráficas vectoriales SVG y diseño listo para imprimir.',
    ready: true,
  },
  {
    id: 'csv',
    label: 'CSV analítico (.csv)',
    description: 'Archivo UTF-8 estructurado por bloques con todos los datos y KPIs.',
    ready: true,
  },
])

export const DEFAULT_REPORT_CONFIG = Object.freeze({
  format: 'xlsx',
  orientation: 'landscape', // 'portrait' | 'landscape'
  paperSize: 'letter', // 'letter' | 'a4'
  customTitle: '',
  customNotes: '',
  maxTopics: 30,
  includeLinks: true,
  sections: {
    summaryKpis: true,
    categoryChart: true,
    topicsTable: true,
    demographicsEstimated: true,
    zonesBreakdown: true,
    alertsAndMeta: true,
  },
})
