import { useEffect, useMemo, useRef, useState } from 'react'
import useAsync from '../hooks/useAsync.js'
import { categoryLabel } from '../lib/categories.js'
import { topicCategory, useCategoryOverrides } from '../api/categoryApi.js'
import { downloadCsv } from '../features/reports/csv.js'
import { fetchDfsAutocomplete, fetchDfsSerp, fetchDfsStatus, fetchKeywordsVolume, fetchLocalDiscover, fetchStateMunicipalities } from '../api/dataforseo.js'
import { fmtInt, titleCase } from '../utils/format.js'
import { BUILTIN_MUNICIPALITIES, normLocKey, STATE_DFS_NAME } from '../utils/geo/mxLocations.js'
import { STATE_BY_CODE, STATES } from '../utils/geo/states.js'
import { fileSlug } from '../features/reports/xlsx.js'
import CategoryFilterPanel, { summarizeByCategory } from './CategoryFilterPanel.jsx'
import Icon from './Icon.jsx'
import { Card, Segmented } from './ui.jsx'

const MODES = [
  { value: 'tendencias', label: 'Volumen de tendencias' },
  { value: 'explorar', label: 'Qué busca más la gente' },
  { value: 'autocomplete', label: 'Autocompletado local' },
  { value: 'serp', label: 'Qué sale en Google aquí' },
]

const QUICK_SEEDS = [
  { label: 'Empleo y vacantes', seeds: ['empleo', 'trabajo', 'vacantes'] },
  { label: 'Trámites y gobierno', seeds: ['tramites', 'citas', 'pago predial', 'licencia'] },
  { label: 'Noticias y seguridad', seeds: ['noticias', 'hoy', 'accidente', 'seguridad'] },
  { label: 'Clima y servicios', seeds: ['clima', 'agua', 'luz cfe', 'trafico'] },
  { label: 'Becas y escuelas', seeds: ['becas', 'inscripciones', 'universidad', 'escuelas'] },
  { label: 'Rentas y vivienda', seeds: ['casas en venta', 'departamentos en renta', 'infonavit'] },
  { label: 'Salud y clínicas', seeds: ['imss', 'farmacia', 'clinica', 'dentista'] },
  { label: 'Comida y compras', seeds: ['restaurantes', 'ofertas', 'supermercado', 'envio'] },
]

function trendDelta(monthly = []) {
  if (monthly.length < 2) return null
  const last = monthly[monthly.length - 1]?.searchVolume ?? 0
  const prev = monthly[monthly.length - 2]?.searchVolume ?? 0
  if (prev <= 0) return null
  return Math.round(((last - prev) / prev) * 100)
}

/**
 * Explorador a 3 niveles (País → Estado → Municipio / Ciudad) respaldado por DataForSEO.
 * No ejecuta llamadas con costo de forma automática al abrir la página: siempre espera clic explícito
 * y aprovecha la caché de 24 h en el servidor.
 */
export default function MunicipalityExplorer({
  stateCode: initialStateCode = 'MX-JAL',
  allowStateSwitch = false,
  allowCountryLevel = false,
  trendItems = [],
  defaultSeed = '',
  defaultMode = 'tendencias',
  pickedMunicipality = null, // { id, name } elegido en el submapa municipal
  onMunicipalitySelect,
  focusedTopic = false,
  onAnalyze,
}) {
  const [selectedState, setSelectedState] = useState(initialStateCode || 'MX-JAL')
  const [scopeLevel, setScopeLevel] = useState('municipio') // 'pais' | 'estado' | 'municipio'
  const [municipalityId, setMunicipalityId] = useState('')
  const [mode, setMode] = useState(defaultMode)
  const [seedInput, setSeedInput] = useState(defaultSeed)
  const [runState, setRunState] = useState({ loading: false, error: null, verifyRequired: false })
  const [volResult, setVolResult] = useState(null)
  const [discResult, setDiscResult] = useState(null)
  const [autoResult, setAutoResult] = useState(null)
  const [serpResult, setSerpResult] = useState(null)
  const [serpQuery, setSerpQuery] = useState(defaultSeed)
  const [selectedCats, setSelectedCats] = useState([]) // [] = todas las categorías
  const overrides = useCategoryOverrides()
  const ctrlRef = useRef(null)

  useEffect(() => {
    if (initialStateCode && STATE_BY_CODE[initialStateCode]) {
      setSelectedState(initialStateCode)
    }
  }, [initialStateCode])

  useEffect(() => {
    if (defaultSeed) {
      setSeedInput(defaultSeed)
      setSerpQuery(defaultSeed)
    }
  }, [defaultSeed])

  const status = useAsync((signal) => fetchDfsStatus(signal), [])
  const locs = useAsync((signal) => fetchStateMunicipalities(selectedState, signal), [selectedState])

  // Nombres con que se puede reconocer un municipio: "Cancún (Benito Juárez)" → cancun, benito juarez.
  const keysOf = (m) => {
    const paren = /\(([^)]+)\)/.exec(m.name ?? '')?.[1]
    return [normLocKey(m.name), normLocKey(m.queryName), paren ? normLocKey(paren) : ''].filter(Boolean)
  }

  const findMun = (list, rawName) => {
    const k = normLocKey(rawName)
    if (!k) return null
    return (
      list.find((m) => keysOf(m).includes(k)) ??
      list.find((m) => keysOf(m).some((mk) => mk.length >= 4 && (k.includes(mk) || mk.includes(k)))) ??
      null
    )
  }

  const municipalities = useMemo(() => {
    const list = locs.data?.items?.length ? locs.data.items : (BUILTIN_MUNICIPALITIES[selectedState] ?? [])
    if (!pickedMunicipality?.name) return list
    if (findMun(list, pickedMunicipality.name)) return list
    // Municipio del mapa que no está en el catálogo: se consulta por su nombre oficial.
    return [
      {
        id: `inegi:${pickedMunicipality.id}`,
        name: pickedMunicipality.name,
        queryName: pickedMunicipality.name,
        locationName: `${normLocKey(pickedMunicipality.name).replace(/\b\w/g, (c) => c.toUpperCase())},${STATE_DFS_NAME[selectedState] ?? 'Mexico'}`,
        stateCode: selectedState,
        custom: true,
      },
      ...list,
    ]
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [locs.data, selectedState, pickedMunicipality])

  const lastAutoPickRef = useRef('')

  // Al tocar un municipio en el submapa, queda elegido aquí y carga de inmediato sus tendencias.
  useEffect(() => {
    if (!pickedMunicipality?.name) return
    const found = findMun(municipalities, pickedMunicipality.name)
    if (!found) return
    setScopeLevel('municipio')
    setMunicipalityId(found.id)

    const pickKey = `${selectedState}|${found.id}`
    if (lastAutoPickRef.current === pickKey) return
    lastAutoPickRef.current = pickKey

    const target = found.custom
      ? { stateCode: selectedState, municipalityId: null, locationName: found.locationName }
      : { stateCode: selectedState, municipalityId: found.id }

    if (mode === 'tendencias' && candidateKeywords.length > 0) {
      ctrlRef.current?.abort()
      const ctrl = new AbortController()
      ctrlRef.current = ctrl
      setRunState({ loading: true, error: null, verifyRequired: false })
      fetchKeywordsVolume({ keywords: candidateKeywords, ...target }, ctrl.signal)
        .then((data) => {
          setVolResult(data)
          setRunState({ loading: false, error: null, verifyRequired: false })
          status.reload?.()
        })
        .catch((e) => {
          if (e.name === 'AbortError') return
          setRunState({
            loading: false,
            error: e.message,
            verifyRequired: e.code === 'DFS_VERIFY_REQUIRED' || /verificar tu cuenta/i.test(e.message),
          })
        })
    } else if (mode === 'explorar') {
      const seeds = seedInput.split(',').map((s) => s.trim()).filter(Boolean)
      const activeSeeds = seeds.length ? seeds : ['noticias', 'empleo', 'clima', 'tramites', 'deportes', 'precio']
      ctrlRef.current?.abort()
      const ctrl = new AbortController()
      ctrlRef.current = ctrl
      setRunState({ loading: true, error: null, verifyRequired: false })
      fetchLocalDiscover({ seeds: activeSeeds, ...target, limit: 80 }, ctrl.signal)
        .then((data) => {
          setDiscResult(data)
          setRunState({ loading: false, error: null, verifyRequired: false })
          status.reload?.()
        })
        .catch((e) => {
          if (e.name === 'AbortError') return
          setRunState({
            loading: false,
            error: e.message,
            verifyRequired: e.code === 'DFS_VERIFY_REQUIRED' || /verificar tu cuenta/i.test(e.message),
          })
        })
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pickedMunicipality, municipalities])

  useEffect(() => {
    if (!municipalities.length) {
      setMunicipalityId('')
      return
    }
    if (!municipalities.some((m) => m.id === municipalityId)) {
      setMunicipalityId(municipalities[0].id)
    }
  }, [municipalities, municipalityId])

  const stateName = STATE_BY_CODE[selectedState]?.name ?? selectedState
  const currentMun = municipalities.find((m) => m.id === municipalityId) ?? municipalities[0] ?? null

  const targetParams = () => {
    if (scopeLevel === 'pais') return { stateCode: null, municipalityId: null }
    if (scopeLevel === 'estado') return { stateCode: selectedState, municipalityId: null }
    if (currentMun?.custom) return { stateCode: selectedState, municipalityId: null, locationName: currentMun.locationName }
    return { stateCode: selectedState, municipalityId: currentMun?.id ?? null }
  }

  const targetLabel =
    scopeLevel === 'pais'
      ? 'Todo México'
      : scopeLevel === 'estado'
        ? `${stateName} (todo el estado)`
        : currentMun
          ? `${currentMun.name}, ${STATE_BY_CODE[selectedState]?.short ?? selectedState}`
          : stateName

  const candidateKeywords = useMemo(() => {
    const list = (trendItems ?? []).map((t) => (typeof t === 'string' ? t : t?.title)).filter(Boolean)
    if (!list.length && defaultSeed?.trim()) list.push(defaultSeed.trim())
    return [...new Set(list)].slice(0, 40)
  }, [trendItems, defaultSeed])

  const runVolume = async () => {
    if (!candidateKeywords.length) return
    ctrlRef.current?.abort()
    const ctrl = new AbortController()
    ctrlRef.current = ctrl
    setRunState({ loading: true, error: null, verifyRequired: false })
    try {
      const data = await fetchKeywordsVolume({ keywords: candidateKeywords, ...targetParams() }, ctrl.signal)
      setVolResult(data)
      setRunState({ loading: false, error: null, verifyRequired: false })
      status.reload?.()
    } catch (e) {
      if (e.name === 'AbortError') return
      setRunState({
        loading: false,
        error: e.message,
        verifyRequired: e.code === 'DFS_VERIFY_REQUIRED' || /verificar tu cuenta/i.test(e.message),
      })
    }
  }

  const runDiscover = async (customSeeds = null) => {
    const seeds = customSeeds ?? seedInput.split(',').map((s) => s.trim()).filter(Boolean)
    if (!seeds.length) return
    ctrlRef.current?.abort()
    const ctrl = new AbortController()
    ctrlRef.current = ctrl
    setRunState({ loading: true, error: null, verifyRequired: false })
    try {
      const data = await fetchLocalDiscover({ seeds, ...targetParams(), limit: 80 }, ctrl.signal)
      setDiscResult(data)
      setRunState({ loading: false, error: null, verifyRequired: false })
      status.reload?.()
    } catch (e) {
      if (e.name === 'AbortError') return
      setRunState({
        loading: false,
        error: e.message,
        verifyRequired: e.code === 'DFS_VERIFY_REQUIRED' || /verificar tu cuenta/i.test(e.message),
      })
    }
  }

  const runAutocomplete = async () => {
    const kw = (serpQuery || candidateKeywords[0] || '').trim()
    if (!kw) return
    ctrlRef.current?.abort()
    const ctrl = new AbortController()
    ctrlRef.current = ctrl
    setRunState({ loading: true, error: null, verifyRequired: false })
    try {
      const data = await fetchDfsAutocomplete({ keyword: kw, ...targetParams() }, ctrl.signal)
      setAutoResult(data)
      setRunState({ loading: false, error: null, verifyRequired: false })
      status.reload?.()
    } catch (e) {
      if (e.name === 'AbortError') return
      setRunState({
        loading: false,
        error: e.message,
        verifyRequired: e.code === 'DFS_VERIFY_REQUIRED' || /verificar tu cuenta/i.test(e.message),
      })
    }
  }

  const runSerp = async () => {
    const kw = (serpQuery || candidateKeywords[0] || '').trim()
    if (!kw) return
    ctrlRef.current?.abort()
    const ctrl = new AbortController()
    ctrlRef.current = ctrl
    setRunState({ loading: true, error: null, verifyRequired: false })
    try {
      const data = await fetchDfsSerp({ keyword: kw, ...targetParams() }, ctrl.signal)
      setSerpResult(data)
      setRunState({ loading: false, error: null, verifyRequired: false })
      status.reload?.()
    } catch (e) {
      if (e.name === 'AbortError') return
      setRunState({
        loading: false,
        error: e.message,
        verifyRequired: e.code === 'DFS_VERIFY_REQUIRED' || /verificar tu cuenta/i.test(e.message),
      })
    }
  }

  const activeData = mode === 'tendencias' ? volResult : mode === 'explorar' ? discResult : null
  const classifiedItems = useMemo(() => {
    const raw = activeData?.items ?? []
    return raw.map((it) => ({
      ...it,
      catId: topicCategory(it.title || it.keyword, '', overrides).category,
    }))
  }, [activeData, overrides])

  const catSummary = useMemo(
    () => summarizeByCategory(classifiedItems, (it) => it.catId, (it) => Math.max(1, it.searchVolume ?? 0)),
    [classifiedItems],
  )
  const shownItems = selectedCats.length ? classifiedItems.filter((it) => selectedCats.includes(it.catId)) : classifiedItems
  const toggleCat = (id) => setSelectedCats((prev) => (prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]))
  const maxVol = Math.max(...(shownItems.map((i) => i.searchVolume ?? 0)), 1)

  const exportCurrentCsv = () => {
    if (!activeData?.items?.length) return
    downloadCsv(
      `volumen_${fileSlug(activeData.locationLabel)}_${mode}.csv`,
      ['posicion', 'busqueda', 'busquedas_mensuales', 'competencia', 'cpc_usd', 'ubicacion'],
      activeData.items.map((it, idx) => [
        idx + 1,
        it.title || it.keyword,
        it.searchVolume ?? 0,
        it.competition ?? '',
        it.cpc ?? '',
        activeData.locationLabel,
      ]),
    )
  }

  const verifyBanner = runState.verifyRequired || locs.data?.verifyRequired || status.data?.verifyRequired

  return (
    <Card
      title={allowCountryLevel ? 'Volumen mensual local · DataForSEO (País, Estado y Municipio)' : `Volumen mensual local · Municipios de ${stateName}`}
      subtitle={
        <span>
          Mide el volumen real de búsqueda mensual en <strong>{targetLabel}</strong> para el tema del buscador superior (o consulta otra semilla solo en este bloque · caché 24 h)
        </span>
      }
      actions={
        <div className="dfs-badges">
          {status.data?.configured ? (
            <span className="dfs-pill">
              <Icon name="layers" size={13} /> {status.data.sandbox ? 'Sandbox ($0)' : status.data.balance != null ? `Saldo: $${Number(status.data.balance).toFixed(2)} USD` : 'DataForSEO activo'}
            </span>
          ) : (
            <span className="dfs-pill dfs-pill-muted">Configura DATAFORSEO en .env</span>
          )}
          {activeData?.items?.length > 0 && (
            <button type="button" className="btn btn-sm" onClick={exportCurrentCsv}>
              CSV
            </button>
          )}
        </div>
      }
    >
      {verifyBanner && (
        <div className="dfs-verify-alert" role="status">
          <div>
            <strong>Último paso en tu cuenta de DataForSEO:</strong> DataForSEO reconoció tus credenciales y tu saldo de <strong>$1.00 USD</strong>, pero pide confirmar tu cuenta por única vez en su panel antes de liberar datos municipales.
          </div>
          <a className="btn btn-sm btn-primary" href="https://app.dataforseo.com/" target="_blank" rel="noreferrer">
            Verificar en app.dataforseo.com <Icon name="external" size={13} />
          </a>
        </div>
      )}

      <div className="dfs-controls">
        <label className="field">
          <span>Nivel geográfico</span>
          <select className="select" value={scopeLevel} onChange={(e) => setScopeLevel(e.target.value)}>
            <option value="municipio">Municipio / Ciudad</option>
            <option value="estado">Todo el estado ({stateName})</option>
            {allowCountryLevel && <option value="pais">Todo México (nivel nacional)</option>}
          </select>
        </label>

        {scopeLevel !== 'pais' && allowStateSwitch && (
          <label className="field">
            <span>Estado</span>
            <select className="select" value={selectedState} onChange={(e) => setSelectedState(e.target.value)}>
              {STATES.map((s) => (
                <option key={s.code} value={s.code}>
                  {s.name}
                </option>
              ))}
            </select>
          </label>
        )}

        {scopeLevel === 'municipio' && (
          <label className="field dfs-mun-field">
            <span>
              Municipio / Alcaldía / Ciudad de {stateName} ({municipalities.length})
            </span>
            <select
              className="select"
              value={municipalityId}
              onChange={(e) => {
                const nextId = e.target.value
                setMunicipalityId(nextId)
                const found = municipalities.find((m) => m.id === nextId)
                if (found) onMunicipalitySelect?.(found)
              }}
            >
              {municipalities.map((m) => (
                <option key={m.id} value={m.id}>
                  {m.name}
                </option>
              ))}
            </select>
          </label>
        )}

        <div className="dfs-mode-wrap">
          <Segmented options={MODES} value={mode} onChange={setMode} />
        </div>
      </div>

      {mode === 'tendencias' ? (
        <div className="dfs-action-box">
          <p className="note" style={{ margin: 0 }}>
            Mide en <strong>una sola consulta por lote</strong> cuántas búsquedas reales al mes tiene cada uno de los{' '}
            <strong>{candidateKeywords.length} temas</strong> actuales dentro de <strong>{targetLabel}</strong>.
          </p>
          <button
            type="button"
            className="btn btn-primary"
            disabled={runState.loading || !candidateKeywords.length}
            onClick={runVolume}
          >
            <Icon name="trending" size={15} />{' '}
            {runState.loading ? `Consultando ${targetLabel}…` : `Medir ${candidateKeywords.length} temas en ${targetLabel}`}
          </button>
        </div>
      ) : mode === 'explorar' ? (
        <div className="dfs-discover-box">
          <form
            className="dfs-seed-form"
            onSubmit={(e) => {
              e.preventDefault()
              runDiscover()
            }}
          >
            <input
              className="input"
              value={seedInput}
              onChange={(e) => setSeedInput(e.target.value)}
              placeholder={`Escribe un tema o giro en ${targetLabel} (ej. empleo, trámites, casas, noticias)…`}
              aria-label="Tema o categoría para explorar en el municipio"
            />
            <button type="submit" className="btn btn-primary" disabled={runState.loading || !seedInput.trim()}>
              <Icon name="search" size={15} /> {runState.loading ? 'Consultando…' : 'Descubrir qué buscan más'}
            </button>
          </form>
          {!focusedTopic && (
            <div className="topic-chips" aria-label="Categorías rápidas">
              {QUICK_SEEDS.map((q) => (
                <button
                  key={q.label}
                  type="button"
                  className="chip"
                  disabled={runState.loading}
                  onClick={() => {
                    setSeedInput(q.seeds.join(', '))
                    runDiscover(q.seeds)
                  }}
                >
                  {q.label}
                </button>
              ))}
            </div>
          )}
        </div>
      ) : (
        <div className="dfs-discover-box">
          <form
            className="dfs-seed-form"
            onSubmit={(e) => {
              e.preventDefault()
              if (mode === 'autocomplete') runAutocomplete()
              else runSerp()
            }}
          >
            <input
              className="input"
              value={serpQuery}
              onChange={(e) => setSerpQuery(e.target.value)}
              placeholder={
                mode === 'autocomplete'
                  ? `Escribe un inicio de búsqueda en ${targetLabel} (ej. empleo en, clima)…`
                  : `Escribe un tema para ver qué muestra Google hoy en ${targetLabel}…`
              }
              aria-label="Tema para consultar en Google"
            />
            <button type="submit" className="btn btn-primary" disabled={runState.loading || !(serpQuery || candidateKeywords[0])}>
              <Icon name="search" size={15} />{' '}
              {runState.loading
                ? 'Consultando…'
                : mode === 'autocomplete'
                  ? `Autocompletar en ${targetLabel}`
                  : `Ver resultados en ${targetLabel}`}
            </button>
          </form>
        </div>
      )}

      {runState.loading && (
        <div className="load-bar" role="status" style={{ marginTop: '0.75rem' }}>
          <span>Consultando {targetLabel} en DataForSEO…</span>
          <progress />
        </div>
      )}

      {runState.error && !runState.verifyRequired && <p className="error" style={{ marginTop: '0.75rem' }}>{runState.error}</p>}

      {mode === 'autocomplete' && autoResult && (
        <div className="dfs-results">
          <div className="dfs-results-head">
            <span>
              <strong>{autoResult.locationLabel}</strong> · {autoResult.suggestions.length} sugerencias locales de Google para «{autoResult.keyword}»
            </span>
            <span className="dfs-meta">
              {autoResult.cached ? 'Desde caché 24 h ($0.00)' : autoResult.cost ? `Costo API: $${autoResult.cost.toFixed(4)} USD` : 'Actualizado'}
            </span>
          </div>
          {autoResult.suggestions.length === 0 ? (
            <p className="empty">Google no devolvió sugerencias de autocompletado para «{autoResult.keyword}» en {autoResult.locationLabel}.</p>
          ) : (
            <div className="topic-chips">
              {autoResult.suggestions.map((s, i) => (
                <button
                  key={`${s.text}-${i}`}
                  type="button"
                  className="chip"
                  onClick={() => (onAnalyze ? onAnalyze(s.text) : setSerpQuery(s.text))}
                >
                  {s.text}
                </button>
              ))}
            </div>
          )}
        </div>
      )}

      {mode === 'serp' && serpResult && (
        <div className="dfs-results">
          <div className="dfs-results-head">
            <span>
              <strong>{serpResult.locationLabel}</strong> · Resultados reales de Google para «{serpResult.keyword}»
            </span>
            <span className="dfs-meta">
              {serpResult.cached ? 'Desde caché 6 h ($0.00)' : serpResult.cost ? `Costo API: $${serpResult.cost.toFixed(4)} USD` : 'Actualizado'}
            </span>
          </div>
          {serpResult.peopleAlsoAsk?.length > 0 && (
            <div className="topic-dfs-box">
              <h4>Más preguntas de la gente en {serpResult.locationLabel}</h4>
              <ul className="dfs-paa-list">
                {serpResult.peopleAlsoAsk.map((q, i) => (
                  <li key={i}>
                    <strong>{q.question}</strong>
                    {q.answer && <p>{q.answer}</p>}
                  </li>
                ))}
              </ul>
            </div>
          )}
          {serpResult.topStories?.length > 0 && (
            <div className="topic-dfs-box">
              <h4>Noticias destacadas ahí</h4>
              <ol className="trend-list">
                {serpResult.topStories.map((s, i) => (
                  <li key={i} className="trend-row">
                    <span className="trend-rank">{i + 1}</span>
                    <div className="trend-main">
                      <p className="trend-title">
                        <a href={s.url} target="_blank" rel="noreferrer">{s.title}</a>
                      </p>
                      <p className="trend-why">{s.source}</p>
                    </div>
                  </li>
                ))}
              </ol>
            </div>
          )}
          <div className="topic-dfs-box">
            <h4>Resultados orgánicos locales</h4>
            <ol className="trend-list">
              {(serpResult.organic ?? []).map((o, i) => (
                <li key={`${o.url}-${i}`} className="trend-row">
                  <span className="trend-rank">{o.rank ?? i + 1}</span>
                  <div className="trend-main">
                    <p className="trend-title">
                      <a href={o.url} target="_blank" rel="noreferrer">{o.title}</a>
                    </p>
                    <p className="trend-why">
                      <span>{o.domain}</span>
                      {o.description && <span> · {o.description}</span>}
                    </p>
                  </div>
                </li>
              ))}
            </ol>
          </div>
        </div>
      )}

      {activeData && (
        <div className="dfs-results">
          <div className="dfs-results-head">
            <span>
              <strong>{activeData.locationLabel}</strong>
              {seedInput.trim() ? <> · Tema: <strong>«{seedInput.trim()}»</strong></> : null}
              {' · '}
              {shownItems.length}
              {selectedCats.length ? ` de ${classifiedItems.length}` : ''} búsquedas ordenadas por volumen mensual
            </span>
            <span className="dfs-meta">
              {activeData.cached ? 'Desde caché 24 h ($0.00)' : activeData.cost ? `Costo API: $${activeData.cost.toFixed(4)} USD` : 'Actualizado'}
            </span>
          </div>

          {classifiedItems.length > 0 && (
            <CategoryFilterPanel
              title={`Categorías en ${activeData.locationLabel}`}
              summary={catSummary}
              selected={selectedCats}
              onToggle={toggleCat}
              onClear={() => setSelectedCats([])}
              totalCount={classifiedItems.length}
              formatMetric={(c) => `${fmtInt(c.count)}`}
            />
          )}

          {shownItems.length === 0 ? (
            <p className="empty">
              {selectedCats.length
                ? 'No hay búsquedas en las categorías seleccionadas. Pulsa «Todas» para ver todo.'
                : `No se reportaron búsquedas mensuales con volumen suficiente para esa combinación en ${activeData.locationLabel}.`}
            </p>
          ) : (
            <ol className="dfs-rank-list">
              {shownItems.map((it, idx) => {
                const vol = it.searchVolume ?? 0
                const pct = maxVol > 0 ? Math.max((vol / maxVol) * 100, vol > 0 ? 3 : 0) : 0
                const delta = trendDelta(it.monthly)
                const label = titleCase(it.title || it.keyword)
                return (
                  <li key={`${it.keyword}-${idx}`} className="dfs-rank-row">
                    <span className="trend-rank">{idx + 1}</span>
                    <div className="dfs-rank-main">
                      <div className="dfs-rank-top">
                        <strong>{label}</strong>
                        <small className="topic-rank-cat">{categoryLabel(it.catId)}</small>
                        {delta != null && delta !== 0 && (
                          <span className={delta > 0 ? 'dfs-delta dfs-up' : 'dfs-delta dfs-down'}>
                            {delta > 0 ? `+${delta}%` : `${delta}%`} últ. mes
                          </span>
                        )}
                      </div>
                      <div className="dfs-bar-track">
                        <span className="dfs-bar-fill" style={{ width: `${pct}%` }} />
                      </div>
                    </div>
                    <div className="dfs-rank-side">
                      <span className="trend-searches">{fmtInt(vol)}</span>
                      <span className="trend-searches-label">búsquedas / mes</span>
                    </div>
                    {onAnalyze && (
                      <button
                        type="button"
                        className="icon-btn"
                        onClick={() => onAnalyze(it.title || it.keyword)}
                        title={`Analizar «${label}»`}
                      >
                        <Icon name="target" size={15} />
                      </button>
                    )}
                  </li>
                )
              })}
            </ol>
          )}
        </div>
      )}
    </Card>
  )
}
