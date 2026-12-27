import assert from 'node:assert/strict'
import { test } from 'node:test'
import { buildReportPayload } from './reportBuilder.js'
import { buildExecutiveSheets, buildXlsx } from './xlsx.js'
import { buildRichReportCsv } from './csv.js'
import { buildPdfReportHtml } from './pdfReport.js'

const SAMPLE_LIVE = {
  categories: [
    { id: 'deportes', label: 'Deportes', sharePct: 42.5, prevSharePct: 35.0, changePct: 21.4, recent: 120, prev: 90 },
    { id: 'politica', label: 'Política', sharePct: 28.0, prevSharePct: 30.0, changePct: -6.7, recent: 80, prev: 85 },
  ],
  summary: [
    { topic: 'Selección Mexicana', status: 'subiendo', sources: ['google', 'news'], category: 'deportes', traffic: 50000 },
  ],
  headlines: {
    'Selección Mexicana': { title: 'Lista convocatoria', outlet: 'ESPN', url: 'https://example.com/nota' },
  },
  movers: [
    { title: 'Selección Mexicana', status: 'subiendo', category: 'deportes', change: 0.45, states: [{ code: 'MX-JAL', hours: 10 }, { code: 'MX-DIF', hours: 12 }] },
  ],
  alerts: [{ severity: 'alta', title: 'Pico en Deportes', detail: 'Subió +21.4%' }],
  zones: {
    municipalityName: 'Guadalajara',
    zones: [
      { id: 'centro', label: 'Zona Centro', activityScore: 100, newsCount: 4, searchVolume: 1200, topics: [{ term: 'Obras' }] },
      { id: 'norte', label: 'Zona Norte', activityScore: 50, newsCount: 2, searchVolume: 600, topics: [] },
    ],
  },
}

test('reportBuilder: construye payload completo con datos reales', () => {
  const report = buildReportPayload({
    contextLabel: 'Pulso',
    filters: { country: 'MX', state: 'MX-JAL', city: 'Guadalajara', period: 'dia', platform: 'all' },
    config: {
      customTitle: 'Informe Guadalajara',
      customNotes: 'Conclusión clave.',
      orientation: 'landscape',
      paperSize: 'letter',
      sections: { summaryKpis: true, categoryChart: true, topicsTable: true, demographicsEstimated: true, zonesBreakdown: true, alertsAndMeta: true },
    },
    liveData: SAMPLE_LIVE,
  })
  assert.equal(report.title, 'Informe Guadalajara')
  assert.equal(report.categories.length, 2)
  assert.equal(report.topics.length, 1)
  assert.equal(report.zones.length, 2)
  assert.equal(report.alerts.length, 1)
  assert.equal(report.kpis.length, 4)
  assert.match(report.executiveSummary, /Guadalajara/)
  assert.match(report.executiveSummary, /Selección Mexicana/)
  assert.match(report.topics[0].description, /Cobertura destacada/)
  assert.match(report.topics[0].description, /ESPN/)
})

test('reportes: Excel multi-hoja, CSV enriquecido y PDF HTML con gráficas vectoriales SVG', () => {
  const report = buildReportPayload({
    contextLabel: 'Pulso',
    filters: { country: 'MX', state: 'MX-JAL', city: 'Guadalajara', period: 'dia', platform: 'all' },
    config: {
      orientation: 'landscape',
      paperSize: 'a4',
      sections: { summaryKpis: true, categoryChart: true, topicsTable: true, demographicsEstimated: true, zonesBreakdown: true, alertsAndMeta: true },
    },
    liveData: SAMPLE_LIVE,
  })

  const sheets = buildExecutiveSheets(report)
  assert.equal(sheets.length, 6)
  const zip = buildXlsx(sheets)
  assert.ok(zip instanceof Uint8Array && zip.length > 2000)

  const csv = buildRichReportCsv(report)
  assert.match(csv, /INDICADORES CLAVE/)
  assert.match(csv, /Selección Mexicana/)
  assert.match(csv, /Deportes/)
  assert.match(csv, /Zona Centro/)

  const html = buildPdfReportHtml(report)
  assert.match(html, /@page \{ size: A4 landscape;/)
  assert.match(html, /<svg/)
  assert.match(html, /Selección Mexicana/)
  assert.match(html, /Zona Centro/)
  assert.match(html, /https:\/\/example\.com\/nota/)
})
