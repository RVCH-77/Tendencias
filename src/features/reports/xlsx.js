// Archivos de Excel (.xlsx) sin dependencias (alcance 2.9). Un .xlsx es un ZIP con unos cuantos
// XML; aquí se arma un ZIP "sin comprimir" (método 0), que Excel, LibreOffice y Google Sheets
// abren igual. Los textos van como inlineStr: Excel nunca los evalúa como fórmula.
//
//   buildXlsx([{ name, header, rows, widths? }]) → Uint8Array
//   downloadXlsx('archivo.xlsx', hojas)
//
// rows: arreglos de celdas; número → celda numérica, null/undefined → vacía, lo demás → texto.

const enc = new TextEncoder()

// ---------------------------------------------------------------- ZIP (sin compresión)
const CRC_TABLE = (() => {
  const t = new Uint32Array(256)
  for (let n = 0; n < 256; n++) {
    let c = n
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1
    t[n] = c >>> 0
  }
  return t
})()

export function crc32(bytes) {
  let c = 0xffffffff
  for (let i = 0; i < bytes.length; i++) c = CRC_TABLE[(c ^ bytes[i]) & 0xff] ^ (c >>> 8)
  return (c ^ 0xffffffff) >>> 0
}

// files: [{ name, data: Uint8Array }] → Uint8Array
export function zipStore(files) {
  const parts = []
  const central = []
  let offset = 0
  for (const f of files) {
    const name = enc.encode(f.name)
    const crc = crc32(f.data)
    const local = new DataView(new ArrayBuffer(30))
    local.setUint32(0, 0x04034b50, true)
    local.setUint16(4, 20, true) // versión necesaria
    local.setUint16(6, 0x0800, true) // nombres en UTF-8
    local.setUint16(8, 0, true) // sin compresión
    local.setUint32(14, crc, true)
    local.setUint32(18, f.data.length, true)
    local.setUint32(22, f.data.length, true)
    local.setUint16(26, name.length, true)
    parts.push(new Uint8Array(local.buffer), name, f.data)

    const cen = new DataView(new ArrayBuffer(46))
    cen.setUint32(0, 0x02014b50, true)
    cen.setUint16(4, 20, true)
    cen.setUint16(6, 20, true)
    cen.setUint16(8, 0x0800, true)
    cen.setUint32(16, crc, true)
    cen.setUint32(20, f.data.length, true)
    cen.setUint32(24, f.data.length, true)
    cen.setUint16(28, name.length, true)
    cen.setUint32(42, offset, true)
    central.push(new Uint8Array(cen.buffer), name)
    offset += 30 + name.length + f.data.length
  }
  const centralSize = central.reduce((a, b) => a + b.length, 0)
  const end = new DataView(new ArrayBuffer(22))
  end.setUint32(0, 0x06054b50, true)
  end.setUint16(8, files.length, true)
  end.setUint16(10, files.length, true)
  end.setUint32(12, centralSize, true)
  end.setUint32(16, offset, true)
  const all = [...parts, ...central, new Uint8Array(end.buffer)]
  const out = new Uint8Array(all.reduce((a, b) => a + b.length, 0))
  let p = 0
  for (const a of all) {
    out.set(a, p)
    p += a.length
  }
  return out
}

// ---------------------------------------------------------------- hojas
// Quita caracteres de control que XML no admite y escapa los especiales.
const xml = (s) =>
  String(s)
    .replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f￾￿]/g, '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')

// 0 → A, 25 → Z, 26 → AA
export function colName(i) {
  let s = ''
  for (let n = i + 1; n > 0; n = Math.floor((n - 1) / 26)) s = String.fromCharCode(65 + ((n - 1) % 26)) + s
  return s
}

function cell(value, ref, style) {
  const s = style ? ` s="${style}"` : ''
  if (value == null || value === '') return ''
  if (typeof value === 'number') return Number.isFinite(value) ? `<c r="${ref}"${s}><v>${value}</v></c>` : ''
  if (typeof value === 'boolean') return `<c r="${ref}"${s} t="b"><v>${value ? 1 : 0}</v></c>`
  return `<c r="${ref}"${s} t="inlineStr"><is><t xml:space="preserve">${xml(value)}</t></is></c>`
}

// Ancho de columna aproximado según su texto más largo (entre 8 y 60 caracteres).
function autoWidths(header, rows) {
  return header.map((h, c) => {
    const longest = Math.max(String(h ?? '').length, ...rows.slice(0, 500).map((r) => String(r[c] ?? '').length))
    return Math.min(60, Math.max(8, longest + 2))
  })
}

function sheetXml({ title, subtitle, header = [], rows = [], widths, autoFilter = false, zebra = false, rowStyles = null }) {
  const colCount = Math.max(header.length, ...rows.map((r) => r.length), 1)
  const w = widths ?? autoWidths(header.length ? header : (rows[0] ?? []), rows)
  const cols = w.length ? `<cols>${w.map((x, i) => `<col min="${i + 1}" max="${i + 1}" width="${x}" customWidth="1"/>`).join('')}</cols>` : ''

  const outRows = []
  const merges = []
  let rNum = 1

  if (title) {
    outRows.push(`<row r="${rNum}" ht="28" customHeight="1">${cell(title, `A${rNum}`, 2)}</row>`)
    if (colCount > 1) merges.push(`<mergeCell ref="A${rNum}:${colName(colCount - 1)}${rNum}"/>`)
    rNum++
  }
  if (subtitle) {
    outRows.push(`<row r="${rNum}" ht="20" customHeight="1">${cell(subtitle, `A${rNum}`, 3)}</row>`)
    if (colCount > 1) merges.push(`<mergeCell ref="A${rNum}:${colName(colCount - 1)}${rNum}"/>`)
    rNum++
  }
  if (title || subtitle) {
    rNum++ // fila en blanco separadora
  }

  const headerRowNum = header.length ? rNum : 0
  if (header.length) {
    outRows.push(
      `<row r="${rNum}" ht="24" customHeight="1">${header
        .map((v, ci) => cell(v, `${colName(ci)}${rNum}`, 1))
        .join('')}</row>`,
    )
    rNum++
  }

  rows.forEach((r, ri) => {
    const customRowStyle = rowStyles?.[ri]
    const baseStyle = customRowStyle != null ? customRowStyle : zebra && ri % 2 === 1 ? 6 : 0
    const cellsXml = r
      .map((item, ci) => {
        if (item && typeof item === 'object' && !Array.isArray(item) && 'value' in item) {
          return cell(item.value, `${colName(ci)}${rNum}`, item.style ?? baseStyle)
        }
        return cell(item, `${colName(ci)}${rNum}`, baseStyle)
      })
      .join('')
    outRows.push(`<row r="${rNum}">${cellsXml}</row>`)
    rNum++
  })

  const pane = headerRowNum
    ? `<sheetViews><sheetView workbookViewId="0"><pane ySplit="${headerRowNum}" topLeftCell="A${headerRowNum + 1}" activePane="bottomLeft" state="frozen"/></sheetView></sheetViews>`
    : ''
  const mergeXml = merges.length ? `<mergeCells count="${merges.length}">${merges.join('')}</mergeCells>` : ''
  const filterXml =
    autoFilter && headerRowNum && rows.length
      ? `<autoFilter ref="A${headerRowNum}:${colName(colCount - 1)}${headerRowNum + rows.length}"/>`
      : ''

  return `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">${pane}${cols}<sheetData>${outRows.join('')}</sheetData>${mergeXml}${filterXml}</worksheet>`
}

// Nombres de hoja: máximo 31 caracteres, sin : \ / ? * [ ] y sin repetir.
export function sheetNames(names) {
  const used = new Set()
  return names.map((raw, i) => {
    const base = String(raw ?? '').replace(/[:\\/?*[\]]/g, ' ').replace(/^'+|'+$/g, '').trim().slice(0, 31) || `Hoja ${i + 1}`
    let name = base
    for (let n = 2; used.has(name.toLowerCase()); n++) name = `${base.slice(0, 31 - String(n).length - 1)} ${n}`
    used.add(name.toLowerCase())
    return name
  })
}

export function buildXlsx(sheets) {
  if (!sheets.length) throw new Error('El archivo necesita al menos una hoja')
  const names = sheetNames(sheets.map((s) => s.name))
  const files = [
    {
      name: '[Content_Types].xml',
      text:
        '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">' +
        '<Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/>' +
        '<Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/>' +
        '<Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/>' +
        sheets.map((_, i) => `<Override PartName="/xl/worksheets/sheet${i + 1}.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>`).join('') +
        '</Types>',
    },
    {
      name: '_rels/.rels',
      text: '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/></Relationships>',
    },
    {
      name: 'xl/workbook.xml',
      text:
        '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><sheets>' +
        names.map((n, i) => `<sheet name="${xml(n)}" sheetId="${i + 1}" r:id="rId${i + 1}"/>`).join('') +
        '</sheets></workbook>',
    },
    {
      name: 'xl/_rels/workbook.xml.rels',
      text:
        '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">' +
        sheets.map((_, i) => `<Relationship Id="rId${i + 1}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet${i + 1}.xml"/>`).join('') +
        `<Relationship Id="rId${sheets.length + 1}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/></Relationships>`,
    },
    {
      // Estilos ejecutivos:
      // 0 normal · 1 encabezado tabla (navy/blanco) · 2 banner título (índigo/blanco) · 3 subtítulo
      // 4 etiqueta KPI · 5 valor KPI · 6 fila cebra · 7 positivo (verde) · 8 negativo (rojo) · 9 sección
      name: 'xl/styles.xml',
      text:
        '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">' +
        '<fonts count="7">' +
        '<font><sz val="10.5"/><color rgb="FF0F172A"/><name val="Calibri"/></font>' +
        '<font><b/><sz val="10.5"/><color rgb="FFFFFFFF"/><name val="Calibri"/></font>' +
        '<font><b/><sz val="14"/><color rgb="FFFFFFFF"/><name val="Calibri"/></font>' +
        '<font><i/><sz val="10"/><color rgb="FF334155"/><name val="Calibri"/></font>' +
        '<font><b/><sz val="12"/><color rgb="FF0F172A"/><name val="Calibri"/></font>' +
        '<font><b/><sz val="10.5"/><color rgb="FF065F46"/><name val="Calibri"/></font>' +
        '<font><b/><sz val="10.5"/><color rgb="FF991B1B"/><name val="Calibri"/></font>' +
        '</fonts>' +
        '<fills count="9">' +
        '<fill><patternFill patternType="none"/></fill>' +
        '<fill><patternFill patternType="gray125"/></fill>' +
        '<fill><patternFill patternType="solid"><fgColor rgb="FF0F172A"/><bgColor indexed="64"/></patternFill></fill>' +
        '<fill><patternFill patternType="solid"><fgColor rgb="FF1E3A8A"/><bgColor indexed="64"/></patternFill></fill>' +
        '<fill><patternFill patternType="solid"><fgColor rgb="FFEEF2FF"/><bgColor indexed="64"/></patternFill></fill>' +
        '<fill><patternFill patternType="solid"><fgColor rgb="FFF8FAFC"/><bgColor indexed="64"/></patternFill></fill>' +
        '<fill><patternFill patternType="solid"><fgColor rgb="FFD1FAE5"/><bgColor indexed="64"/></patternFill></fill>' +
        '<fill><patternFill patternType="solid"><fgColor rgb="FFFEE2E2"/><bgColor indexed="64"/></patternFill></fill>' +
        '<fill><patternFill patternType="solid"><fgColor rgb="FFE2E8F0"/><bgColor indexed="64"/></patternFill></fill>' +
        '</fills>' +
        '<borders count="2">' +
        '<border><left/><right/><top/><bottom/><diagonal/></border>' +
        '<border><left style="thin"><color rgb="FFE2E8F0"/></left><right style="thin"><color rgb="FFE2E8F0"/></right><top style="thin"><color rgb="FFE2E8F0"/></top><bottom style="thin"><color rgb="FFE2E8F0"/></bottom><diagonal/></border>' +
        '</borders>' +
        '<cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs>' +
        '<cellXfs count="10">' +
        '<xf numFmtId="0" fontId="0" fillId="0" borderId="1" xfId="0" applyFont="1" applyBorder="1"><alignment vertical="center" wrapText="1"/></xf>' +
        '<xf numFmtId="0" fontId="1" fillId="2" borderId="1" xfId="0" applyFont="1" applyFill="1" applyBorder="1" applyAlignment="1"><alignment horizontal="left" vertical="center" wrapText="1"/></xf>' +
        '<xf numFmtId="0" fontId="2" fillId="3" borderId="0" xfId="0" applyFont="1" applyFill="1" applyAlignment="1"><alignment horizontal="left" vertical="center"/></xf>' +
        '<xf numFmtId="0" fontId="3" fillId="4" borderId="1" xfId="0" applyFont="1" applyFill="1" applyBorder="1" applyAlignment="1"><alignment horizontal="left" vertical="center"/></xf>' +
        '<xf numFmtId="0" fontId="0" fillId="5" borderId="1" xfId="0" applyFont="1" applyFill="1" applyBorder="1" applyAlignment="1"><alignment vertical="center"/></xf>' +
        '<xf numFmtId="0" fontId="4" fillId="5" borderId="1" xfId="0" applyFont="1" applyFill="1" applyBorder="1" applyAlignment="1"><alignment vertical="center"/></xf>' +
        '<xf numFmtId="0" fontId="0" fillId="5" borderId="1" xfId="0" applyFont="1" applyFill="1" applyBorder="1" applyAlignment="1"><alignment vertical="center" wrapText="1"/></xf>' +
        '<xf numFmtId="0" fontId="5" fillId="6" borderId="1" xfId="0" applyFont="1" applyFill="1" applyBorder="1" applyAlignment="1"><alignment horizontal="right" vertical="center"/></xf>' +
        '<xf numFmtId="0" fontId="6" fillId="7" borderId="1" xfId="0" applyFont="1" applyFill="1" applyBorder="1" applyAlignment="1"><alignment horizontal="right" vertical="center"/></xf>' +
        '<xf numFmtId="0" fontId="4" fillId="8" borderId="1" xfId="0" applyFont="1" applyFill="1" applyBorder="1" applyAlignment="1"><alignment vertical="center"/></xf>' +
        '</cellXfs>' +
        '</styleSheet>',
    },
    ...sheets.map((s, i) => ({ name: `xl/worksheets/sheet${i + 1}.xml`, text: sheetXml(s) })),
  ]
  return zipStore(files.map((f) => ({ name: f.name, data: enc.encode(f.text) })))
}

export function downloadXlsx(filename, sheets) {
  const blob = new Blob([buildXlsx(sheets)], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' })
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url
  a.download = filename
  document.body.appendChild(a)
  a.click()
  a.remove()
  setTimeout(() => URL.revokeObjectURL(url), 1000)
}

// "Bad Bunny vs Peso Pluma" → "bad-bunny-vs-peso-pluma" (para nombres de archivo).
export const fileSlug = (s) =>
  String(s ?? '')
    .normalize('NFD')
    .replace(/\p{Diacritic}/gu, '')
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 60) || 'reporte'

// Arma un libro Excel ejecutivo multi-hoja a partir del payload normalizado de reportBuilder.js.
export function buildExecutiveSheets(report) {
  const sheets = []
  const bar = (pct, width = 12) => {
    const n = Math.round((Math.max(0, Math.min(100, Number(pct) || 0)) / 100) * width)
    return '█'.repeat(n) + '░'.repeat(Math.max(0, width - n))
  }

  // 1. Resumen Ejecutivo
  if (report.sections.summaryKpis || report.sections.alertsAndMeta) {
    const rows = []
    if (report.sections.summaryKpis) {
      rows.push([{ value: 'INDICADORES CLAVE (KPIs)', style: 9 }, { value: '', style: 9 }, { value: '', style: 9 }])
      for (const k of report.kpis) {
        rows.push([{ value: k.label, style: 4 }, { value: k.value, style: 5 }, k.sub])
      }
      rows.push(['', '', ''])
    }
    if (report.executiveSummary) {
      rows.push([{ value: 'SÍNTESIS EJECUTIVA', style: 9 }, { value: '', style: 9 }, { value: '', style: 9 }])
      rows.push(['Resumen', report.executiveSummary, ''])
      rows.push(['', '', ''])
    }
    if (report.notes) {
      rows.push([{ value: 'NOTAS DEL REPORTE', style: 9 }, { value: '', style: 9 }, { value: '', style: 9 }])
      rows.push(['Observaciones', report.notes, ''])
      rows.push(['', '', ''])
    }
    if (report.sections.alertsAndMeta && report.alerts.length > 0) {
      rows.push([{ value: 'ALERTAS ACTIVAS', style: 9 }, { value: '', style: 9 }, { value: '', style: 9 }])
      for (const a of report.alerts) {
        rows.push([a.severity.toUpperCase(), a.title, a.detail])
      }
      rows.push(['', '', ''])
    }
    rows.push([{ value: 'CONFIGURACIÓN Y FILTROS', style: 9 }, { value: '', style: 9 }, { value: '', style: 9 }])
    for (const [k, v] of report.metaRows) {
      rows.push([k, v, ''])
    }

    sheets.push({
      name: 'Resumen Ejecutivo',
      title: report.title,
      subtitle: report.subtitle,
      header: ['Indicador / Concepto', 'Valor', 'Detalle / Contexto'],
      widths: [28, 34, 48],
      rows,
    })
  }

  // 2. Categorías
  if (report.sections.categoryChart && report.categories.length > 0) {
    sheets.push({
      name: 'Categorías',
      title: 'Participación y Movimiento por Categoría',
      subtitle: `${report.geoLabel} · ${report.periodLabel}`,
      header: ['#', 'Categoría', 'Participación (%)', 'Gráfica', 'Participación ant. (%)', 'Variación (%)', 'Estados-hora'],
      widths: [6, 26, 18, 18, 22, 16, 15],
      autoFilter: true,
      zebra: true,
      rows: report.categories.map((c) => [
        c.rank,
        c.label,
        Number(c.sharePct.toFixed(1)),
        bar(c.sharePct),
        c.prevSharePct != null ? Number(c.prevSharePct.toFixed(1)) : '',
        c.changePct != null
          ? { value: `${c.changePct >= 0 ? '+' : ''}${c.changePct.toFixed(1)}%`, style: c.changePct >= 0 ? 7 : 8 }
          : '',
        Math.round(c.recent),
      ]),
    })
  }

  // 3. Temas y Tendencias
  if (report.sections.topicsTable && report.topics.length > 0) {
    const header = ['#', 'Tema', 'Categoría', 'Estado', 'Fuentes (#)', 'Tráfico aprox.', 'Variación (%)', 'Estados (#)', 'Principales estados', 'Descripción y contexto del tema', 'Titular principal', 'Medio']
    const widths = [6, 30, 20, 14, 12, 15, 14, 12, 32, 54, 42, 22]
    if (report.includeLinks) {
      header.push('Enlace')
      widths.push(42)
    }
    sheets.push({
      name: 'Temas y Tendencias',
      title: 'Ranking de Temas y Tendencias',
      subtitle: `${report.topics.length} temas · ${report.geoLabel} · ${report.periodLabel}`,
      header,
      widths,
      autoFilter: true,
      zebra: true,
      rows: report.topics.map((t) => {
        const base = [
          t.rank,
          t.topic,
          t.category,
          t.status,
          t.sourcesCount,
          t.traffic ?? '',
          t.changePct != null
            ? { value: `${t.changePct >= 0 ? '+' : ''}${t.changePct}%`, style: t.changePct >= 0 ? 7 : 8 }
            : '',
          t.statesCount ?? '',
          t.statesText,
          t.description || '',
          t.headline,
          t.outlet,
        ]
        if (report.includeLinks) base.push(t.url)
        return base
      }),
    })
  }

  // 4. Demografía estimada (INEGI)
  if (report.sections.demographicsEstimated) {
    const d = report.demographics
    const demoRows = [
      [{ value: 'DISTRIBUCIÓN POR SEXO (ESTIMADO)', style: 9 }, { value: '', style: 9 }, { value: '', style: 9 }],
      ['Hombres', d.menPct, bar(d.menPct, 16)],
      ['Mujeres', d.womenPct, bar(d.womenPct, 16)],
      ['', '', ''],
      [{ value: 'DISTRIBUCIÓN POR EDAD (ESTIMADO)', style: 9 }, { value: '', style: 9 }, { value: '', style: 9 }],
      ...d.ages.map((a) => [a.bracket, a.pct, bar(a.pct, 16)]),
      ['', '', ''],
      ['Categoría base', d.category, d.topAffinity ? `Mayor afinidad: ${d.topAffinity.label}` : ''],
      ['Nota metodológica', d.disclaimer, ''],
    ]
    sheets.push({
      name: 'Demografía INEGI',
      title: 'Perfil Demográfico Estimado (ENDUTIH / INEGI)',
      subtitle: `${report.geoLabel} · Categoría base: ${d.category}`,
      header: ['Segmento', 'Porcentaje (%)', 'Visualización'],
      widths: [24, 18, 44],
      zebra: true,
      rows: demoRows,
    })
  }

  // 5. Zonas municipales
  if (report.sections.zonesBreakdown && report.zones.length > 0) {
    sheets.push({
      name: 'Zonas Municipales',
      title: `Tendencias por Zonas — ${report.zonesMunicipality || report.geoLabel}`,
      subtitle: 'Desglose operativo en 5 sectores (Centro, Norte, Sur, Oriente y Poniente)',
      header: ['Zona', 'Actividad (%)', 'Gráfica', 'Notas recientes', 'Volumen mensual', 'Temas detectados'],
      widths: [20, 15, 18, 16, 18, 46],
      autoFilter: true,
      zebra: true,
      rows: report.zones.map((z) => [
        z.label,
        z.activityScore,
        bar(z.activityScore),
        z.newsCount,
        z.searchVolume ?? '',
        z.topTopics,
      ]),
    })
  }

  // 6. Acerca de (garantiza que siempre exista al menos una hoja con metodología)
  sheets.push({
    name: 'Metodología',
    title: 'Metodología y Fuentes del Reporte',
    subtitle: `Radar de tendencias · ${report.generatedAt}`,
    header: ['Aspecto', 'Descripción'],
    widths: [28, 72],
    zebra: true,
    rows: [
      ['Plataforma', 'Radar de tendencias en México'],
      ['Fuentes principales', 'Google Trends, DataForSEO (Google Ads), Google Noticias RSS, Apple Charts, redes sociales y ENDUTIH/INEGI'],
      ['Demografía', report.demographics.disclaimer],
      ['Limitaciones', 'Las cifras de tráfico y estados-hora son estimaciones agregadas sujetas a la disponibilidad de cada fuente externa.'],
      ['Generado el', report.generatedAt],
    ],
  })

  return sheets
}

export function downloadExecutiveXlsx(filename, report) {
  downloadXlsx(filename, buildExecutiveSheets(report))
}
