// Generador de reportes PDF ejecutivos vía HTML editorial optimizado para impresión.
// Abre una vista limpia (modo claro, tipografía nítida, gráficas vectoriales SVG y @page configurado)
// en una pestaña dedicada lista para "Guardar como PDF".

const esc = (s) =>
  String(s ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;')

const safeHref = (url) => {
  const u = String(url ?? '').trim()
  return /^https?:\/\//i.test(u) ? esc(u) : ''
}

const CAT_COLORS = ['#1e3a8a', '#2563eb', '#0891b2', '#059669', '#d97706', '#7c3aed', '#db2777', '#475569']

function statusClass(code = '') {
  const c = String(code).toLowerCase()
  if (c.includes('sub') || c.includes('nuevo') || c.includes('pico') || c.includes('crec')) return 'badge-up'
  if (c.includes('baj') || c.includes('dismin') || c.includes('perd')) return 'badge-down'
  return 'badge-neutral'
}

function renderCategoriesSvg(categories = []) {
  const top = categories.slice(0, 10)
  if (!top.length) return ''
  const maxPct = Math.max(1, ...top.map((c) => c.sharePct))
  const rowH = 26
  const labelW = 155
  const barMaxW = 360
  const valW = 100
  const width = labelW + barMaxW + valW
  const height = top.length * rowH + 10

  const bars = top
    .map((c, i) => {
      const y = i * rowH + 4
      const w = Math.max(3, (c.sharePct / maxPct) * barMaxW)
      const color = CAT_COLORS[i % CAT_COLORS.length]
      const delta = c.changePct != null ? ` (${c.changePct >= 0 ? '+' : ''}${c.changePct.toFixed(1)}%)` : ''
      return `
        <text x="${labelW - 10}" y="${y + 15}" text-anchor="end" font-size="11.5" fill="#1e293b" font-weight="600">${esc(c.label.slice(0, 22))}</text>
        <rect x="${labelW}" y="${y + 3}" width="${barMaxW}" height="16" rx="4" fill="#e2e8f0" />
        <rect x="${labelW}" y="${y + 3}" width="${w.toFixed(1)}" height="16" rx="4" fill="${color}" />
        <text x="${labelW + barMaxW + 8}" y="${y + 15}" font-size="11" fill="#334155" font-weight="600">${c.sharePct.toFixed(1)}%${esc(delta)}</text>
      `
    })
    .join('')

  return `<svg viewBox="0 0 ${width} ${height}" width="100%" style="max-width:${width}px;height:auto;display:block;" role="img" aria-label="Participación por categoría">${bars}</svg>`
}

function renderAgesSvg(ages = []) {
  if (!ages.length) return ''
  const maxPct = Math.max(1, ...ages.map((a) => a.pct))
  const rowH = 22
  const labelW = 68
  const barMaxW = 240
  const valW = 52
  const width = labelW + barMaxW + valW
  const height = ages.length * rowH + 6
  const bars = ages
    .map((a, i) => {
      const y = i * rowH + 2
      const w = Math.max(3, (a.pct / maxPct) * barMaxW)
      return `
        <text x="${labelW - 8}" y="${y + 14}" text-anchor="end" font-size="11" fill="#334155" font-weight="600">${esc(a.bracket)}</text>
        <rect x="${labelW}" y="${y + 4}" width="${barMaxW}" height="12" rx="3" fill="#e2e8f0" />
        <rect x="${labelW}" y="${y + 4}" width="${w.toFixed(1)}" height="12" rx="3" fill="#2563eb" />
        <text x="${labelW + barMaxW + 8}" y="${y + 14}" font-size="11" fill="#0f172a" font-weight="600">${a.pct.toFixed(1)}%</text>
      `
    })
    .join('')
  return `<svg viewBox="0 0 ${width} ${height}" width="100%" style="max-width:${width}px;height:auto;display:block;">${bars}</svg>`
}

export function buildPdfReportHtml(report) {
  const pageSize = `${report.paperSize === 'a4' ? 'A4' : 'letter'} ${report.orientation}`

  const kpisHtml =
    report.sections.summaryKpis && report.kpis.length
      ? `
      <section class="section">
        <h2>Resumen ejecutivo</h2>
        <div class="kpi-grid">
          ${report.kpis
            .map(
              (k) => `
            <div class="kpi-card">
              <div class="kpi-label">${esc(k.label)}</div>
              <div class="kpi-val">${esc(k.value)}</div>
              <div class="kpi-sub">${esc(k.sub)}</div>
            </div>`,
            )
            .join('')}
        </div>
      </section>`
      : ''

  const notesHtml = `
    ${report.executiveSummary ? `<section class="section"><div class="summary-box"><strong>Síntesis ejecutiva:</strong> ${esc(report.executiveSummary)}</div></section>` : ''}
    ${report.notes ? `<section class="section"><div class="notes-box"><strong>Notas del análisis:</strong> ${esc(report.notes)}</div></section>` : ''}
  `

  const alertsHtml =
    report.sections.alertsAndMeta && report.alerts.length
      ? `
      <section class="section">
        <h2>Alertas activas</h2>
        <div class="alerts-grid">
          ${report.alerts
            .map(
              (a) => `
            <div class="alert-item">
              <span class="badge badge-warn">${esc(a.severity.toUpperCase())}</span>
              <div><strong>${esc(a.title)}</strong><div class="muted">${esc(a.detail)}</div></div>
            </div>`,
            )
            .join('')}
        </div>
      </section>`
      : ''

  const catsHtml =
    report.sections.categoryChart && report.categories.length
      ? `
      <section class="section avoid-break">
        <h2>Participación por categoría</h2>
        <div class="chart-card">
          ${renderCategoriesSvg(report.categories)}
        </div>
        <table class="data-table compact">
          <thead>
            <tr>
              <th>#</th>
              <th>Categoría</th>
              <th class="num">Participación</th>
              <th class="num">Anterior</th>
              <th class="num">Variación</th>
              <th class="num">Estados-hora</th>
            </tr>
          </thead>
          <tbody>
            ${report.categories
              .map(
                (c) => `
              <tr>
                <td>${c.rank}</td>
                <td><strong>${esc(c.label)}</strong></td>
                <td class="num">${c.sharePct.toFixed(1)}%</td>
                <td class="num">${c.prevSharePct != null ? `${c.prevSharePct.toFixed(1)}%` : '—'}</td>
                <td class="num">${
                  c.changePct != null
                    ? `<span class="${c.changePct >= 0 ? 'up' : 'down'}">${c.changePct >= 0 ? '+' : ''}${c.changePct.toFixed(1)}%</span>`
                    : '—'
                }</td>
                <td class="num">${Math.round(c.recent).toLocaleString('es-MX')}</td>
              </tr>`,
              )
              .join('')}
          </tbody>
        </table>
      </section>`
      : ''

  const topicsHtml =
    report.sections.topicsTable && report.topics.length
      ? `
      <section class="section">
        <h2>Ranking de temas y tendencias (${report.topics.length})</h2>
        <table class="data-table">
          <thead>
            <tr>
              <th style="width:28px">#</th>
              <th>Tema</th>
              <th>Categoría</th>
              <th>Estado</th>
              <th class="num">Fuentes</th>
              <th class="num">Tráfico</th>
              <th class="num">Estados</th>
              <th>Contexto / Titular</th>
            </tr>
          </thead>
          <tbody>
            ${report.topics
              .map((t) => {
                const href = report.includeLinks ? safeHref(t.url) : ''
                const headline = t.headline
                  ? href
                    ? `<a href="${href}" target="_blank" rel="noreferrer">${esc(t.headline)}</a>`
                    : esc(t.headline)
                  : ''
                return `
              <tr>
                <td>${t.rank}</td>
                <td><strong>${esc(t.topic)}</strong></td>
                <td>${esc(t.category)}</td>
                <td><span class="badge ${statusClass(t.statusCode)}">${esc(t.status)}</span></td>
                <td class="num">${t.sourcesCount}</td>
                <td class="num">${t.traffic ? t.traffic.toLocaleString('es-MX') : '—'}</td>
                <td class="num">${t.statesCount ?? '—'}</td>
                <td class="headline-cell">
                  ${headline ? `<div>${headline}${t.outlet ? ` <span class="muted">· ${esc(t.outlet)}</span>` : ''}</div>` : ''}
                  <div class="muted" style="margin-top:2px;">${esc(t.description || '')}</div>
                </td>
              </tr>`
              })
              .join('')}
          </tbody>
        </table>
      </section>`
      : ''

  const demoHtml = report.sections.demographicsEstimated
    ? `
      <section class="section avoid-break">
        <h2>Perfil demográfico estimado (ENDUTIH / INEGI)</h2>
        <div class="demo-grid">
          <div class="chart-card">
            <div class="mini-title">Distribución por sexo</div>
            <div class="sex-bar">
              <div class="sex-men" style="width:${report.demographics.menPct}%">Hombres ${report.demographics.menPct}%</div>
              <div class="sex-women" style="width:${report.demographics.womenPct}%">Mujeres ${report.demographics.womenPct}%</div>
            </div>
            <div class="muted" style="margin-top:10px;">
              Categoría base: <strong>${esc(report.demographics.category)}</strong>
              ${report.demographics.topAffinity ? ` · Mayor afinidad: <strong>${esc(report.demographics.topAffinity.label)}</strong>` : ''}
            </div>
          </div>
          <div class="chart-card">
            <div class="mini-title">Distribución por edad</div>
            ${renderAgesSvg(report.demographics.ages)}
          </div>
        </div>
        <p class="disclaimer">${esc(report.demographics.disclaimer)}</p>
      </section>`
    : ''

  const zonesHtml =
    report.sections.zonesBreakdown && report.zones.length
      ? `
      <section class="section avoid-break">
        <h2>Tendencias por zonas — ${esc(report.zonesMunicipality || report.geoLabel)}</h2>
        <div class="zones-grid">
          ${report.zones
            .map(
              (z) => `
            <div class="zone-card">
              <div class="zone-card-head">
                <strong>${esc(z.label)}</strong>
                <span>${z.activityScore}%</span>
              </div>
              <div class="zone-card-metric">
                ${z.searchVolume != null ? `${z.searchVolume.toLocaleString('es-MX')} búsq./mes` : `${z.newsCount} notas`}
              </div>
              <div class="zone-bar"><span style="width:${z.activityScore}%"></span></div>
              <div class="muted">${z.topTopics ? esc(z.topTopics) : 'Sin temas destacados en este corte'}</div>
            </div>`,
            )
            .join('')}
        </div>
      </section>`
      : ''

  const metaHtml = report.sections.alertsAndMeta
    ? `
      <section class="section avoid-break">
        <h2>Parámetros y metodología</h2>
        <div class="meta-grid">
          ${report.metaRows
            .map(([k, v]) => `<div><span class="meta-k">${esc(k)}:</span> <span class="meta-v">${esc(v)}</span></div>`)
            .join('')}
        </div>
      </section>`
    : ''

  return `<!doctype html>
<html lang="es">
<head>
<meta charset="utf-8" />
<title>${esc(report.title)}</title>
<style>
  @page { size: ${pageSize}; margin: 12mm; }
  * { box-sizing: border-box; }
  body {
    margin: 0;
    padding: 0;
    font-family: 'Segoe UI', system-ui, -apple-system, Roboto, sans-serif;
    color: #0f172a;
    background: #ffffff;
    font-size: 11.5px;
    line-height: 1.42;
  }
  .toolbar {
    position: sticky;
    top: 0;
    z-index: 10;
    display: flex;
    justify-content: space-between;
    align-items: center;
    padding: 10px 24px;
    background: #0f172a;
    color: #fff;
  }
  .toolbar button {
    background: #2563eb;
    color: #fff;
    border: 0;
    border-radius: 6px;
    padding: 7px 14px;
    font-weight: 600;
    cursor: pointer;
    font-size: 12.5px;
  }
  .toolbar button:hover { background: #1d4ed8; }
  .sheet { max-width: 1120px; margin: 0 auto; padding: 20px 24px 36px; }
  .hero {
    border-left: 5px solid #1e3a8a;
    padding: 14px 18px;
    background: linear-gradient(135deg, #f8fafc 0%, #eef2ff 100%);
    border-radius: 0 10px 10px 0;
    margin-bottom: 18px;
  }
  .brand { font-size: 10.5px; font-weight: 700; letter-spacing: 0.1em; text-transform: uppercase; color: #1e3a8a; margin-bottom: 4px; }
  .hero h1 { margin: 0; font-size: 21px; line-height: 1.2; color: #0f172a; }
  .hero-sub { margin: 4px 0 0; font-size: 12px; color: #334155; }
  .hero-meta { margin-top: 8px; display: flex; flex-wrap: wrap; gap: 8px; }
  .pill { font-size: 10.5px; padding: 2px 8px; border-radius: 999px; background: #fff; border: 1px solid #cbd5e1; color: #334155; }
  .section { margin-top: 18px; }
  .section h2 {
    margin: 0 0 8px;
    font-size: 13.5px;
    font-weight: 700;
    color: #0f172a;
    padding-bottom: 4px;
    border-bottom: 2px solid #e2e8f0;
  }
  .kpi-grid { display: grid; grid-template-columns: repeat(4, minmax(0, 1fr)); gap: 10px; }
  .kpi-card { border: 1px solid #cbd5e1; border-radius: 8px; padding: 10px 12px; background: #f8fafc; }
  .kpi-label { font-size: 10px; font-weight: 700; text-transform: uppercase; letter-spacing: 0.05em; color: #475569; }
  .kpi-val { font-size: 17px; font-weight: 700; color: #0f172a; margin-top: 2px; word-break: break-word; }
  .kpi-sub { font-size: 10.5px; color: #64748b; margin-top: 2px; }
  .summary-box { padding: 10px 14px; border-radius: 8px; background: #eff6ff; border: 1px solid #bfdbfe; color: #1e3a8a; font-size: 11px; line-height: 1.48; }
  .notes-box { padding: 10px 12px; border-radius: 8px; background: #fffbeb; border: 1px solid #fde68a; color: #78350f; }
  .alerts-grid { display: grid; gap: 6px; }
  .alert-item { display: flex; gap: 8px; align-items: flex-start; padding: 8px 10px; border: 1px solid #fed7aa; background: #fff7ed; border-radius: 8px; }
  .chart-card { border: 1px solid #e2e8f0; border-radius: 8px; padding: 12px 14px; background: #ffffff; margin-bottom: 10px; }
  .mini-title { font-size: 11px; font-weight: 700; text-transform: uppercase; color: #475569; margin-bottom: 8px; }
  .data-table { width: 100%; border-collapse: collapse; font-size: 10.5px; }
  .data-table th { background: #0f172a; color: #fff; text-align: left; padding: 6px 8px; font-weight: 600; }
  .data-table td { border-bottom: 1px solid #e2e8f0; padding: 5px 8px; vertical-align: top; }
  .data-table tbody tr:nth-child(even) { background: #f8fafc; }
  .data-table .num { text-align: right; white-space: nowrap; }
  .data-table a { color: #1d4ed8; text-decoration: none; }
  .headline-cell { max-width: 260px; }
  .badge { display: inline-block; padding: 1px 7px; border-radius: 999px; font-size: 9.5px; font-weight: 700; white-space: nowrap; }
  .badge-up { background: #d1fae5; color: #065f46; }
  .badge-down { background: #fee2e2; color: #991b1b; }
  .badge-neutral { background: #e2e8f0; color: #334155; }
  .badge-warn { background: #ffedd5; color: #9a3412; }
  .up { color: #065f46; font-weight: 700; }
  .down { color: #991b1b; font-weight: 700; }
  .muted { color: #64748b; font-size: 10px; }
  .demo-grid { display: grid; grid-template-columns: 1fr 1fr; gap: 12px; }
  .sex-bar { display: flex; height: 28px; border-radius: 6px; overflow: hidden; font-size: 10.5px; font-weight: 700; color: #fff; }
  .sex-men { background: #1d4ed8; display: flex; align-items: center; justify-content: center; }
  .sex-women { background: #0891b2; display: flex; align-items: center; justify-content: center; }
  .zones-grid { display: grid; grid-template-columns: repeat(5, minmax(0, 1fr)); gap: 8px; }
  .zone-card { border: 1px solid #cbd5e1; border-radius: 8px; padding: 9px 10px; background: #f8fafc; }
  .zone-card-head { display: flex; justify-content: space-between; font-size: 11px; }
  .zone-card-metric { font-size: 13px; font-weight: 700; color: #0f172a; margin: 4px 0; }
  .zone-bar { height: 5px; background: #e2e8f0; border-radius: 999px; overflow: hidden; margin-bottom: 5px; }
  .zone-bar > span { display: block; height: 100%; background: #2563eb; }
  .meta-grid { display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 6px 14px; font-size: 10.5px; background: #f8fafc; border: 1px solid #e2e8f0; border-radius: 8px; padding: 10px 12px; }
  .meta-k { font-weight: 700; color: #334155; }
  .meta-v { color: #0f172a; }
  .disclaimer { font-size: 9.5px; color: #64748b; margin: 6px 0 0; font-style: italic; }
  .footer { margin-top: 22px; padding-top: 10px; border-top: 1px solid #cbd5e1; display: flex; justify-content: space-between; font-size: 9.5px; color: #64748b; }
  .avoid-break { break-inside: avoid; }
  @media print {
    .toolbar { display: none !important; }
    .sheet { padding: 0; max-width: none; }
    body { -webkit-print-color-adjust: exact; print-color-adjust: exact; }
  }
</style>
</head>
<body>
  <div class="toolbar">
    <div><strong>Vista previa de reporte PDF</strong> · ${esc(report.paperSize.toUpperCase())} ${report.orientation === 'landscape' ? 'Horizontal' : 'Vertical'}</div>
    <button type="button" onclick="window.print()">Imprimir / Guardar como PDF</button>
  </div>
  <main class="sheet">
    <header class="hero">
      <div class="brand">Radar de tendencias · Inteligencia digital</div>
      <h1>${esc(report.title)}</h1>
      <p class="hero-sub">${esc(report.subtitle)}</p>
      <div class="hero-meta">
        <span class="pill">Zona: ${esc(report.geoLabel)}</span>
        <span class="pill">Periodo: ${esc(report.periodLabel)}</span>
        <span class="pill">Generado: ${esc(report.generatedAt)}</span>
      </div>
    </header>
    ${kpisHtml}
    ${notesHtml}
    ${alertsHtml}
    ${catsHtml}
    ${topicsHtml}
    ${demoHtml}
    ${zonesHtml}
    ${metaHtml}
    <footer class="footer">
      <span>Radar de tendencias en México · Reporte generado automáticamente</span>
      <span>Las cifras agregadas son estimaciones sujetas a cada fuente.</span>
    </footer>
  </main>
</body>
</html>`
}

export function openExecutivePdfReport(report) {
  const html = buildPdfReportHtml(report)
  const w = window.open('', '_blank', 'width=1100,height=820')
  if (!w) {
    // Respaldo si el navegador bloqueó ventanas emergentes: descarga HTML imprimible.
    const blob = new Blob([html], { type: 'text/html;charset=utf-8' })
    const url = URL.createObjectURL(blob)
    const a = document.createElement('a')
    a.href = url
    a.download = `reporte-${report.dateSlug}.html`
    document.body.appendChild(a)
    a.click()
    a.remove()
    setTimeout(() => URL.revokeObjectURL(url), 1000)
    return { mode: 'download' }
  }
  w.document.open()
  w.document.write(html)
  w.document.close()
  w.focus()
  setTimeout(() => {
    try {
      w.print()
    } catch {
      // El usuario puede pulsar el botón de la barra superior.
    }
  }, 350)
  return { mode: 'window' }
}
