import { useState } from 'react'
import { Sheet } from '../../components/Dialog.jsx'
import { useFiltersStore } from '../../stores/filtersStore.js'
import { formatGeoPath } from '../../utils/geo/geoHierarchy.js'
import { DEFAULT_REPORT_CONFIG, REPORT_FORMATS } from './index.js'
import { downloadXlsx } from './xlsx.js'
import { downloadCsv } from './csv.js'

export default function ReportModal({ contextLabel = 'Pulso', onClose }) {
  const filters = useFiltersStore()
  const [config, setConfig] = useState({
    ...DEFAULT_REPORT_CONFIG,
    sections: { ...DEFAULT_REPORT_CONFIG.sections },
  })
  const [status, setStatus] = useState('')

  const toggleSection = (key) => {
    setConfig((prev) => ({
      ...prev,
      sections: { ...prev.sections, [key]: !prev.sections[key] },
    }))
  }

  const handleGenerate = () => {
    const geoLabel = formatGeoPath(filters)
    const rows = [
      { Campo: 'Módulo', Valor: contextLabel },
      { Campo: 'Zona geográfica', Valor: geoLabel },
      { Campo: 'Periodo', Valor: filters.dateFrom || filters.dateTo ? `${filters.dateFrom || '…'} a ${filters.dateTo || '…'}` : filters.period },
      { Campo: 'Tema / consulta', Valor: filters.topic || '(General)' },
      { Campo: 'Modo frase', Valor: filters.phraseMode },
      { Campo: 'Plataforma', Valor: filters.platform },
      { Campo: 'Edad (Estimado INEGI)', Valor: filters.ageGroup || 'Todas' },
      { Campo: 'Sexo (Estimado INEGI)', Valor: filters.sex || 'Todos' },
      { Campo: 'Orientación / Hoja', Valor: `${config.orientation} / ${config.paperSize}` },
      {
        Campo: 'Bloques incluidos',
        Valor: Object.entries(config.sections)
          .filter(([, on]) => on)
          .map(([k]) => k)
          .join(', '),
      },
    ]

    const slug = `${contextLabel.toLowerCase()}-${new Date().toISOString().slice(0, 10)}`
    if (config.format === 'pdf') {
      setStatus('Abriendo vista de impresión PDF…')
      onClose()
      setTimeout(() => window.print(), 150)
      return
    }
    if (config.format === 'csv') {
      downloadCsv(`${slug}.csv`, ['Campo', 'Valor'], rows.map((r) => [r.Campo, r.Valor]))
      setStatus('Reporte CSV descargado.')
      return
    }
    downloadXlsx(`${slug}.xlsx`, [
      {
        name: 'Resumen',
        header: ['Campo', 'Valor'],
        rows: rows.map((r) => [r.Campo, r.Valor]),
      },
    ])
    setStatus('Reporte Excel (.xlsx) descargado.')
  }

  return (
    <Sheet title={`Generar Reporte — ${contextLabel}`} onClose={onClose}>
      <div className="ws-modal-grid">
        <div className="ws-filters-grid">
          <div className="ws-field">
            <label htmlFor="rep-format">Formato</label>
            <select
              id="rep-format"
              value={config.format}
              onChange={(e) => setConfig((c) => ({ ...c, format: e.target.value }))}
            >
              {REPORT_FORMATS.map((f) => (
                <option key={f.id} value={f.id}>
                  {f.label}
                </option>
              ))}
            </select>
          </div>

          <div className="ws-field">
            <label htmlFor="rep-orient">Orientación</label>
            <select
              id="rep-orient"
              value={config.orientation}
              onChange={(e) => setConfig((c) => ({ ...c, orientation: e.target.value }))}
            >
              <option value="landscape">Horizontal</option>
              <option value="portrait">Vertical</option>
            </select>
          </div>

          <div className="ws-field">
            <label htmlFor="rep-size">Tamaño de hoja</label>
            <select
              id="rep-size"
              value={config.paperSize}
              onChange={(e) => setConfig((c) => ({ ...c, paperSize: e.target.value }))}
            >
              <option value="letter">Carta (Letter)</option>
              <option value="a4">A4</option>
            </select>
          </div>
        </div>

        <div>
          <strong style={{ fontSize: '0.84rem', display: 'block', marginBottom: 6 }}>
            Personalizar bloques incluidos
          </strong>
          <div className="ws-check-list">
            <label className="ws-check">
              <input type="checkbox" checked={config.sections.summaryKpis} onChange={() => toggleSection('summaryKpis')} />
              Tarjetas KPI de resumen
            </label>
            <label className="ws-check">
              <input type="checkbox" checked={config.sections.categoryChart} onChange={() => toggleSection('categoryChart')} />
              Gráfica de categorías
            </label>
            <label className="ws-check">
              <input type="checkbox" checked={config.sections.topicsTable} onChange={() => toggleSection('topicsTable')} />
              Tabla de temas y búsquedas
            </label>
            <label className="ws-check">
              <input
                type="checkbox"
                checked={config.sections.demographicsEstimated}
                onChange={() => toggleSection('demographicsEstimated')}
              />
              Demografía estimada (INEGI)
            </label>
          </div>
        </div>

        <p className="ws-hint" style={{ margin: 0 }}>
          Filtro actual: <strong>{formatGeoPath(filters)}</strong> · Plataforma: <strong>{filters.platform}</strong>
        </p>

        {status && <p style={{ margin: 0, fontSize: '0.84rem', color: '#15803d', fontWeight: 600 }}>{status}</p>}

        <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 8 }}>
          <button type="button" className="topbar-btn" onClick={onClose}>
            Cerrar
          </button>
          <button type="button" className="ws-report-btn" onClick={handleGenerate}>
            Descargar / Imprimir
          </button>
        </div>
      </div>
    </Sheet>
  )
}
