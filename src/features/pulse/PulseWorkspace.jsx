import { useEffect, useMemo, useState } from 'react'
import { fetchComparison } from '../../api/compare.js'
import MunicipalMap from '../../components/MunicipalMap.jsx'
import MunicipalityExplorer from '../../components/MunicipalityExplorer.jsx'
import MunicipalityZoneMap from '../../components/MunicipalityZoneMap.jsx'
import { filtersStore, useFiltersStore } from '../../stores/filtersStore.js'
import { STATES } from '../../utils/geo/states.js'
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
  const [pickedMun, setPickedMun] = useState(null)
  const [selectedTopics, setSelectedTopics] = useState([])
  const [munCities, setMunCities] = useState([])
  const [munLoading, setMunLoading] = useState(false)

  const stateName = useMemo(
    () => STATES.find((s) => s.code === filters.state)?.name ?? filters.state,
    [filters.state],
  )

  useEffect(() => {
    setPickedMun(null)
  }, [filters.state])

  // Carga gratuita por ciudad desde Google Trends para iluminar el mapa municipal en Pulso.
  useEffect(() => {
    const activeTerm = filters.topic?.trim() || selectedTopics[0] || ''
    if (filters.country !== 'MX' || !filters.state || !activeTerm) {
      setMunCities([])
      setMunLoading(false)
      return
    }
    const ctrl = new AbortController()
    setMunLoading(true)
    fetchComparison({ terms: [activeTerm], period: '90d', geo: filters.state, bg: true, dfs: false }, ctrl.signal)
      .then((res) => {
        if (!ctrl.signal.aborted) {
          setMunCities(Array.isArray(res?.cities) ? res.cities : [])
          setMunLoading(false)
        }
      })
      .catch(() => {
        if (!ctrl.signal.aborted) {
          setMunCities([])
          setMunLoading(false)
        }
      })
    return () => ctrl.abort()
  }, [filters.country, filters.state, filters.topic, selectedTopics])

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
              onChange={(e) => {
                const nextState = e.target.value
                filtersStore.setState({ state: nextState, city: '' })
                setPickedMun(null)
                if (nextState) {
                  setTimeout(() => {
                    document.getElementById('pulse-municipal-section')?.scrollIntoView({ behavior: 'smooth', block: 'start' })
                  }, 80)
                }
              }}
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
              onChange={(e) => {
                const nextCity = e.target.value
                filtersStore.setState({ city: nextCity })
                if (!nextCity) setPickedMun(null)
              }}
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
        selectedState={filters.state}
        onSelectState={(code, topicTitle, topicsList) => {
          filtersStore.setState({
            country: 'MX',
            state: code,
            city: '',
            ...(topicTitle ? { topic: topicTitle } : {}),
          })
          setSelectedTopics(Array.isArray(topicsList) ? topicsList : [])
          setPickedMun(null)
          setTimeout(() => {
            document.getElementById('pulse-municipal-section')?.scrollIntoView({ behavior: 'smooth', block: 'start' })
          }, 80)
        }}
        onOpenState={(stateCode) => {
          filtersStore.setState({ country: 'MX', state: stateCode })
          onOpenState?.(stateCode)
        }}
        belowMapSlot={
          filters.country === 'MX' && filters.state ? (
            <section id="pulse-municipal-section" className="ws-card" style={{ margin: '16px 0' }} aria-label={`Mapa municipal de ${stateName}`}>
              <div className="ws-header">
                <div>
                  <div className="ws-eyebrow">
                    <span className="ws-eyebrow-rule" aria-hidden="true" />
                    <span>Explorador estatal y municipal</span>
                  </div>
                  <h2 className="ws-title">Municipios de {stateName}</h2>
                  <p className="ws-subtitle">
                    <span className="topbar-dot" aria-hidden="true" />
                    <span>
                      {pickedMun
                        ? `Municipio activo: ${pickedMun.name}`
                        : 'Haz clic en un municipio del mapa para ver sus zonas cardinales y datos locales.'}
                    </span>
                  </p>
                </div>
                <button
                  type="button"
                  className="topbar-btn"
                  onClick={() => {
                    setPickedMun(null)
                    filtersStore.setState({ state: '', city: '' })
                  }}
                >
                  Ver todo México
                </button>
              </div>

              <MunicipalMap
                stateCode={filters.state}
                topic={filters.topic || selectedTopics[0] || ''}
                cities={munCities}
                loading={munLoading}
                selectedId={pickedMun?.id}
                onSelect={(m) => {
                  setPickedMun(m)
                  if (m?.name) filtersStore.setState({ city: m.name })
                }}
              />

              {pickedMun && (
                <MunicipalityZoneMap
                  stateCode={filters.state}
                  municipality={pickedMun}
                  topic={filters.topic || selectedTopics[0] || ''}
                />
              )}

              <div style={{ marginTop: 14 }}>
                <MunicipalityExplorer
                  stateCode={filters.state}
                  allowStateSwitch
                  allowCountryLevel
                  trendItems={selectedTopics.length ? selectedTopics : filters.topic ? [filters.topic] : []}
                  defaultSeed={filters.topic || selectedTopics[0] || ''}
                  pickedMunicipality={pickedMun}
                  onAnalyze={onAnalyze}
                />
              </div>
            </section>
          ) : null
        }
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
