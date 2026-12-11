import { useEffect, useMemo, useRef, useState } from 'react'
import { filtersStore, useFiltersStore } from '../../stores/filtersStore.js'
import { AGE_GROUPS, SEXES } from '../../lib/demographics.js'
import {
  ALL_COUNTRY_OPTIONS,
  formatGeoPath,
  getCitiesForState,
  getStatesForCountry,
  loadStatesForCountry,
} from '../../utils/geo/geoHierarchy.js'
import { PRIORITY_PLATFORMS, SEARCH_MODES } from './index.js'
import ReportModal from '../reports/ReportModal.jsx'
import StatesView from '../../views/StatesView.jsx'
import TopicView from '../../views/TopicView.jsx'
import SearchesView from '../../views/SearchesView.jsx'

export default function SearchWorkspace({
  period,
  setPeriod,
  country,
  setCountry,
  canSave,
  canEditCategories,
  canSeeStates,
  canSeeTopic,
  canSeeSearches,
  onCompare,
  onAnalyze,
}) {
  const filters = useFiltersStore()
  const [draft, setDraft] = useState(filters.topic)
  const [reportOpen, setReportOpen] = useState(false)
  const [listening, setListening] = useState(false)
  const [voiceError, setVoiceError] = useState('')
  const [topicSubMode, setTopicSubMode] = useState('topic') // 'topic' | 'searches'
  const [states, setStates] = useState(() => getStatesForCountry(filters.country))
  const recognitionRef = useRef(null)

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

  const submitSearch = (e) => {
    e?.preventDefault()
    const clean = draft.trim()
    filtersStore.setState({ topic: clean })
  }

  const toggleVoice = () => {
    setVoiceError('')
    const SpeechRec = window.SpeechRecognition || window.webkitSpeechRecognition
    if (!SpeechRec) {
      setVoiceError('Tu navegador no soporta dictado por voz.')
      return
    }
    if (listening && recognitionRef.current) {
      recognitionRef.current.stop()
      setListening(false)
      return
    }
    const rec = new SpeechRec()
    rec.lang = 'es-MX'
    rec.interimResults = false
    rec.onstart = () => setListening(true)
    rec.onend = () => setListening(false)
    rec.onerror = () => {
      setListening(false)
      setVoiceError('No se pudo capturar audio. Verifica el permiso del micrófono.')
    }
    rec.onresult = (event) => {
      const transcript = event.results?.[0]?.[0]?.transcript?.trim()
      if (transcript) {
        setDraft(transcript)
        filtersStore.setState({ topic: transcript, searchMode: 'topic' })
      }
    }
    recognitionRef.current = rec
    rec.start()
  }

  return (
    <div>
      <section className="ws-card ws-card--search" aria-label="Buscar tendencias">
        <div className="ws-header">
          <div>
            <div className="ws-eyebrow">
              <span className="ws-eyebrow-rule" aria-hidden="true" />
              <span>Consulta dirigida</span>
            </div>
            <h2 className="ws-title">Buscar tendencias</h2>
            <p className="ws-subtitle">
              <span className="topbar-dot" aria-hidden="true" />
              <span>Zona activa: {formatGeoPath(filters)}</span>
            </p>
          </div>
          <button type="button" className="ws-report-btn" onClick={() => setReportOpen(true)}>
            Generar Reporte
          </button>
        </div>

        <form className="ws-search-row" onSubmit={submitSearch}>
          <div className="ws-search-modes" role="radiogroup" aria-label="Modo de búsqueda">
            {SEARCH_MODES.map((m) => (
              <label key={m.id} className="ws-radio">
                <input
                  type="radio"
                  name="searchMode"
                  checked={filters.searchMode === m.id}
                  onChange={() => filtersStore.setState({ searchMode: m.id })}
                />
                <span>{m.label}</span>
              </label>
            ))}
          </div>

          <div className="ws-search-box">
            <input
              type="search"
              value={draft}
              onChange={(e) => setDraft(e.target.value)}
              placeholder={
                filters.searchMode === 'zone'
                  ? 'Filtra o busca un tema dentro de la zona seleccionada…'
                  : 'Escribe un tema, marca o palabra clave…'
              }
            />
            <button
              type="button"
              className={`ws-icon-btn${listening ? ' is-listening' : ''}`}
              onClick={toggleVoice}
              title={listening ? 'Detener dictado' : 'Buscar por voz'}
              aria-label="Buscar por voz"
            >
              🎤
            </button>
            <button type="submit" className="ws-search-submit">
              Buscar
            </button>
          </div>
        </form>

        {voiceError && (
          <p className="ws-hint" style={{ color: '#dc2626', marginTop: -6, marginBottom: 10 }}>
            {voiceError}
          </p>
        )}

        <div className="ws-filters-grid">
          <div className="ws-field">
            <label htmlFor="search-country">País</label>
            <select id="search-country" value={filters.country} onChange={(e) => handleCountry(e.target.value)}>
              {ALL_COUNTRY_OPTIONS.map((c) => (
                <option key={c.code || 'world'} value={c.code}>
                  {c.name}
                </option>
              ))}
            </select>
          </div>

          <div className="ws-field">
            <label htmlFor="search-state">Estado</label>
            <select
              id="search-state"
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
            <label htmlFor="search-city">Ciudad / Municipio</label>
            <select
              id="search-city"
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
            <label htmlFor="search-neighborhood">Colonia</label>
            <select id="search-neighborhood" value={filters.neighborhood} disabled>
              <option value="">Próximamente (fuente hiperlocal)</option>
            </select>
          </div>

          <div className="ws-field">
            <label htmlFor="search-from">Fecha desde</label>
            <input
              id="search-from"
              type="date"
              value={filters.dateFrom}
              onChange={(e) => filtersStore.setState({ dateFrom: e.target.value })}
            />
          </div>

          <div className="ws-field">
            <label htmlFor="search-to">Fecha hasta</label>
            <input
              id="search-to"
              type="date"
              value={filters.dateTo}
              onChange={(e) => filtersStore.setState({ dateTo: e.target.value })}
            />
          </div>

          <div className="ws-field">
            <label htmlFor="search-phrase">Frase completa / palabras</label>
            <select
              id="search-phrase"
              value={filters.phraseMode}
              onChange={(e) => filtersStore.setState({ phraseMode: e.target.value })}
            >
              <option value="all">Todas (frases y palabras)</option>
              <option value="exact">Frase completa exacta</option>
              <option value="words">Palabras individuales</option>
            </select>
          </div>

          <div className="ws-field">
            <label htmlFor="search-platform">Red social / Fuente</label>
            <select
              id="search-platform"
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

          <div className="ws-field">
            <label htmlFor="search-age">Edades (Estimado INEGI)</label>
            <select
              id="search-age"
              value={filters.ageGroup}
              onChange={(e) => filtersStore.setState({ ageGroup: e.target.value })}
            >
              <option value="">Todos los rangos</option>
              {AGE_GROUPS.map((g) => (
                <option key={g} value={g}>
                  {g} años
                </option>
              ))}
            </select>
          </div>

          <div className="ws-field">
            <label htmlFor="search-sex">Sexo (Estimado INEGI)</label>
            <select
              id="search-sex"
              value={filters.sex}
              onChange={(e) => filtersStore.setState({ sex: e.target.value })}
            >
              <option value="">Todos</option>
              {SEXES.map((s) => (
                <option key={s} value={s}>
                  {s}
                </option>
              ))}
            </select>
          </div>
        </div>
      </section>

      {filters.searchMode === 'zone' && canSeeStates && (
        <StatesView
          country={country}
          setCountry={handleCountry}
          canSave={canSave}
          canEditCategories={canEditCategories}
          onAnalyze={onAnalyze}
        />
      )}

      {filters.searchMode === 'topic' && (
        <>
          {canSeeTopic && canSeeSearches && (
            <div style={{ display: 'flex', gap: 8, padding: '0 24px' }}>
              <button
                type="button"
                className="topbar-btn"
                style={topicSubMode === 'topic' ? { borderColor: 'var(--accent)', color: 'var(--accent)' } : undefined}
                onClick={() => setTopicSubMode('topic')}
              >
                Analizar tema
              </button>
              <button
                type="button"
                className="topbar-btn"
                style={topicSubMode === 'searches' ? { borderColor: 'var(--accent)', color: 'var(--accent)' } : undefined}
                onClick={() => setTopicSubMode('searches')}
              >
                Qué busca la gente (autocompletado)
              </button>
            </div>
          )}

          {topicSubMode === 'topic' && canSeeTopic && (
            <TopicView
              topic={filters.topic}
              setTopic={(t) => {
                setDraft(t)
                filtersStore.setState({ topic: t })
              }}
              period={period}
              setPeriod={setPeriod}
              country={country}
              setCountry={handleCountry}
              canSave={canSave}
              canEditCategories={canEditCategories}
              onCompare={onCompare}
            />
          )}

          {topicSubMode === 'searches' && canSeeSearches && (
            <SearchesView
              start={filters.topic}
              country={country}
              setCountry={handleCountry}
              canSave={canSave}
            />
          )}
        </>
      )}

      {reportOpen && <ReportModal contextLabel="Buscar" onClose={() => setReportOpen(false)} />}
    </div>
  )
}
