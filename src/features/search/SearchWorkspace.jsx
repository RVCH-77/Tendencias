import { useEffect, useMemo, useRef, useState } from 'react'
import {
  Area,
  AreaChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts'
import { fetchComparison, pointDate } from '../../api/compare.js'
import { fetchStateMunicipalitiesVolume } from '../../api/dataforseo.js'
import Icon from '../../components/Icon.jsx'
import MexicoMap from '../../components/MexicoMap.jsx'
import MunicipalMap from '../../components/MunicipalMap.jsx'
import MunicipalityZoneMap from '../../components/MunicipalityZoneMap.jsx'
import MunicipalityExplorer from '../../components/MunicipalityExplorer.jsx'
import TopicDfsCard from '../../components/TopicDfsCard.jsx'
import { searchNews, searchNewsQuery } from '../../lib/sources/googleNews.js'
import { searchYouTubeVideos, youtubeEnabled } from '../../lib/sources/youtube.js'
import { expandQuery, summarize } from '../../lib/suggest.js'
import { filtersStore, useFiltersStore } from '../../stores/filtersStore.js'
import { fmtDate, fmtInt } from '../../utils/format.js'
import {
  ALL_COUNTRY_OPTIONS,
  formatGeoPath,
  getCitiesForState,
  getStatesForCountry,
  loadStatesForCountry,
} from '../../utils/geo/geoHierarchy.js'
import { regionFor } from '../../utils/geo/countries.js'
import { STATES } from '../../utils/geo/states.js'
import ReportModal from '../reports/ReportModal.jsx'
import StatesView from '../../views/StatesView.jsx'
import MediaCoveragePanel from './MediaCoveragePanel.jsx'
import OpenSocialPanel from './OpenSocialPanel.jsx'
import SocialPlatformsPanel from './SocialPlatformsPanel.jsx'
import { PRIORITY_PLATFORMS } from './index.js'

const EXAMPLES = ['brujo', 'GTA 6', 'Bad Bunny', 'Mundial 2026', 'Checo Pérez']

const RANGE_OPTIONS = [
  { id: '7d', label: '7 días', days: 7, apiPeriod: '30d' },
  { id: '30d', label: '30 días', days: 30, apiPeriod: '30d' },
  { id: '90d', label: '3 meses', days: 90, apiPeriod: '90d' },
  { id: '12m', label: '12 meses', days: 365, apiPeriod: '12m' },
]

const UI_MODES = [
  { id: 'advanced', label: 'Búsqueda avanzada', icon: 'layers', storeMode: 'topic' },
  { id: 'topic', label: 'Por tema', icon: 'target', storeMode: 'topic' },
  { id: 'zone', label: 'Por ubicación', icon: 'pin', storeMode: 'zone' },
]

function HeroArtwork() {
  return (
    <svg className="td-hero-art" viewBox="0 0 320 150" fill="none" aria-hidden="true">
      <rect x="64" y="16" width="242" height="122" rx="14" fill="rgba(255,255,255,0.09)" stroke="rgba(255,255,255,0.2)" />
      <rect x="18" y="48" width="126" height="82" rx="12" fill="rgba(255,255,255,0.08)" stroke="rgba(255,255,255,0.18)" />
      <path
        d="M86 108C108 108 118 68 142 74C166 80 178 46 208 52C232 57 248 34 276 38"
        stroke="#93c5fd"
        strokeWidth="3"
        strokeLinecap="round"
      />
      <path
        d="M86 108C108 108 118 68 142 74C166 80 178 46 208 52C232 57 248 34 276 38V118H86V108Z"
        fill="url(#tdHeroArea)"
      />
      <rect x="218" y="88" width="14" height="30" rx="4" fill="rgba(255,255,255,0.45)" />
      <rect x="240" y="72" width="14" height="46" rx="4" fill="rgba(255,255,255,0.65)" />
      <rect x="262" y="54" width="14" height="64" rx="4" fill="rgba(255,255,255,0.88)" />
      <path
        d="M34 102C48 92 56 80 68 84C80 88 90 70 108 68C118 67 124 72 130 66"
        stroke="#60a5fa"
        strokeWidth="2.4"
        strokeLinecap="round"
      />
      <defs>
        <linearGradient id="tdHeroArea" x1="181" y1="38" x2="181" y2="118" gradientUnits="userSpaceOnUse">
          <stop stopColor="#3b82f6" stopOpacity="0.45" />
          <stop offset="1" stopColor="#3b82f6" stopOpacity="0" />
        </linearGradient>
      </defs>
    </svg>
  )
}

function stateNameFromCode(code) {
  if (!code) return ''
  return STATES.find((s) => s.code === code)?.name ?? code
}

const normalizeText = (str = '') =>
  String(str)
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')

const STATE_ALIASES = {
  'MX-DIF': ['cdmx', 'ciudad de mexico', 'df', 'distrito federal', 'valle de mexico', 'alcaldia'],
  'MX-MEX': ['edomex', 'estado de mexico', 'toluca', 'ecatepec', 'naucalpan', 'nezahualcoyotl', 'tlalnepantla'],
  'MX-JAL': ['jalisco', 'guadalajara', 'gdl', 'zapopan', 'tlaquepaque', 'puerto vallarta'],
  'MX-NLE': ['nuevo leon', 'monterrey', 'mty', 'san pedro', 'guadalupe nl', 'apodaca'],
  'MX-PUE': ['puebla', 'cholula', 'tehuacan'],
  'MX-VER': ['veracruz', 'xalapa', 'coatzacoalcos', 'boca del rio', 'poza rica'],
  'MX-GUA': ['guanajuato', 'leon', 'irapuato', 'celaya', 'salamanca', 'san miguel de allende'],
  'MX-BCN': ['baja california', 'tijuana', 'mexicali', 'ensenada'],
  'MX-BCS': ['baja california sur', 'la paz', 'los cabos', 'cabo san lucas'],
  'MX-CHH': ['chihuahua', 'ciudad juarez', 'juarez'],
  'MX-CHP': ['chiapas', 'tuxtla', 'tapachula', 'san cristobal'],
  'MX-COA': ['coahuila', 'saltillo', 'torreon', 'monclova'],
  'MX-COL': ['colima', 'manzanillo', 'tecoman'],
  'MX-DUR': ['durango', 'gomez palacio'],
  'MX-GRO': ['guerrero', 'acapulco', 'chilpancingo', 'zihuatanejo', 'taxco'],
  'MX-HID': ['hidalgo', 'pachuca', 'tula', 'tulancingo'],
  'MX-MIC': ['michoacan', 'morelia', 'uruapan', 'zamora'],
  'MX-MOR': ['morelos', 'cuernavaca', 'cuautla'],
  'MX-NAY': ['nayarit', 'tepic', 'bahia de banderas'],
  'MX-OAX': ['oaxaca', 'huatulco', 'puerto escondido'],
  'MX-QUE': ['queretaro', 'san juan del rio'],
  'MX-ROO': ['quintana roo', 'cancun', 'playa del carmen', 'tulum', 'chetumal', 'cozumel'],
  'MX-SLP': ['san luis potosi', 'slp', 'soledad de graciano'],
  'MX-SIN': ['sinaloa', 'culiacan', 'mazatlan', 'los mochis'],
  'MX-SON': ['sonora', 'hermosillo', 'ciudad obregon', 'nogales'],
  'MX-TAB': ['tabasco', 'villahermosa'],
  'MX-TAM': ['tamaulipas', 'tampico', 'reynosa', 'matamoros', 'nuevo laredo'],
  'MX-TLA': ['tlaxcala', 'apizaco'],
  'MX-YUC': ['yucatan', 'merida', 'valladolid'],
  'MX-ZAC': ['zacatecas', 'fresnillo'],
  'MX-AGU': ['aguascalientes'],
  'MX-CAM': ['campeche', 'ciudad del carmen'],
}

function itemMentionsState(item, stateObj) {
  const hay = normalizeText(`${item.title ?? ''} ${item.outlet ?? ''}`)
  const aliases = STATE_ALIASES[stateObj.code] ?? [normalizeText(stateObj.name)]
  return aliases.some((a) => hay.includes(a))
}

function matchMexicanState(term) {
  const n = normalizeText(term).trim()
  if (!n) return null
  for (const s of STATES) {
    if (normalizeText(s.name) === n || normalizeText(s.short) === n) return s.code
    const aliases = STATE_ALIASES[s.code] ?? []
    if (aliases.includes(n)) return s.code
  }
  return null
}

export default function SearchWorkspace({
  period,
  country,
  setCountry,
  canSave,
  canEditCategories,
  canSeeStates,
  onAnalyze,
}) {
  const filters = useFiltersStore()
  const [draft, setDraft] = useState(filters.topic)
  const [activeUiMode, setActiveUiMode] = useState(filters.searchMode === 'zone' ? 'zone' : 'advanced')
  const [reportOpen, setReportOpen] = useState(false)
  const [listening, setListening] = useState(false)
  const [voiceError, setVoiceError] = useState('')
  const [states, setStates] = useState(() => getStatesForCountry(filters.country))
  const [chartRange, setChartRange] = useState('7d')
  const [showAllRelated, setShowAllRelated] = useState(false)
  const [relatedFilter, setRelatedFilter] = useState('')
  const [relatedTier, setRelatedTier] = useState('all') // 'all' | 'high' | 'low'
  const [mapState, setMapState] = useState(filters.state || '')
  const [pickedMun, setPickedMun] = useState(null)
  const [selectedOutlet, setSelectedOutlet] = useState('')
  const [munVolState, setMunVolState] = useState({ key: '', loading: false, cities: [], error: null })
  const [munFreeCities, setMunFreeCities] = useState({ key: '', loading: false, cities: [] })
  const recognitionRef = useRef(null)

  const activeTopic = filters.topic?.trim() || ''
  const region = useMemo(() => regionFor(filters.country || country || 'MX'), [filters.country, country])
  const isMexico = region.id === 'MX'

  // Estados de los datos integrados en Consulta
  const [trendsState, setTrendsState] = useState({ loading: false, data: null, error: null })
  const [searchesState, setSearchesState] = useState({ loading: false, data: null, error: null })
  const [newsState, setNewsState] = useState({ loading: false, data: null, error: null })
  const [socialState, setSocialState] = useState({ loading: false, data: null, error: null })
  const [youtubeState, setYoutubeState] = useState({ loading: false, items: [], error: null })
  const [lastUpdated, setLastUpdated] = useState(null)

  useEffect(() => {
    setMapState(filters.state || '')
  }, [filters.state])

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

  // Carga unificada de Google Trends + Búsquedas relacionadas + Noticias + Eco en redes
  useEffect(() => {
    if (!activeTopic) {
      setSelectedOutlet('')
      setTrendsState({ loading: false, data: null, error: null })
      setSearchesState({ loading: false, data: null, error: null })
      setNewsState({ loading: false, data: null, error: null })
      setSocialState({ loading: false, data: null, error: null })
      return
    }

    const controller = new AbortController()
    const { signal } = controller
    const rangeOpt = RANGE_OPTIONS.find((r) => r.id === chartRange) ?? RANGE_OPTIONS[0]

    // 1. Google Trends (interés en el tiempo)
    setTrendsState({ loading: true, data: null, error: null })
    fetchComparison({ terms: [activeTopic], period: rangeOpt.apiPeriod, geo: region.id, bg: true }, signal)
      .then((data) => {
        if (signal.aborted) return
        const pts = (data?.timeline ?? []).filter((pt) => !pt.partial)
        const sliced = rangeOpt.id === '7d' ? pts.slice(-7) : pts
        const rows = sliced.map((pt) => {
          const date = pointDate(pt.at, data.step)
          return {
            date,
            label: fmtDate(date),
            value: pt.values?.[0] ?? 0,
          }
        })
        const values = rows.map((r) => r.value)
        const maxVal = values.length ? Math.max(...values) : 0
        const maxRow = rows.find((r) => r.value === maxVal) ?? null
        setTrendsState({
          loading: false,
          error: null,
          data: {
            rows,
            states: Array.isArray(data?.states) ? data.states : [],
            average: data?.averages?.[0] ?? null,
            max: maxVal,
            maxDate: maxRow?.label ?? '',
            hasData: values.some((v) => v > 0),
          },
        })
        setLastUpdated(new Date())
      })
      .catch((error) => {
        if (!signal.aborted) setTrendsState({ loading: false, data: null, error })
      })

    // 2. Notas en medios (Google Noticias RSS)
    setNewsState({ loading: true, data: null, error: null })
    searchNews(activeTopic, period, signal, region)
      .then((data) => {
        if (signal.aborted) return
        setNewsState({ loading: false, data, error: null })
        setLastUpdated(new Date())
      })
      .catch((error) => {
        if (!signal.aborted) setNewsState({ loading: false, data: null, error })
      })

    // 3. Eco en redes (vía medios)
    setSocialState({ loading: true, data: null, error: null })
    searchNewsQuery(
      `"${activeTopic}" (TikTok OR Instagram OR viral OR tendencia OR Facebook OR YouTube)`,
      period,
      signal,
      region,
    )
      .then((data) => {
        if (signal.aborted) return
        setSocialState({ loading: false, data, error: null })
      })
      .catch((error) => {
        if (!signal.aborted) setSocialState({ loading: false, data: null, error })
      })

    return () => controller.abort()
  }, [activeTopic, period, region, chartRange])

  // Búsquedas relacionadas (Google autocomplete) — separado de chartRange para no recalcular
  // las 36 sondas cada vez que el usuario cambia entre 7d/30d/3m/12m.
  useEffect(() => {
    if (!activeTopic) {
      setSearchesState({ loading: false, data: null, error: null })
      return
    }
    const controller = new AbortController()
    setSearchesState({ loading: true, data: null, error: null })
    expandQuery(activeTopic, region, { signal: controller.signal })
      .then((probes) => {
        if (controller.signal.aborted) return
        setSearchesState({ loading: false, data: summarize(activeTopic, probes), error: null })
      })
      .catch((error) => {
        if (!controller.signal.aborted) setSearchesState({ loading: false, data: null, error })
      })
    return () => controller.abort()
  }, [activeTopic, region])

  // Videos reales de YouTube Data API v3 (si VITE_YOUTUBE_API_KEY está definida en .env)
  useEffect(() => {
    if (!activeTopic || !youtubeEnabled) {
      setYoutubeState({ loading: false, items: [], error: null })
      return
    }
    const controller = new AbortController()
    setYoutubeState({ loading: true, items: [], error: null })
    searchYouTubeVideos(activeTopic, region, controller.signal, 12)
      .then((res) => {
        if (!controller.signal.aborted) {
          setYoutubeState({ loading: false, items: res?.items ?? [], error: null })
        }
      })
      .catch((err) => {
        if (!controller.signal.aborted) {
          setYoutubeState({ loading: false, items: [], error: err?.message ?? 'Error al consultar YouTube' })
        }
      })
    return () => controller.abort()
  }, [activeTopic, region])

  const cities = useMemo(() => getCitiesForState(filters.state), [filters.state])
  const newsItems = newsState.data?.items ?? []
  const socialItems = socialState.data?.items ?? []
  const relatedList = searchesState.data?.ranking ?? []

  // Medios únicos detectados en las noticias
  const distinctOutlets = useMemo(() => {
    const s = new Set()
    for (const it of newsItems) {
      if (it.outlet) s.add(it.outlet.trim())
    }
    return s.size
  }, [newsItems])

  // Niveles para el mapa de México:
  // - Sin filtro de medio: usa PRIMERO el interés real por estado de Google Trends (data.states).
  //   Si Google Trends no regresó estados, cae a menciones geográficas en titulares (con alias de ciudades).
  // - Con filtro de medio: colorea los estados mencionados en las noticias de ese medio.
  const mapSourceItems = useMemo(() => {
    if (!selectedOutlet) return newsItems
    return newsItems.filter((it) => (it.outlet?.trim() || 'Medio sin identificar') === selectedOutlet)
  }, [newsItems, selectedOutlet])

  const mapStateCounts = useMemo(() => {
    if (!isMexico) return {}
    const counts = {}
    for (const s of STATES) {
      const hits = mapSourceItems.filter((it) => itemMentionsState(it, s)).length
      if (hits > 0) counts[s.code] = hits
    }
    return counts
  }, [isMexico, mapSourceItems])

  const realTrendsStateMap = useMemo(() => {
    const out = {}
    for (const st of trendsState.data?.states ?? []) {
      const val = Number(st.values?.[0] ?? 0)
      if (val <= 0) continue
      let code = st.code === 'MX-CMX' ? 'MX-DIF' : st.code
      if (!code || !STATES.some((s) => s.code === code)) {
        const byName = STATES.find((s) => normalizeText(s.name) === normalizeText(st.name ?? ''))
        code = byName?.code
      }
      if (code) out[code] = Math.max(out[code] ?? 0, val)
    }
    return out
  }, [trendsState.data?.states])

  const usingRealTrendsStates = !selectedOutlet && Object.keys(realTrendsStateMap).length > 0

  const mapLevels = useMemo(() => {
    if (!isMexico) return {}
    const levels = {}
    if (usingRealTrendsStates) {
      const maxVal = Math.max(...Object.values(realTrendsStateMap), 1)
      for (const [code, val] of Object.entries(realTrendsStateMap)) {
        levels[code] = val / maxVal >= 0.55 ? 2 : 1
      }
      return levels
    }
    for (const [code, hits] of Object.entries(mapStateCounts)) {
      levels[code] = hits >= 2 ? 2 : 1
    }
    return levels
  }, [isMexico, usingRealTrendsStates, realTrendsStateMap, mapStateCounts])

  // Relleno directo (inline style) en escala de calor azul para asegurar contraste real en el mapa.
  const mapFills = useMemo(() => {
    if (!isMexico) return undefined
    const source = usingRealTrendsStates ? realTrendsStateMap : mapStateCounts
    const entries = Object.entries(source)
    if (!entries.length) return undefined
    const maxVal = Math.max(...entries.map(([, v]) => v), 1)
    const fills = {}
    for (const [code, val] of entries) {
      const ratio = val / maxVal
      if (ratio >= 0.8) fills[code] = '#1d4ed8'
      else if (ratio >= 0.55) fills[code] = '#2563eb'
      else if (ratio >= 0.3) fills[code] = '#60a5fa'
      else fills[code] = '#93c5fd'
    }
    return fills
  }, [isMexico, usingRealTrendsStates, realTrendsStateMap, mapStateCounts])

  const topMapStates = useMemo(() => {
    if (usingRealTrendsStates) {
      return Object.entries(realTrendsStateMap)
        .sort((a, b) => b[1] - a[1])
        .slice(0, 5)
        .map(([code, score]) => ({ code, name: stateNameFromCode(code), count: score, isIndex: true }))
    }
    return Object.entries(mapStateCounts)
      .sort((a, b) => b[1] - a[1])
      .slice(0, 5)
      .map(([code, count]) => ({ code, name: stateNameFromCode(code), count, isIndex: false }))
  }, [usingRealTrendsStates, realTrendsStateMap, mapStateCounts])

  const trendStatus = useMemo(() => {
    const rows = trendsState.data?.rows ?? []
    if (!rows.length || !trendsState.data?.hasData) return null
    const max = trendsState.data.max ?? 0
    const latest = rows[rows.length - 1]?.value ?? 0
    if (max <= 0) return null
    const ratio = latest / max
    if (ratio >= 0.8) return { label: 'En tendencia alta', tone: 'up', detail: `Actual ${latest} / pico ${max}` }
    if (ratio >= 0.45) return { label: 'Tendencia activa', tone: 'mid', detail: `Actual ${latest} / pico ${max}` }
    return { label: 'Tendencia a la baja', tone: 'down', detail: `Cayó de ${max} a ${latest}` }
  }, [trendsState.data])

  const statesWithHits = useMemo(() => Object.keys(mapLevels).length, [mapLevels])
  const topStateCount = useMemo(() => Object.values(mapLevels).filter((v) => v === 2).length, [mapLevels])

  const handleCountry = (code) => {
    setCountry(code)
    filtersStore.setState({ country: code, state: '', city: '' })
    setMapState('')
  }

  const handleModeClick = (m) => {
    setActiveUiMode(m.id)
    filtersStore.setState({ searchMode: m.storeMode })
  }

  const submitSearch = (e) => {
    e?.preventDefault()
    const clean = draft.trim()
    const matchedState = isMexico ? matchMexicanState(clean) : null
    setActiveUiMode((prev) => (prev === 'zone' ? 'advanced' : prev))
    if (matchedState) {
      setMapState(matchedState)
      setPickedMun(null)
      filtersStore.setState({ topic: clean, searchMode: 'topic', state: matchedState, city: '' })
    } else {
      filtersStore.setState({ topic: clean, searchMode: 'topic' })
    }
  }

  const runQuickTopic = (term) => {
    setDraft(term)
    const matchedState = isMexico ? matchMexicanState(term) : null
    setActiveUiMode('advanced')
    if (matchedState) {
      setMapState(matchedState)
      setPickedMun(null)
      filtersStore.setState({ topic: term, searchMode: 'topic', state: matchedState, city: '' })
    } else {
      filtersStore.setState({ topic: term, searchMode: 'topic' })
    }
  }

  const handleSelectMapState = (code) => {
    const next = mapState === code ? '' : code
    setMapState(next)
    setPickedMun(null)
    filtersStore.setState({ state: next, city: '' })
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

  const selectedStateName = stateNameFromCode(mapState)
  const activeMunStateCode = mapState || topMapStates[0]?.code || 'MX-GUA'
  const activeMunKey = `${activeMunStateCode}|${activeTopic}`
  const isDfsMunVol = munVolState.key === activeMunKey && munVolState.cities.length > 0
  const activeMunCities = isDfsMunVol
    ? munVolState.cities
    : munFreeCities.key === activeMunKey
      ? munFreeCities.cities
      : []

  // Carga automática y GRATUITA de ciudades desde Google Trends (sin gastar créditos DataForSEO)
  // para que el mapa municipal muestre calor real en cuanto se selecciona un estado.
  useEffect(() => {
    if (!isMexico || !activeTopic || !activeMunStateCode) return
    const controller = new AbortController()
    const key = `${activeMunStateCode}|${activeTopic}`
    setMunFreeCities({ key, loading: true, cities: [] })
    fetchComparison({ terms: [activeTopic], period: '90d', geo: activeMunStateCode, bg: true, dfs: false }, controller.signal)
      .then((res) => {
        if (controller.signal.aborted) return
        const freeCities = Array.isArray(res?.cities) ? res.cities : []
        setMunFreeCities({ key, loading: false, cities: freeCities })
        // Solo cuando el usuario eligió explícitamente un estado/municipio y Google Trends
        // devolvió muy pocas ciudades (<= 2), refuerza automáticamente con DataForSEO (caché 24 h).
        if (mapState && freeCities.length <= 2) {
          setMunVolState({ key, loading: true, cities: [], error: null })
          fetchStateMunicipalitiesVolume({ keyword: activeTopic, stateCode: activeMunStateCode, limit: 100 }, controller.signal)
            .then((dfsRes) => {
              if (!controller.signal.aborted) {
                setMunVolState({ key, loading: false, cities: dfsRes?.cities ?? [], error: null })
              }
            })
            .catch((err) => {
              if (!controller.signal.aborted) {
                setMunVolState({ key, loading: false, cities: [], error: err?.message ?? 'Error al medir municipios' })
              }
            })
        }
      })
      .catch(() => {
        if (!controller.signal.aborted) setMunFreeCities({ key, loading: false, cities: [] })
      })
    return () => controller.abort()
  }, [isMexico, activeTopic, activeMunStateCode, mapState])

  const measureAllMunicipalities = () => {
    if (!activeTopic || !activeMunStateCode) return
    setMunVolState({ key: activeMunKey, loading: true, cities: [], error: null })
    fetchStateMunicipalitiesVolume({ keyword: activeTopic, stateCode: activeMunStateCode, limit: 100 })
      .then((res) => {
        setMunVolState({ key: activeMunKey, loading: false, cities: res?.cities ?? [], error: null })
      })
      .catch((err) => {
        setMunVolState({ key: activeMunKey, loading: false, cities: [], error: err?.message ?? 'Error al medir municipios' })
      })
  }

  return (
    <div className="td-page">
      {/* Hero Banner */}
      <section className="td-hero" aria-label="Encabezado de Consulta">
        <div className="td-hero-copy">
          <h1>Consulta y analiza tendencias en tiempo real</h1>
          <p>
            Descubre qué está buscando la gente, en qué lugares, qué medios publican la información y cómo evoluciona.
          </p>
        </div>
        <HeroArtwork />
      </section>

      {/* Buscador principal */}
      <section className="td-card td-search-card" aria-label="Buscar tendencias">
        <div className="td-search-head">
          <div className="td-search-title">
            <span className="td-search-title-icon" aria-hidden="true">
              <Icon name="search" size={17} />
            </span>
            <h2>Buscar Tendencias</h2>
          </div>

          <div className="td-mode-pills" role="tablist" aria-label="Modo de búsqueda">
            {UI_MODES.map((m) => (
              <button
                key={m.id}
                type="button"
                role="tab"
                aria-selected={activeUiMode === m.id}
                className={`td-mode-pill${activeUiMode === m.id ? ' is-active' : ''}`}
                onClick={() => handleModeClick(m)}
              >
                <Icon name={m.icon} size={14} />
                <span>{m.label}</span>
              </button>
            ))}
          </div>
        </div>

        <form onSubmit={submitSearch}>
          <div className="td-search-bar">
            <input
              type="search"
              value={draft}
              onChange={(e) => setDraft(e.target.value)}
              placeholder="Escribe una palabra, noticia o tema (ej. brujo, GTA 6, Mundial 2026)…"
              aria-label="Buscar tema o noticia"
            />
            <button
              type="button"
              className={`td-voice-btn${listening ? ' is-listening' : ''}`}
              onClick={toggleVoice}
              title={listening ? 'Detener dictado' : 'Buscar por voz'}
              aria-label="Buscar por voz"
            >
              <Icon name="message" size={17} />
            </button>
            <button type="submit" className="td-search-btn">
              <Icon name="search" size={16} />
              <span>Buscar</span>
            </button>
          </div>
        </form>

        {voiceError && (
          <p style={{ color: '#dc2626', fontSize: 12.5, margin: '8px 0 0' }}>{voiceError}</p>
        )}

        {/* Fila 1: Geografía (Hoja2: País, Estado, Municipio, Colonia) */}
        <div className="td-filters">
          <div className="td-field">
            <label htmlFor="td-country">País</label>
            <select id="td-country" value={filters.country} onChange={(e) => handleCountry(e.target.value)}>
              {ALL_COUNTRY_OPTIONS.map((c) => (
                <option key={c.code || 'world'} value={c.code}>
                  {c.name}
                </option>
              ))}
            </select>
          </div>
          <div className="td-field">
            <label htmlFor="td-state">Estado</label>
            <select
              id="td-state"
              value={filters.state}
              disabled={!states.length}
              onChange={(e) => {
                filtersStore.setState({ state: e.target.value, city: '' })
                setMapState(e.target.value)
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
          <div className="td-field">
            <label htmlFor="td-city">Ciudad / Municipio</label>
            <select
              id="td-city"
              value={filters.city}
              disabled={!cities.length}
              onChange={(e) => filtersStore.setState({ city: e.target.value })}
            >
              <option value="">{cities.length ? 'Todos los municipios' : 'Selecciona un estado'}</option>
              {cities.map((c) => (
                <option key={c.id ?? c.name} value={c.name}>
                  {c.name}
                </option>
              ))}
            </select>
          </div>
          <div className="td-field">
            <label htmlFor="td-colonia">Colonia</label>
            <select id="td-colonia" value={filters.neighborhood} disabled>
              <option value="">Próximamente</option>
            </select>
          </div>
        </div>

        {/* Fila 2: Fechas y Fuente / Red social */}
        <div className="td-filters td-filters--row2">
          <div className="td-field">
            <label htmlFor="td-from">Fecha desde</label>
            <input
              id="td-from"
              type="date"
              value={filters.dateFrom}
              onChange={(e) => filtersStore.setState({ dateFrom: e.target.value })}
            />
          </div>
          <div className="td-field">
            <label htmlFor="td-to">Fecha hasta</label>
            <input
              id="td-to"
              type="date"
              value={filters.dateTo}
              onChange={(e) => filtersStore.setState({ dateTo: e.target.value })}
            />
          </div>
          <div className="td-field">
            <label htmlFor="td-platform">Fuente / Red social</label>
            <select
              id="td-platform"
              value={filters.platform}
              onChange={(e) => filtersStore.setState({ platform: e.target.value })}
            >
              {PRIORITY_PLATFORMS.map((pl) => (
                <option key={pl.id} value={pl.id} disabled={!pl.connected}>
                  {pl.connected ? pl.label : `${pl.label} (Próx.)`}
                </option>
              ))}
            </select>
          </div>
        </div>

        <div className="td-examples">
          <span>Búsquedas rápidas:</span>
          {EXAMPLES.map((term) => (
            <button
              key={term}
              type="button"
              className={`td-chip${activeTopic === term ? ' is-active' : ''}`}
              onClick={() => runQuickTopic(term)}
            >
              {term}
            </button>
          ))}
        </div>
      </section>

      {/* Si está en modo Por ubicación, mostrar el explorador estatal completo */}
      {activeUiMode === 'zone' && canSeeStates ? (
        <div className="td-section">
          <StatesView
            country={country}
            setCountry={handleCountry}
            canSave={canSave}
            canEditCategories={canEditCategories}
            onAnalyze={onAnalyze}
          />
        </div>
      ) : !activeTopic ? (
        /* Estado inicial limpio antes de buscar */
        <section className="td-card td-section" style={{ textAlign: 'center', padding: '44px 20px' }}>
          <div className="td-search-title-icon" style={{ margin: '0 auto 12px', width: 44, height: 44 }}>
            <Icon name="trending" size={22} />
          </div>
          <h3 style={{ margin: '0 0 6px', fontFamily: 'var(--font-display)' }}>
            Escribe una palabra clave o selecciona una búsqueda rápida
          </h3>
          <p style={{ maxWidth: 520, margin: '0 auto 18px', fontSize: 13.5, color: 'var(--td-muted)' }}>
            En una sola vista verás el movimiento en Google Trends, búsquedas relacionadas, mapa por estado,
            estadísticas de medios y quién publica cada noticia, junto con el perfil estimado de hombres y mujeres.
          </p>
          <button type="button" className="td-btn-primary" onClick={() => runQuickTopic('brujo')}>
            <Icon name="search" size={16} />
            <span>Explorar ejemplo: “brujo”</span>
          </button>
        </section>
      ) : (
        /* =================================================================
           RESULTADOS INTEGRADOS DE CONSULTA (sin separar Trends ni INEGI)
           ================================================================= */
        <>
          <section className="td-card td-section" aria-label="Resumen de resultados">
            <div className="td-results-head">
              <h2 className="td-results-title">
                Resultados para: <em>“{activeTopic}”</em>
              </h2>
              <div className="td-results-meta">
                <span>{formatGeoPath(filters)}</span>
                {lastUpdated && (
                  <span>
                    Última actualización:{' '}
                    {lastUpdated.toLocaleString('es-MX', {
                      day: '2-digit',
                      month: 'short',
                      year: 'numeric',
                      hour: '2-digit',
                      minute: '2-digit',
                    })}
                  </span>
                )}
                <button type="button" className="td-btn-ghost" onClick={() => setReportOpen(true)}>
                  <Icon name="download" size={14} />
                  <span>Exportar</span>
                </button>
              </div>
            </div>

            {/* 4 Tarjetas KPI */}
            <div className="td-kpi-grid">
              <div className="td-kpi td-kpi--blue">
                <div className="td-kpi-top">
                  <span className="td-kpi-icon">
                    <Icon name="trending" size={17} />
                  </span>
                  <span className="td-kpi-label">Interés Google Trends</span>
                </div>
                <div className="td-kpi-value">
                  {trendsState.loading ? '…' : trendsState.data?.average != null ? `${fmtInt(trendsState.data.average)}` : '—'}
                  {trendsState.data?.average != null && <small>/100</small>}
                </div>
                <div className="td-kpi-sub">
                  {trendsState.data?.maxDate ? (
                    <>
                      Pico <strong>{fmtInt(trendsState.data.max)}</strong> · {trendsState.data.maxDate}
                    </>
                  ) : (
                    `Rango activo (${chartRange})`
                  )}
                </div>
              </div>

              <div className="td-kpi td-kpi--slate">
                <div className="td-kpi-top">
                  <span className="td-kpi-icon">
                    <Icon name="search" size={17} />
                  </span>
                  <span className="td-kpi-label">Búsquedas relacionadas</span>
                </div>
                <div className="td-kpi-value">
                  {searchesState.loading ? '…' : fmtInt(relatedList.length)}
                </div>
                <div className="td-kpi-sub">en Google {region.label} (actual)</div>
              </div>

              <div className="td-kpi td-kpi--green">
                <div className="td-kpi-top">
                  <span className="td-kpi-icon">
                    <Icon name="file" size={17} />
                  </span>
                  <span className="td-kpi-label">Notas en medios</span>
                </div>
                <div className="td-kpi-value">
                  {newsState.loading
                    ? '…'
                    : `${fmtInt(newsItems.length)}${newsState.data?.capped ? '+' : ''}`}
                </div>
                <div className="td-kpi-sub">
                  de {fmtInt(distinctOutlets)} medios distintos · RSS prensa
                </div>
              </div>

              <div className="td-kpi td-kpi--amber">
                <div className="td-kpi-top">
                  <span className="td-kpi-icon">
                    <Icon name="message" size={17} />
                  </span>
                  <span className="td-kpi-label">Eco en redes</span>
                </div>
                <div className="td-kpi-value">
                  {socialState.loading ? '…' : fmtInt(socialItems.length)}
                </div>
                <div className="td-kpi-sub">menciones virales (se suman en “Todos”)</div>
              </div>
            </div>
          </section>

          {/* Gráfica integrada: Interés en el tiempo (Google Trends) */}
          <section className="td-card td-section" aria-label="Interés en el tiempo">
            <div className="td-card-head">
              <div>
                <h3>Interés en el tiempo</h3>
                <p>
                  Movimiento de posicionamiento y tendencia en Google Trends · {region.label} (índice 0–100)
                </p>
              </div>
              <div className="td-range-pills" role="tablist" aria-label="Rango temporal">
                {RANGE_OPTIONS.map((r) => (
                  <button
                    key={r.id}
                    type="button"
                    role="tab"
                    aria-selected={chartRange === r.id}
                    className={`td-range-pill${chartRange === r.id ? ' is-active' : ''}`}
                    onClick={() => setChartRange(r.id)}
                  >
                    {r.label}
                  </button>
                ))}
              </div>
            </div>

            {trendsState.loading ? (
              <div className="td-empty">Consultando movimiento de tendencia en Google Trends…</div>
            ) : !trendsState.data?.hasData ? (
              <div className="td-empty">
                Google Trends no reportó volumen suficiente para “{activeTopic}” en {region.label} durante este rango.
              </div>
            ) : (
              <div style={{ width: '100%', height: 260 }}>
                <ResponsiveContainer>
                  <AreaChart data={trendsState.data.rows} margin={{ top: 10, right: 16, left: -12, bottom: 0 }}>
                    <defs>
                      <linearGradient id="tdTrendGrad" x1="0" y1="0" x2="0" y2="1">
                        <stop offset="5%" stopColor="#3b82f6" stopOpacity={0.32} />
                        <stop offset="95%" stopColor="#3b82f6" stopOpacity={0.02} />
                      </linearGradient>
                    </defs>
                    <CartesianGrid strokeDasharray="3 3" stroke="var(--td-border)" vertical={false} />
                    <XAxis dataKey="label" tick={{ fill: 'var(--td-muted)', fontSize: 12 }} axisLine={false} tickLine={false} />
                    <YAxis domain={[0, 100]} tick={{ fill: 'var(--td-muted)', fontSize: 12 }} axisLine={false} tickLine={false} />
                    <Tooltip
                      contentStyle={{
                        background: '#0f172a',
                        border: '1px solid #334155',
                        borderRadius: 6,
                        color: '#ffffff',
                        fontSize: 12.5,
                      }}
                      formatter={(val) => [`Índice: ${val}`, activeTopic]}
                    />
                    <Area
                      type="monotone"
                      dataKey="value"
                      stroke="#2563eb"
                      strokeWidth={2.6}
                      fill="url(#tdTrendGrad)"
                      dot={{ r: 3.5, fill: '#ffffff', stroke: '#2563eb', strokeWidth: 2 }}
                      activeDot={{ r: 5.5, fill: '#2563eb', stroke: '#ffffff', strokeWidth: 2 }}
                    />
                  </AreaChart>
                </ResponsiveContainer>
              </div>
            )}
          </section>

          {/* Grid 2 columnas: Mapa de México + Búsquedas/Temas relacionados */}
          <div className="td-two-col td-section">
            <section className="td-card td-map-wrap" aria-label="Mapa de interés geográfico">
              <div className="td-card-head">
                <div>
                  <h3>
                    {selectedOutlet
                      ? `Estados cubiertos por ${selectedOutlet}`
                      : `¿Dónde se busca “${activeTopic}”?`}
                  </h3>
                  <p>
                    {isMexico
                      ? selectedOutlet
                        ? statesWithHits > 0
                          ? `${statesWithHits} estado(s) mencionados en las noticias de ${selectedOutlet}.`
                          : `Los titulares de ${selectedOutlet} no especifican estado o ciudad.`
                        : usingRealTrendsStates
                          ? `Interés real de Google Trends en ${statesWithHits} de 32 estados · ${topStateCount} con mayor concentración. Haz clic en un estado para filtrar noticias.`
                          : statesWithHits > 0
                            ? `Menciones geográficas en titulares: ${statesWithHits} de 32 estados. Haz clic en un estado para filtrar.`
                            : 'Google Trends no reportó desglose estatal suficiente para este periodo ni los titulares mencionan estados específicos.'
                      : `Mapa disponible para México. País activo: ${region.label}.`}
                  </p>
                </div>
                <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', alignItems: 'center' }}>
                  {trendStatus && (
                    <span
                      className="td-chip"
                      style={{
                        borderColor:
                          trendStatus.tone === 'down'
                            ? '#dc2626'
                            : trendStatus.tone === 'up'
                              ? '#059669'
                              : '#2563eb',
                        color:
                          trendStatus.tone === 'down'
                            ? '#dc2626'
                            : trendStatus.tone === 'up'
                              ? '#059669'
                              : '#2563eb',
                        fontWeight: 600,
                      }}
                      title={trendStatus.detail}
                    >
                      {trendStatus.label} · {trendStatus.detail}
                    </span>
                  )}
                  {selectedOutlet && (
                    <button type="button" className="td-btn-ghost" onClick={() => setSelectedOutlet('')}>
                      Quitar filtro de medio
                    </button>
                  )}
                </div>
              </div>

              {isMexico && topMapStates.length > 0 && (
                <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', marginBottom: 10 }}>
                  <span style={{ fontSize: 12, color: 'var(--td-muted)', alignSelf: 'center' }}>
                    {usingRealTrendsStates ? 'Zonas con más interés (Google Trends):' : 'Zonas con más menciones en titulares:'}
                  </span>
                  {topMapStates.map((st) => (
                    <button
                      key={st.code}
                      type="button"
                      className={`td-chip${mapState === st.code ? ' is-active' : ''}`}
                      onClick={() => handleSelectMapState(st.code)}
                    >
                      {st.name} ({st.isIndex ? `${st.count}/100` : `${st.count}`})
                    </button>
                  ))}
                </div>
              )}

              {isMexico ? (
                <>
                  <MexicoMap
                    levels={mapLevels}
                    fills={mapFills}
                    selected={mapState}
                    onSelect={handleSelectMapState}
                    describe={(code) => {
                      const name = stateNameFromCode(code)
                      const score = realTrendsStateMap[code]
                      const mentions = mapStateCounts[code]
                      if (usingRealTrendsStates && score) {
                        return `${name}: índice Google Trends ${score}/100${mentions ? ` · ${mentions} nota(s)` : ''}`
                      }
                      if (mentions) return `${name}: ${mentions} mención(es) en titulares`
                      if (selectedOutlet) return `${name}: sin mención en titulares de ${selectedOutlet}`
                      return `${name}: sin volumen reportado en este periodo`
                    }}
                  />
                  <div className="td-map-legend">
                    <span>
                      <i className="td-legend-swatch" style={{ background: '#1d4ed8' }} />
                      Pico (80–100%)
                    </span>
                    <span>
                      <i className="td-legend-swatch" style={{ background: '#2563eb' }} />
                      Alta (55–79%)
                    </span>
                    <span>
                      <i className="td-legend-swatch" style={{ background: '#60a5fa' }} />
                      Media (30–54%)
                    </span>
                    <span>
                      <i className="td-legend-swatch" style={{ background: '#93c5fd' }} />
                      Baja (&lt;30%)
                    </span>
                    <span>
                      <i className="td-legend-swatch" style={{ background: '#e2e8f0' }} />
                      Sin registros
                    </span>
                  </div>

                  {selectedStateName && (
                    <div className="td-selected-state-banner">
                      <span>
                        Filtrando por estado: <strong>{selectedStateName}</strong>
                      </span>
                      <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                        <button
                          type="button"
                          className="td-btn-primary"
                          style={{ height: 30, padding: '0 12px', fontSize: 12 }}
                          onClick={() => {
                            document.getElementById('td-municipal-section')?.scrollIntoView({ behavior: 'smooth', block: 'start' })
                          }}
                        >
                          Ver municipios ↓
                        </button>
                        <button type="button" className="td-btn-ghost" onClick={() => handleSelectMapState(mapState)}>
                          Ver todo el país
                        </button>
                      </div>
                    </div>
                  )}
                </>
              ) : (
                <div className="td-empty">
                  Cambia el filtro de País a México para explorar el mapa interactivo por estado.
                </div>
              )}
            </section>

            <section className="td-card" aria-label="Temas y búsquedas relacionadas">
              <div className="td-card-head">
                <div>
                  <h3>Temas y búsquedas relacionadas</h3>
                  <p>Lista en Google {region.label}</p>
                </div>
                {relatedList.length > 5 && (
                  <button
                    type="button"
                    className="td-btn-ghost"
                    onClick={() => setShowAllRelated((v) => !v)}
                  >
                    {showAllRelated ? 'Ver menos' : `Ver todos (${relatedList.length}) →`}
                  </button>
                )}
              </div>

              {searchesState.loading ? (
                <div className="td-empty">Consultando búsquedas relacionadas…</div>
              ) : !relatedList.length ? (
                <div className="td-empty">No se encontraron búsquedas relacionadas para “{activeTopic}”.</div>
              ) : (
                <>
                  <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', marginBottom: 8 }}>
                    {[
                      { id: 'all', label: `Todas (${relatedList.length})` },
                      { id: 'high', label: 'Mayor relevancia' },
                      { id: 'low', label: 'Menor relevancia' },
                    ].map((opt) => (
                      <button
                        key={opt.id}
                        type="button"
                        className={`td-chip${relatedTier === opt.id ? ' is-active' : ''}`}
                        onClick={() => setRelatedTier(opt.id)}
                      >
                        {opt.label}
                      </button>
                    ))}
                  </div>
                  {showAllRelated && (
                    <div style={{ marginBottom: 8 }}>
                      <input
                        type="search"
                        className="td-articles-search"
                        style={{ width: '100%' }}
                        value={relatedFilter}
                        onChange={(e) => setRelatedFilter(e.target.value)}
                        placeholder={`Filtrar entre ${relatedList.length} palabras clave…`}
                        aria-label="Filtrar palabras clave relacionadas"
                      />
                    </div>
                  )}
                  <ul className="td-rank-list">
                    {(() => {
                      const maxScore = Math.max(...relatedList.map((r) => r.score ?? 0), 1)
                      return relatedList
                        .filter((item) => {
                          const q = relatedFilter.trim().toLowerCase()
                          if (q && !item.text.toLowerCase().includes(q)) return false
                          const ratio = (item.score ?? 0) / maxScore
                          if (relatedTier === 'high') return ratio >= 0.45
                          if (relatedTier === 'low') return ratio < 0.45
                          return true
                        })
                        .slice(0, showAllRelated ? relatedList.length : 6)
                        .map((item, idx) => {
                          const ratio = (item.score ?? 0) / maxScore
                          const isHigh = ratio >= 0.45
                          return (
                            <li key={item.text}>
                              <button
                                type="button"
                                className="td-rank-item"
                                onClick={() => runQuickTopic(item.text)}
                                title={`Buscar "${item.text}"`}
                              >
                                <span className="td-rank-left">
                                  <span className="td-rank-num">{idx + 1}</span>
                                  <span className="td-rank-text">{item.text}</span>
                                </span>
                                <span
                                  className="td-rank-badge"
                                  style={{ color: isHigh ? 'var(--td-up)' : 'var(--td-muted)' }}
                                  title="Puntaje de relevancia en autocompletado de Google (no es % de crecimiento)"
                                >
                                  {fmtInt(item.score)} pts
                                </span>
                              </button>
                            </li>
                          )
                        })
                    })()}
                  </ul>
                </>
              )}
            </section>
          </div>

          {/* Panel central: Medios, volumen hoy/periodo y TODAS las noticias filtrables */}
          <MediaCoveragePanel
            topic={activeTopic}
            newsItems={newsItems}
            socialItems={socialItems}
            selectedStateName={selectedStateName}
            selectedOutlet={selectedOutlet}
            onSelectOutlet={setSelectedOutlet}
            onClearState={() => {
              setMapState('')
              filtersStore.setState({ state: '', city: '' })
            }}
            loading={newsState.loading}
            error={newsState.error}
          />

          {/* Secciones por plataforma: YouTube, Facebook, X/Twitter, TikTok, Instagram, Navegadores */}
          <SocialPlatformsPanel
            topic={activeTopic}
            newsItems={newsItems}
            socialItems={socialItems}
            youtubeItems={youtubeState.items}
            youtubeEnabled={youtubeEnabled}
            youtubeError={youtubeState.error}
            loading={newsState.loading || socialState.loading || youtubeState.loading}
          />

          {/* APIs abiertas gratuitas sin llave: Bluesky, Mastodon y Hacker News */}
          <OpenSocialPanel topic={activeTopic} days={RANGE_OPTIONS.find((r) => r.id === chartRange)?.days ?? 7} />

          {/* Exploración a nivel Municipio (submapa municipal + DataForSEO igual que en Pulso/Estados) */}
          {isMexico && (
            <section id="td-municipal-section" className="td-card td-section" aria-label="Mapa y tendencias a nivel municipio">
              <div className="td-card-head">
                <div>
                  <h3>
                    Municipios y zonas de {stateNameFromCode(mapState || topMapStates[0]?.code || 'MX-GUA')}
                  </h3>
                  <p>
                    {mapState
                      ? 'Haz clic en un municipio del mapa o usa el explorador inferior para consultar búsquedas y volumen local.'
                      : 'Mostrando el estado líder del tema. Escribe un estado (ej. Guanajuato) o haz clic en el mapa de México para cambiar.'}
                  </p>
                </div>
                {pickedMun && (
                  <span className="td-chip is-active">
                    Municipio activo: {pickedMun.name}
                  </span>
                )}
              </div>

              <div style={{ marginBottom: 14 }}>
                <MunicipalMap
                  stateCode={activeMunStateCode}
                  topic={activeTopic}
                  cities={activeMunCities}
                  isDfsVolume={isDfsMunVol}
                  loading={
                    (munVolState.loading && munVolState.key === activeMunKey) ||
                    (munFreeCities.loading && munFreeCities.key === activeMunKey && !isDfsMunVol)
                  }
                  measuringAll={munVolState.loading && munVolState.key === activeMunKey}
                  measureError={munVolState.key === activeMunKey ? munVolState.error : null}
                  onMeasureAll={measureAllMunicipalities}
                  selectedId={pickedMun?.id}
                  onSelect={(m) => {
                    setPickedMun(m)
                    if (m?.name) filtersStore.setState({ city: m.name })
                  }}
                />
              </div>

              {pickedMun && (
                <MunicipalityZoneMap
                  stateCode={activeMunStateCode}
                  municipality={pickedMun}
                  topic={activeTopic}
                />
              )}

              <MunicipalityExplorer
                stateCode={activeMunStateCode}
                allowStateSwitch
                allowCountryLevel
                trendItems={[activeTopic, ...relatedList.slice(0, 25).map((r) => r.text)].filter(Boolean)}
                defaultSeed={activeTopic}
                focusedTopic
                pickedMunicipality={pickedMun}
                onAnalyze={runQuickTopic}
              />
            </section>
          )}

          {/* Inteligencia adicional integrada: DataForSEO + GDELT Project */}
          <section className="td-section" aria-label="Inteligencia profunda DataForSEO y GDELT">
            <TopicDfsCard topic={activeTopic} country={region.id} autoLoad />
          </section>

          {/* Banner inferior: Reportes y análisis */}
          <section className="td-report-banner td-section" aria-label="Reportes y análisis">
            <div className="td-report-left">
              <span className="td-report-icon" aria-hidden="true">
                <Icon name="file" size={21} />
              </span>
              <div>
                <h3>Reportes y análisis</h3>
                <p>
                  Genera un reporte completo con resultados, gráficas de Google Trends, medios que publicaron y cobertura geográfica.
                </p>
              </div>
            </div>
            <button type="button" className="td-btn-primary" onClick={() => setReportOpen(true)}>
              <Icon name="download" size={16} />
              <span>Generar reporte</span>
            </button>
          </section>
        </>
      )}

      {reportOpen && (
        <ReportModal
          contextLabel={activeTopic ? `Consulta: ${activeTopic}` : 'Consulta'}
          onClose={() => setReportOpen(false)}
        />
      )}
    </div>
  )
}
