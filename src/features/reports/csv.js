import { diffDays, fromDate } from '../../utils/dates.js'
import { median } from '../../lib/stats.js'

// Parser CSV mínimo que respeta comillas ("+1,250%" es un solo campo).
export function parseCsv(text) {
  const rows = []
  let row = []
  let field = ''
  let quoted = false
  const src = text.replace(/^﻿/, '')
  for (let i = 0; i < src.length; i++) {
    const c = src[i]
    if (quoted) {
      if (c === '"' && src[i + 1] === '"') { field += '"'; i++ }
      else if (c === '"') quoted = false
      else field += c
    } else if (c === '"') quoted = true
    else if (c === ',') { row.push(field); field = '' }
    else if (c === '\n' || c === '\r') {
      if (c === '\r' && src[i + 1] === '\n') i++
      row.push(field)
      rows.push(row)
      row = []
      field = ''
    } else field += c
  }
  if (field || row.length) { row.push(field); rows.push(row) }
  return rows.map((r) => r.map((f) => f.trim()))
}

// Acepta 2024-09-15, 2024-09, 2024-09-15T14 y formatos que entienda Date ("Sep 15, 2024").
function parseDate(s) {
  let m = s.match(/^(\d{4}-\d{2}-\d{2})(?:T(\d{2}))?/)
  if (m) return m[2] ? `${m[1]}T${m[2]}` : m[1]
  m = s.match(/^(\d{4}-\d{2})$/)
  if (m) return `${m[1]}-01`
  m = s.match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})$/) // dd/mm/aaaa
  if (m) return `${m[3]}-${m[2].padStart(2, '0')}-${m[1].padStart(2, '0')}`
  const t = Date.parse(s)
  if (!Number.isNaN(t) && /\d{4}/.test(s)) {
    const d = new Date(t)
    return fromDate(new Date(Date.UTC(d.getFullYear(), d.getMonth(), d.getDate())))
  }
  return null
}

function parseTrendsValue(s) {
  if (s === '' || s == null) return null
  if (s.startsWith('<')) return 0.5 // Google escribe "<1" cuando el interés es casi nulo
  const n = Number(s.replace(/[^\d.-]/g, ''))
  return Number.isFinite(n) ? n : null
}

function guessGranularity(dates) {
  if (dates[0].includes('T')) return 'hora'
  const gaps = dates.slice(1).map((d, i) => diffDays(dates[i], d))
  const g = median(gaps) ?? 1
  if (g >= 28) return 'mes'
  if (g >= 7) return 'semana'
  return 'dia'
}

// Lee un CSV exportado de Google Trends. Soporta dos tipos de archivo:
//  - "Interés a lo largo del tiempo" → { kind: 'timeline', dates, series, granularity }
//  - "Búsquedas/Consultas relacionadas" → { kind: 'related', sections: [{ title, rows }] }
export function parseGoogleTrends(text) {
  const rows = parseCsv(text).filter((r) => r.some((f) => f !== ''))
  const firstDataRow = rows.findIndex((r) => r.length >= 2 && parseDate(r[0]))

  if (firstDataRow > 0) {
    const header = rows[firstDataRow - 1]
    const data = rows.slice(firstDataRow).filter((r) => parseDate(r[0]))
    const dates = data.map((r) => parseDate(r[0]))
    const series = header.slice(1).map((name, c) => {
      const m = name.match(/^(.*?):\s*\((.*)\)$/)
      return {
        label: m ? m[1] : name,
        region: m ? m[2] : '',
        values: data.map((r) => parseTrendsValue(r[c + 1])),
      }
    })
    return { kind: 'timeline', dates, series, granularity: guessGranularity(dates) }
  }

  // Consultas relacionadas: bloques que empiezan con una fila de una sola celda (TOP, RISING…)
  const sections = []
  let current = null
  for (const r of rows) {
    const cells = r.filter((f) => f !== '')
    if (cells.length === 1 && !/^(categor|category)/i.test(cells[0])) {
      current = { title: cells[0], rows: [] }
      sections.push(current)
    } else if (current && cells.length >= 2) {
      current.rows.push({ query: cells[0], value: cells.slice(1).join(',') })
    }
  }
  const withRows = sections.filter((s) => s.rows.length)
  if (withRows.length) return { kind: 'related', sections: withRows }

  throw new Error('No reconozco el formato. Exporta "Interés a lo largo del tiempo" o "Consultas relacionadas" desde Google Trends.')
}

export function toCsv(header, rows) {
  const esc = (v) => {
    let s = v == null ? '' : String(v)
    // Un texto que empieza con = + - @ (p. ej. una búsqueda de Google) Excel lo ejecutaría como
    // fórmula: se le antepone un apóstrofo. Los números se quedan como están.
    if (typeof v === 'string' && /^[=+\-@\t\r]/.test(s)) s = `'${s}`
    return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s
  }
  return [header, ...rows].map((r) => r.map(esc).join(',')).join('\n')
}

export function downloadCsv(filename, header, rows) {
  const blob = new Blob(['\ufeff' + toCsv(header, rows)], { type: 'text/csv;charset=utf-8' })
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url
  a.download = filename
  a.click()
  URL.revokeObjectURL(url)
}

// Genera un CSV analítico estructurado (multi-sección) con los datos reales seleccionados.
export function buildRichReportCsv(report) {
  const lines = []
  const pushSection = (heading, header, rows) => {
    lines.push(toCsv([`=== ${heading} ===`], []))
    if (header?.length) lines.push(toCsv(header, rows))
    else lines.push(...rows.map((r) => toCsv(r, [])))
    lines.push('')
  }

  // Encabezado ejecutivo
  pushSection('REPORTE EJECUTIVO', ['Campo', 'Valor'], [
    ['Título', report.title],
    ['Subtítulo', report.subtitle],
    ...(report.executiveSummary ? [['Síntesis ejecutiva', report.executiveSummary]] : []),
    ...(report.notes ? [['Notas', report.notes]] : []),
    ...report.metaRows,
  ])

  if (report.sections.summaryKpis && report.kpis.length) {
    pushSection(
      'INDICADORES CLAVE (KPIs)',
      ['Indicador', 'Valor', 'Detalle'],
      report.kpis.map((k) => [k.label, k.value, k.sub]),
    )
  }

  if (report.sections.alertsAndMeta && report.alerts.length) {
    pushSection(
      'ALERTAS ACTIVAS',
      ['Severidad', 'Alerta', 'Detalle'],
      report.alerts.map((a) => [a.severity, a.title, a.detail]),
    )
  }

  if (report.sections.categoryChart && report.categories.length) {
    pushSection(
      'CATEGORÍAS',
      ['Posicion', 'Categoria', 'Participacion_Pct', 'Participacion_Anterior_Pct', 'Variacion_Pct', 'Estados_Hora'],
      report.categories.map((c) => [
        c.rank,
        c.label,
        Number(c.sharePct.toFixed(1)),
        c.prevSharePct != null ? Number(c.prevSharePct.toFixed(1)) : '',
        c.changePct != null ? Number(c.changePct.toFixed(1)) : '',
        Math.round(c.recent),
      ]),
    )
  }

  if (report.sections.topicsTable && report.topics.length) {
    const header = [
      'Posicion', 'Tema', 'Categoria', 'Estado', 'Fuentes_Count', 'Trafico_Aprox',
      'Variacion_Pct', 'Estados_Count', 'Principales_Estados', 'Descripcion_Contexto', 'Titular', 'Medio',
    ]
    if (report.includeLinks) header.push('Enlace')
    pushSection(
      'TEMAS Y TENDENCIAS',
      header,
      report.topics.map((t) => {
        const row = [
          t.rank, t.topic, t.category, t.status, t.sourcesCount, t.traffic ?? '',
          t.changePct ?? '', t.statesCount ?? '', t.statesText, t.description || '', t.headline, t.outlet,
        ]
        if (report.includeLinks) row.push(t.url)
        return row
      }),
    )
  }

  if (report.sections.demographicsEstimated) {
    const d = report.demographics
    pushSection('DEMOGRAFIA ESTIMADA (ENDUTIH / INEGI)', ['Tipo', 'Segmento', 'Porcentaje_Pct'], [
      ['Sexo', 'Hombres', d.menPct],
      ['Sexo', 'Mujeres', d.womenPct],
      ...d.ages.map((a) => ['Edad', a.bracket, a.pct]),
    ])
  }

  if (report.sections.zonesBreakdown && report.zones.length) {
    pushSection(
      `ZONAS MUNICIPALES (${report.zonesMunicipality || report.geoLabel})`,
      ['Zona', 'Actividad_Pct', 'Notas_Recientes', 'Volumen_Mensual', 'Temas_Detectados'],
      report.zones.map((z) => [z.label, z.activityScore, z.newsCount, z.searchVolume ?? '', z.topTopics]),
    )
  }

  return lines.join('\n')
}

export function downloadRichReportCsv(filename, report) {
  const blob = new Blob(['\ufeff' + buildRichReportCsv(report)], { type: 'text/csv;charset=utf-8' })
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url
  a.download = filename
  document.body.appendChild(a)
  a.click()
  a.remove()
  setTimeout(() => URL.revokeObjectURL(url), 1000)
}
