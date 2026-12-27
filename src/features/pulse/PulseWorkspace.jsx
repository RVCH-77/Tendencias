import { useEffect, useMemo, useState } from 'react'
import { filtersStore, useFiltersStore } from '../../stores/filtersStore.js'
import {
  ALL_COUNTRY_OPTIONS,
  formatGeoPath,
  getCitiesForState,
  getStatesForCountry,
  loadStatesForCountry,
} from '../../utils/geo/geoHierarchy.js'
import { PRIORITY_PLATFORMS } from '../search/index.js'
import ReportModal from '../reports/ReportModal.jsx'
import MunicipalityZonesCard from '../../components/MunicipalityZonesCard.jsx'
import PulseView from '../../views/PulseView.jsx'
import PulseCategoriesPanel from './PulseCategoriesPanel.jsx'

export default function PulseWorkspace({ period, setPeriod, country, setCountry, onAnalyze, onOpenState }) {
  const filters = useFiltersStore()
  const [reportOpen, setReportOpen] = useState(false)
  const [alertsEnabled, setAlertsEnabled] = useState(true)
  const [liveAlerts, setLiveAlerts] = useState([])
  const [liveCategories, setLiveCategories] = useState([])
  const [livePulseData, setLivePulseData] = useState({ summary: [], headlines: {}, movers: [] })
  const [liveZones, setLiveZones] = useState(null)
  const [states, setStates] = useState(() => getStatesForCountry(filters.country))

  useEffect(() => {
    let active = true
    const sync = getStatesForCountry(filters.country)
    setStates(sync)
    if (filters.country && filters.country !== 'MX' && !sync.length) {
      loadStatesForCountry(filters.country).then((list) => {
        if (active) setStates(list)
      })
    }
    return () => {
      active = false
    }
  }, [filters.country])

  const cities = useMemo(() => getCitiesForState(filters.state), [filters.state])

  const handleCountry = (code) => {
    setCountry(code)
    filtersStore.setState({ country: code })
  }

  return (
    <div>
      <section className="ws-card ws-card--pulse" aria-label="Personalizar Pulso">
        <div className="ws-header">
          <div>
            <div className="ws-eyebrow">
              <span className="ws-eyebrow-rule" aria-hidden="true" />
              <span>Pulso en vivo</span>
            </div>
            <h2 className="ws-title">Personalizar Pulso</h2>
            <p className="ws-subtitle">
              <span className="topbar-dot" aria-hidden="true" />
              <span>Zona activa: {formatGeoPath(filters)}</span>
            </p>
          </div>
          <button type="button" className="ws-report-btn" onClick={() => setReportOpen(true)}>
            Generar Reporte
          </button>
        </div>

        <div className="ws-filters-grid">
          <div className="ws-field">
            <label htmlFor="pulse-country">País</label>
            <select id="pulse-country" value={filters.country} onChange={(e) => handleCountry(e.target.value)}>
              {ALL_COUNTRY_OPTIONS.map((c) => (
                <option key={c.code || 'world'} value={c.code}>
                  {c.name}
                </option>
              ))}
            </select>
          </div>

          <div className="ws-field">
            <label htmlFor="pulse-state">Estado</label>
            <select
              id="pulse-state"
              value={filters.state}
              disabled={!states.length}
              onChange={(e) => filtersStore.setState({ state: e.target.value })}
            >
              <option value="">{states.length ? 'Todos los estados' : 'Sin desglose estatal'}</option>
              {states.map((s) => (
                <option key={s.code} value={s.code}>
                  {s.name}
                </option>
              ))}
            </select>
          </div>

          <div className="ws-field">
            <label htmlFor="pulse-city">Ciudad / Municipio</label>
            <select
              id="pulse-city"
              value={filters.city}
              disabled={!cities.length}
              onChange={(e) => filtersStore.setState({ city: e.target.value })}
            >
              <option value="">{cities.length ? 'Todas las ciudades' : 'Selecciona un estado'}</option>
              {cities.map((c) => (
                <option key={c.id ?? c.name} value={c.name}>
                  {c.name}
                </option>
              ))}
            </select>
          </div>

          <div className="ws-field">
            <label htmlFor="pulse-neighborhood">Colonia</label>
            <select id="pulse-neighborhood" value={filters.neighborhood} disabled>
              <option value="">Próximamente (fuente hiperlocal)</option>
            </select>
          </div>

          <div className="ws-field">
            <label htmlFor="pulse-phrase">Frase completa / palabras</label>
            <select
              id="pulse-phrase"
              value={filters.phraseMode}
              onChange={(e) => filtersStore.setState({ phraseMode: e.target.value })}
            >
              <option value="all">Todas (frases y palabras)</option>
              <option value="exact">Frase completa exacta</option>
              <option value="words">Palabras individuales</option>
            </select>
          </div>

          <div className="ws-field">
            <label htmlFor="pulse-platform">Red social / Fuente</label>
            <select
              id="pulse-platform"
              value={filters.platform}
              onChange={(e) => filtersStore.setState({ platform: e.target.value })}
            >
              {PRIORITY_PLATFORMS.map((p) => (
                <option key={p.id} value={p.id} disabled={!p.connected}>
                  {p.connected ? p.label : `${p.label} (Próximamente)`}
                </option>
              ))}
            </select>
          </div>
        </div>

        <div className="ws-alerts-strip">
          <div>
            <strong>Alertas por influencia de categoría:</strong>{' '}
            {!alertsEnabled
              ? 'Pausadas.'
              : liveAlerts.length > 0
                ? liveAlerts.map((a) => `${a.title} (${a.detail})`).join(' · ')
                : 'Activas — sin cambios bruscos de liderazgo ni picos ≥ 50% en este corte.'}
          </div>
          <button type="button" className="topbar-btn" onClick={() => setAlertsEnabled((v) => !v)}>
            {alertsEnabled ? 'Pausar alertas' : 'Activar alertas'}
          </button>
        </div>
      </section>

      <PulseCategoriesPanel
        period={period}
        onAlertsChange={setLiveAlerts}
        onCategoriesChange={setLiveCategories}
      />

      {filters.country === 'MX' && filters.state && filters.city && (
        <div style={{ marginBottom: 24 }}>
          <MunicipalityZonesCard
            stateCode={filters.state}
            municipality={{ id: filters.city, name: filters.city }}
            onAnalyze={onAnalyze}
            onPickNeighborhood={(nb) => filtersStore.setState({ city: nb.name })}
            onDataChange={setLiveZones}
          />
        </div>
      )}

      <PulseView
        period={period}
        setPeriod={setPeriod}
        country={country}
        setCountry={handleCountry}
        onAnalyze={onAnalyze}
        onReportDataChange={setLivePulseData}
        onOpenState={(stateCode) => {
          filtersStore.setState({ country: 'MX', state: stateCode })
          onOpenState?.(stateCode)
        }}
      />

      {reportOpen && (
        <ReportModal
          contextLabel="Pulso"
          liveData={{
            categories: liveCategories,
            alerts: liveAlerts,
            summary: livePulseData.summary,
            headlines: livePulseData.headlines,
            movers: livePulseData.movers,
            zones: liveZones,
          }}
          onClose={() => setReportOpen(false)}
        />
      )}
    </div>
  )
}
