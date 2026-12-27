import { useMemo, useState } from 'react'
import { Sheet } from '../../components/Dialog.jsx'
import { useFiltersStore } from '../../stores/filtersStore.js'
import { formatGeoPath } from '../../utils/geo/geoHierarchy.js'
import {
  buildReportPayload,
  DEFAULT_REPORT_CONFIG,
  downloadExecutiveXlsx,
  downloadRichReportCsv,
  fileSlug,
  openExecutivePdfReport,
  REPORT_FORMATS,
} from './index.js'

const SECTION_LABELS = [
  { key: 'summaryKpis', label: 'Tarjetas KPI de resumen ejecutivo' },
  { key: 'categoryChart', label: 'Categorías, participación y gráfica' },
  { key: 'topicsTable', label: 'Ranking completo de temas y tendencias' },
  { key: 'demographicsEstimated', label: 'Demografía estimada (ENDUTIH / INEGI)' },
  { key: 'zonesBreakdown', label: 'Desglose por zonas del municipio' },
  { key: 'alertsAndMeta', label: 'Alertas activas y parámetros / metodología' },
]

export default function ReportModal({ contextLabel = 'Pulso', liveData = {}, onClose }) {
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

  const activeFormat = REPORT_FORMATS.find((f) => f.id === config.format) ?? REPORT_FORMATS[0]
  const preview = useMemo(
    () => buildReportPayload({ contextLabel, filters, config, liveData }),
    [contextLabel, filters, config, liveData],
  )

  const handleGenerate = () => {
    const slug = `reporte-${fileSlug(contextLabel)}-${fileSlug(preview.geoLabel)}-${preview.dateSlug}`

    if (config.format === 'pdf') {
      const res = openExecutivePdfReport(preview)
      setStatus(
        res.mode === 'window'
          ? 'Vista previa PDF abierta con gráficas vectoriales. Elige «Guardar como PDF».'
          : 'Tu navegador bloqueó la ventana emergente: se descargó el reporte HTML imprimible.',
      )
      return
    }

    if (config.format === 'csv') {
      downloadRichReportCsv(`${slug}.csv`, preview)
      setStatus(`Reporte CSV analítico descargado (${preview.topics.length} temas, ${preview.categories.length} categorías).`)
      return
    }

    downloadExecutiveXlsx(`${slug}.xlsx`, preview)
    setStatus(`Reporte Excel ejecutivo descargado (multi-hoja con estilos y filtros).`)
  }

  return (
    <Sheet title={`Generar Reporte Ejecutivo — ${contextLabel}`} onClose={onClose}>
      <div className="ws-modal-grid">
        {/* Selector visual de formato */}
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(170px, 1fr))', gap: 8 }}>
          {REPORT_FORMATS.map((f) => {
            const selected = config.format === f.id
            return (
              <button
                key={f.id}
                type="button"
                onClick={() => setConfig((c) => ({ ...c, format: f.id }))}
                style={{
                  textAlign: 'left',
                  padding: '10px 12px',
                  borderRadius: 8,
                  border: selected ? '2px solid var(--accent, #2563eb)' : '1px solid var(--border-strong, var(--border))',
                  background: selected ? 'var(--accent-soft, rgba(37, 99, 235, 0.12))' : 'var(--surface-2)',
                  color: 'inherit',
                  cursor: 'pointer',
                  display: 'grid',
                  gap: 3,
                }}
              >
                <strong style={{ fontSize: '0.86rem' }}>{f.label}</strong>
                <span style={{ fontSize: '0.73rem', color: 'var(--muted)', lineHeight: 1.3 }}>{f.description}</span>
              </button>
            )
          })}
        </div>

        {/* Personalización de título, notas y límites */}
        <div className="ws-filters-grid">
          <div className="ws-field" style={{ gridColumn: '1 / -1' }}>
            <label htmlFor="rep-title">Título personalizado (opcional)</label>
            <input
              id="rep-title"
              className="input"
              placeholder={`Reporte Ejecutivo de ${contextLabel} — ${formatGeoPath(filters)}`}
              value={config.customTitle}
              onChange={(e) => setConfig((c) => ({ ...c, customTitle: e.target.value }))}
            />
          </div>

          <div className="ws-field">
            <label htmlFor="rep-max">Máximo de temas</label>
            <select
              id="rep-max"
              value={config.maxTopics}
              onChange={(e) => setConfig((c) => ({ ...c, maxTopics: Number(e.target.value) }))}
            >
              <option value={15}>Top 15</option>
              <option value={30}>Top 30</option>
              <option value={50}>Top 50</option>
              <option value={100}>Hasta 100</option>
            </select>
          </div>

          <div className="ws-field">
            <label htmlFor="rep-orient">Orientación PDF</label>
            <select
              id="rep-orient"
              value={config.orientation}
              onChange={(e) => setConfig((c) => ({ ...c, orientation: e.target.value }))}
            >
              <option value="landscape">Horizontal (ideal para tablas)</option>
              <option value="portrait">Vertical</option>
            </select>
          </div>

          <div className="ws-field">
            <label htmlFor="rep-size">Tamaño de hoja PDF</label>
            <select
              id="rep-size"
              value={config.paperSize}
              onChange={(e) => setConfig((c) => ({ ...c, paperSize: e.target.value }))}
            >
              <option value="letter">Carta (Letter)</option>
              <option value="a4">A4</option>
            </select>
          </div>

          <div className="ws-field" style={{ gridColumn: '1 / -1' }}>
            <label htmlFor="rep-notes">Notas o conclusiones ejecutivas (opcional)</label>
            <textarea
              id="rep-notes"
              className="input"
              rows={2}
              placeholder="Ej. Comentarios para cliente, contexto de campaña o hallazgos clave…"
              value={config.customNotes}
              onChange={(e) => setConfig((c) => ({ ...c, customNotes: e.target.value }))}
              style={{ resize: 'vertical', fontFamily: 'inherit' }}
            />
          </div>
        </div>

        {/* Bloques incluidos */}
        <div>
          <strong style={{ fontSize: '0.84rem', display: 'block', marginBottom: 6 }}>
            Bloques incluidos en {activeFormat.label}
          </strong>
          <div className="ws-check-list" style={{ gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))' }}>
            {SECTION_LABELS.map((s) => (
              <label key={s.key} className="ws-check">
                <input
                  type="checkbox"
                  checked={Boolean(config.sections[s.key])}
                  onChange={() => toggleSection(s.key)}
                />
                {s.label}
              </label>
            ))}
            <label className="ws-check">
              <input
                type="checkbox"
                checked={config.includeLinks}
                onChange={(e) => setConfig((c) => ({ ...c, includeLinks: e.target.checked }))}
              />
              Incluir enlaces a noticias fuente
            </label>
          </div>
        </div>

        {/* Vista previa de volumen de datos reales */}
        <div
          style={{
            display: 'flex',
            flexWrap: 'wrap',
            gap: '8px 16px',
            padding: '10px 12px',
            borderRadius: 8,
            background: 'var(--surface-2)',
            border: '1px solid var(--border)',
            fontSize: '0.8rem',
          }}
        >
          <span><strong>Zona:</strong> {preview.geoLabel}</span>
          <span><strong>Categorías:</strong> {preview.categories.length}</span>
          <span><strong>Temas:</strong> {preview.topics.length}</span>
          <span><strong>Alertas:</strong> {preview.alerts.length}</span>
          {preview.zones.length > 0 && <span><strong>Zonas mun.:</strong> {preview.zones.length}</span>}
        </div>

        {status && <p style={{ margin: 0, fontSize: '0.84rem', color: '#16a34a', fontWeight: 600 }}>{status}</p>}

        <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 8 }}>
          <button type="button" className="topbar-btn" onClick={onClose}>
            Cerrar
          </button>
          <button type="button" className="ws-report-btn" onClick={handleGenerate}>
            Generar {activeFormat.label}
          </button>
        </div>
      </div>
    </Sheet>
  )
}
