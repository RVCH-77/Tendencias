import { useEffect, useMemo, useRef, useState } from 'react'
import CategoryFilterPanel, { summarizeByCategory } from '../components/CategoryFilterPanel.jsx'
import MunicipalMap from '../components/MunicipalMap.jsx'
import CountrySelect from '../components/CountrySelect.jsx'
import CountryTrendsPanel from '../components/CountryTrendsPanel.jsx'
import ColumnChart from '../components/ColumnChart.jsx'
import ExportButtons from '../components/ExportButtons.jsx'
import ReportModal from '../features/reports/ReportModal.jsx'
import Icon from '../components/Icon.jsx'
import MexicoMap from '../components/MexicoMap.jsx'
import MunicipalityExplorer from '../components/MunicipalityExplorer.jsx'
import MunicipalityZonesCard from '../components/MunicipalityZonesCard.jsx'
import WorldMap, { COUNTRY_BY_CODE } from '../components/WorldMap.jsx'
import PageHeader from '../components/PageHeader.jsx'
import SaveQueryButton from '../components/SaveQueryButton.jsx'
import { Card, Segmented, SelectField, Tip } from '../components/ui.jsx'
import useAsync from '../hooks/useAsync.js'
import { fetchComparison } from '../api/compare.js'
import { fetchStateMunicipalitiesVolume, fetchStateTrendsDfs } from '../api/dataforseo.js'
import { searchesLabel, titleCase } from '../utils/format.js'
import { WORLD } from '../utils/geo/regions.js'
import { fetchTrendingResilient } from '../lib/sources/googleTrends.js'
import { compareStates, compareTwo, searchTopics, topicKey, uniqueTopics } from '../lib/stateTrends.js'
import { STATE_BY_CODE, STATES } from '../utils/geo/states.js'
import { timeAgo } from '../utils/time.js'
import { STATE_PERIODS, fetchStatesHistory, fetchTopicHistory } from '../api/trendHistory.js'
import { filtersStore } from '../stores/filtersStore.js'
import { fileSlug } from '../features/reports/xlsx.js'
import { CATEGORIES, categoryLabel } from '../lib/categories.js'
import { topicCategory, useCategoryOverrides } from '../api/categoryApi.js'

// Tendencias por estado, de lo general a lo particular:
//   1. Indicadores clave: la respuesta en 5 segundos (tema #1 del país, temas locales…).
//   2. Lo que se busca en más estados + mapa real de México: tocas un tema y el mapa se pinta
//      donde es tendencia (un solo color con dos intensidades; gris = no es tendencia).
//   3. Explorar un estado: lo #1, lo exclusivo, la lista completa y la comparación con otro.
// Datos: Google "Tendencias ahora" de cada estado (últimas horas), vía lib/stateTrends.js.

const TOTAL = STATES.length
const NATIONAL = 16 // tendencia en la mitad de los estados o más = "igual que el resto del país"
const LIST = 30 // temas en el ranking nacional (Top 30)
const STATE_OPTIONS = STATES.map((s) => ({ value: s.code, label: s.name }))
const HELP =
  'En modo Ahora se consulta DataForSEO (volumen real y Google Trends Explore vía API, con caché de 6 a 24 horas en el servidor para cuidar tu saldo) ' +
  'y así evitar bloqueos de Google Trends. Con Hoy, Semana o Mes se usa el historial que el servidor guarda cada hora.'

function load(key, fallback) {
  try {
    const v = localStorage.getItem(key)
    return STATE_BY_CODE[v] ? v : fallback
  } catch {
    return fallback
  }
}
// Periodo con que arranca: el de la consulta guardada, o el último que se eligió (Ahora si no).
function startPeriod(value) {
  const valid = (p) => STATE_PERIODS.some((x) => x.value === p)
  if (valid(value)) {
    save('estados:periodo', value)
    return value
  }
  try {
    const v = localStorage.getItem('estados:periodo')
    return valid(v) ? v : 'ahora'
  } catch {
    return 'ahora'
  }
}

const fmtDayHour = (ms) => new Date(ms).toLocaleString('es-MX', { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' })

// "Historial de los últimos 7 días · se guarda cada hora". Si el historial empezó después del
// inicio del periodo, se dice desde cuándo hay datos (al principio habrá pocas horas).
function HistoryStatus({ data }) {
  if (!data) return null
  if (!data.coverage) return <>Aún no hay historial: el servidor guarda las tendencias cada hora a partir de que arranca.</>
  const partial = data.coverage.first > data.since
  return (
    <>
      Historial guardado cada hora{partial ? <> · <span className="warn">hay datos desde el {fmtDayHour(data.coverage.first)}</span></> : null} · última hora: {fmtDayHour(data.coverage.last)}
    </>
  )
}

// Evolución de un tema en el periodo: en cuántos estados fue tendencia en cada hora (Hoy) o día.
function TopicEvolution({ title, period }) {
  const h = useAsync((signal) => fetchTopicHistory(title, period, signal), [title, period])
  const byHour = h.data?.step === 'hora'
  const data = (h.data?.timeline ?? []).map((p) => {
    const d = new Date(p.at)
    return {
      label: byHour ? d.toLocaleTimeString('es-MX', { hour: 'numeric' }) : d.toLocaleDateString('es-MX', { day: 'numeric', month: 'short' }),
      full: byHour ? fmtDayHour(p.at) : d.toLocaleDateString('es-MX', { weekday: 'long', day: 'numeric', month: 'long' }),
      value: p.states,
    }
  })
  const top = (h.data?.states ?? []).slice(0, 5)
  return (
    <Card title={`Evolución de «${titleCase(title)}»`} subtitle={`En cuántos estados fue tendencia ${byHour ? 'cada hora' : 'cada día'}`}>
      {h.error ? (
        <p className="error">{h.error.message}</p>
      ) : !h.data ? (
        <p className="empty">Cargando…</p>
      ) : (
        <>
          <ColumnChart data={data} color="var(--series-1)" unit="estados" height={200} />
          {top.length > 0 && (
            <p className="note">
              Más horas en tendencia: {top.map((s) => `${STATE_BY_CODE[s.code]?.name ?? s.code} (${s.hours} h)`).join(' · ')}
            </p>
          )}
        </>
      )}
    </Card>
  )
}

// El valor con que arranca la pantalla (y se recuerda), o el último que se eligió.
function startOr(key, value, fallback) {
  if (!STATE_BY_CODE[value]) return load(key, fallback)
  save(key, value)
  return value
}
function save(key, value) {
  try {
    localStorage.setItem(key, value)
  } catch {
    // modo privado: solo no se recuerda
  }
}

const nameList = (codes) => codes.map((c) => STATE_BY_CODE[c].name).join(', ')

// "Solo en Jalisco" · "En 23 estados" (lista en un globo) · "En todo el país"
function Reach({ topic, here }) {
  if (!topic) return null
  const n = topic.states.length
  if (n === 1) return <span className="reach reach-local">Solo en {STATE_BY_CODE[here].name}</span>
  return (
    <Tip className="reach reach-shared" tip={`Es tendencia en: ${nameList(topic.states.map((s) => s.code))}.`}>
      {n === TOTAL ? 'En todo el país' : `En ${n} estados`}
    </Tip>
  )
}

function Kpi({ label, value, sub, onClick, loading }) {
  const Tag = onClick ? 'button' : 'div'
  return (
    <Tag type={onClick ? 'button' : undefined} className={`kpi-tile${onClick ? ' kpi-action' : ''}`} onClick={onClick}>
      <span className="kpi-label">{label}</span>
      {loading ? <span className="kpi-loading" /> : <span className="kpi-value">{value}</span>}
      <span className="kpi-sub">{loading ? ' ' : sub}</span>
    </Tag>
  )
}

const SCOPE_OPTIONS = [
  { value: 'mexico', label: '🇲🇽 México' },
  { value: 'mundo', label: '🌐 Mundial' },
]

// `start`: { state, compare } con los que arranca (al abrirla desde Mis consultas); si no, los
// últimos que eligió en este navegador.
export default function StatesView({ start, canSave, onAnalyze, onOpenPulse, country: appCountry = 'MX', setCountry: setAppCountry }) {
  const [localCountry, setLocalCountry] = useState(appCountry)
  const activeIso = setAppCountry ? appCountry : localCountry
  const updateCountry = setAppCountry ?? setLocalCountry

  // Dos modos principales: 'mexico' (por omisión) y 'mundo' (con filtro por país o todos los países '').
  const scope = activeIso === 'MX' ? 'mexico' : 'mundo'
  const isMexicoMode = scope === 'mexico'
  const setScope = (next) => {
    if (next === 'mexico') updateCountry('MX')
    else updateCountry('') // '' = Todos los países
  }
  const [code, setCodeState] = useState(() => startOr('estados:a', start?.state, 'MX-DIF'))
  const [otherChoice, setOtherChoice] = useState(() => startOr('estados:b', start?.compare, 'MX-NLE'))
  // Ahora = en vivo de Google; Hoy / Semana / Mes = del historial que guarda el servidor.
  const [period, setPeriodState] = useState(() => startPeriod(start?.period))
  const setPeriod = (p) => {
    setPeriodState(p)
    save('estados:periodo', p)
  }
  const live = period === 'ahora'
  const periodText = STATE_PERIODS.find((p) => p.value === period).text
  const [topicSel, setTopicSel] = useState(null) // clave del tema pintado en el mapa
  const [query, setQuery] = useState('')
  const [catFilter, setCatFilter] = useState('') // categoría ('' = todas)
  const [stateCats, setStateCats] = useState([]) // filtro multi-categoría dentro del estado explorado ([] = todas)
  const overrides = useCategoryOverrides()
  const catOf = (title, context = '') => topicCategory(title, context, overrides).category
  const stateRef = useRef(null)
  const mapRef = useRef(null)

  const setCode = (c, { scroll = false } = {}) => {
    setCodeState(c)
    save('estados:a', c)
    filtersStore.setState({ country: 'MX', state: c })
    if (scroll) stateRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' })
  }
  const setOther = (c) => {
    setOtherChoice(c)
    save('estados:b', c)
  }
  const other = otherChoice !== code ? otherChoice : code === 'MX-NLE' ? 'MX-DIF' : 'MX-NLE'

  const all = useAsync(
    (signal) => (live ? fetchStateTrendsDfs('MX', signal) : fetchStatesHistory(period, signal)),
    [period, live],
    { enabled: isMexicoMode || !live },
  )
  const stateDfs = useAsync(
    (signal) => fetchStateTrendsDfs(code, signal),
    [code],
    { enabled: live && isMexicoMode },
  )
  const otherDfs = useAsync(
    (signal) => fetchStateTrendsDfs(other, signal),
    [other],
    { enabled: live && isMexicoMode },
  )

  const byState = live ? {} : (all.data?.byState ?? {})
  const topics = useMemo(() => {
    if (!live) return compareStates(byState)
    return (all.data?.items ?? []).map((it) => ({
      key: topicKey(it.title),
      title: it.title,
      states: [],
      traffic: it.searchVolume ?? it.traffic ?? 0,
    }))
  }, [all.data, live]) // eslint-disable-line react-hooks/exhaustive-deps
  const topicOf = useMemo(() => new Map(topics.map((t) => [t.key, t])), [topics])
  const loading = all.loading && !all.data
  const stateLoading = live ? stateDfs.loading && !stateDfs.data : loading
  const failed = live ? [] : STATES.filter((s) => byState[s.code]?.error)

  // ---- Indicadores
  const localTopics = topics.filter((t) => t.states.length === 1)
  const localByState = {}
  for (const t of localTopics) localByState[t.states[0].code] = (localByState[t.states[0].code] ?? 0) + 1
  const [mostLocal, mostLocalCount] = Object.entries(localByState).sort((a, b) => b[1] - a[1])[0] ?? []

  // ---- Ranking nacional + mapa
  const [showAllTopics, setShowAllTopics] = useState(false)
  const [customMapTopic, setCustomMapTopic] = useState('')
  const inCategory = catFilter ? topics.filter((t) => catOf(t.title) === catFilter) : topics
  const baseRanking = query.trim() ? searchTopics(inCategory, query) : inCategory
  const ranking = showAllTopics ? baseRanking : baseRanking.slice(0, LIST)
  const painted = customMapTopic
    ? { key: topicKey(customMapTopic), title: customMapTopic, states: [], traffic: 0 }
    : (topicOf.get(topicSel) ?? topics[0]) // por omisión, el tema #1 del país

  const mxTopicGeo = useAsync(
    (signal) =>
      painted?.title
        ? fetchComparison({ terms: [painted.title], period: '90d', geo: 'MX', dfs: true }, signal)
        : Promise.resolve(null),
    [painted?.title, live, isMexicoMode],
    { enabled: live && isMexicoMode && Boolean(painted?.title) },
  )

  const levels = {}
  let strong = []
  let soft = []
  if (live) {
    for (const s of mxTopicGeo.data?.states ?? []) {
      const val = s.values?.[0] ?? 0
      if (val >= 65) {
        levels[s.code] = 2
        strong.push(s.code)
      } else if (val > 0) {
        levels[s.code] = 1
        soft.push(s.code)
      }
    }
  } else {
    for (const s of painted?.states ?? []) levels[s.code] = s.rank <= 3 ? 2 : 1
    strong = (painted?.states ?? []).filter((s) => s.rank <= 3).map((s) => s.code)
    soft = (painted?.states ?? []).filter((s) => s.rank > 3).map((s) => s.code)
  }

  // Al elegir un tema, si el mapa no está a la vista (arriba o abajo), se lleva al usuario a él:
  // el efecto de su clic siempre se ve.
  const pickTopic = (key) => {
    setCustomMapTopic('')
    setTopicSel(key)
    const map = mapRef.current
    if (!map) return
    const r = map.getBoundingClientRect()
    if (r.top < 0 || r.top > window.innerHeight * 0.6) map.scrollIntoView({ behavior: 'smooth', block: 'start' })
  }
  const describe = (c) => {
    const s = STATE_BY_CODE[c]
    if (live) {
      const row = mxTopicGeo.data?.states?.find((x) => x.code === c)
      const val = row?.values?.[0] ?? 0
      const about = val > 0 ? `interés ${val} de 100 para «${titleCase(painted?.title ?? '')}»` : `sin datos suficientes para «${titleCase(painted?.title ?? '')}»`
      return `${s.name}: ${about}`
    }
    const hit = painted?.states.find((x) => x.code === c)
    const first = uniqueTopics(byState[c]?.items)[0]
    const about = hit ? `"${titleCase(painted.title)}" es su búsqueda #${hit.rank}` : `"${titleCase(painted?.title ?? '')}" no es tendencia`
    return `${s.name}: ${about}${first ? ` · Lo más buscado: ${titleCase(first.title)}` : ''}`
  }

  // ---- Estado explorado
  const state = STATE_BY_CODE[code]
  const current = live ? stateDfs.data : byState[code]
  const items = uniqueTopics(current?.items)
  const stateCatSummary = useMemo(
    () => summarizeByCategory(items, (it) => catOf(it.title, it.news?.[0]?.title ?? ''), (it) => Math.max(1, it.traffic ?? 1)),
    [items, overrides], // eslint-disable-line react-hooks/exhaustive-deps
  )
  const shownStateItems = stateCats.length
    ? items.filter((it) => stateCats.includes(catOf(it.title, it.news?.[0]?.title ?? '')))
    : items
  const toggleStateCat = (id) => setStateCats((prev) => (prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]))
  const reachOf = (it) => topicOf.get(topicKey(it.title))
  const exclusive = items.filter((it) => reachOf(it)?.states.length === 1)
  const national = items.filter((it) => reachOf(it)?.states.length >= NATIONAL)
  const top = items[0]
  const two = compareTwo(current?.items, live ? otherDfs.data?.items : byState[other]?.items)
  const otherName = STATE_BY_CODE[other].name
  const maxStates = topics[0]?.states.length || 1

  const country = !isMexicoMode && activeIso ? activeIso : null // '' = todos los países, 'ES'/'US'/… = país filtrado
  const showWorld = !isMexicoMode && !country
  const showStates = isMexicoMode

  const [worldTopicSel, setWorldTopicSel] = useState(null)
  const [worldQuery, setWorldQuery] = useState('')

  const worldTrends = useAsync((signal) => fetchTrendingResilient(WORLD, signal), [showWorld], { enabled: showWorld })
  const worldItems = worldTrends.data?.items ?? []
  const filteredWorldItems = worldQuery.trim()
    ? worldItems.filter((it) => it.title.toLowerCase().includes(worldQuery.trim().toLowerCase()))
    : worldItems

  const activeWorldTopic = worldTopicSel || worldItems[0]?.title || ''

  const worldGeo = useAsync(
    (signal) => (activeWorldTopic ? fetchComparison({ terms: [activeWorldTopic], geo: '', period: '7d', bg: true }, signal) : Promise.resolve(null)),
    [activeWorldTopic, showWorld],
    { enabled: showWorld && Boolean(activeWorldTopic) }
  )

  const worldFills = useMemo(() => {
    if (!worldGeo.data?.countries) return {}
    const fills = {}
    for (const c of worldGeo.data.countries) {
      const val = c.values?.[0] ?? 0
      if (val > 0) {
        fills[c.code] = `color-mix(in srgb, var(--series-1) ${Math.round(32 + 68 * Math.sqrt(val / 100))}%, var(--map-none))`
      }
    }
    return fills
  }, [worldGeo.data])

  const regionsRef = useRef(null)
  const handleWorldCountrySelect = (cCode) => {
    updateCountry(cCode)
    if (cCode !== 'MX') {
      requestAnimationFrame(() => regionsRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' }))
    }
  }

  const describeCountry = (cCode) => {
    const c = worldGeo.data?.countries?.find((x) => x.code === cCode)
    const name = COUNTRY_BY_CODE[cCode]?.name ?? c?.name ?? cCode
    const extra = cCode === 'MX' ? ' · Clic: ver sus 32 estados' : ' · Clic: ver sus estados / provincias'
    if (!c || !c.values?.[0]) return `${name}: sin datos suficientes${extra}`
    return `${name}: interés ${c.values[0]} de 100 para «${titleCase(activeWorldTopic)}»${extra}`
  }

  const topWorldCountries = useMemo(() => {
    return (worldGeo.data?.countries ?? [])
      .filter((c) => (c.values?.[0] ?? 0) > 0)
      .slice(0, 15)
  }, [worldGeo.data])

  // Desglose a nivel de ciudad / municipio dentro del estado
  const [cityTerm, setCityTerm] = useState('')
  const [munVolKey, setMunVolKey] = useState('')
  const currentCityTopic = cityTerm || top?.title || items[0]?.title || topics[0]?.title || ''
  const cityTopicGroups = useMemo(() => {
    const seen = new Set()
    const take = (title) => {
      const k = topicKey(title)
      if (!k || seen.has(k)) return false
      seen.add(k)
      return true
    }
    const stateTopics = []
    for (const it of items) {
      if (it?.title && take(it.title)) stateTopics.push(it.title)
    }
    const nationalTopics = []
    for (const t of topics) {
      if (t?.title && take(t.title)) nationalTopics.push(t.title)
    }
    const extraTopics = []
    for (const title of [painted?.title, customMapTopic, cityTerm]) {
      if (title && take(title)) extraTopics.push(title)
    }
    return {
      stateTopics,
      nationalTopics,
      extraTopics,
      total: stateTopics.length + nationalTopics.length + extraTopics.length,
    }
  }, [items, topics, painted?.title, customMapTopic, cityTerm])
  const munVolActive = munVolKey === `${code}|${currentCityTopic}`
  const [pickedMun, setPickedMun] = useState(null) // municipio tocado en el submapa
  const [liveZones, setLiveZones] = useState(null)
  const [reportOpen, setReportOpen] = useState(false)
  const [scrollToZonesTick, setScrollToZonesTick] = useState(0)
  const zonesRef = useRef(null)
  const explorerRef = useRef(null)
  useEffect(() => {
    if (!scrollToZonesTick || !pickedMun) return
    const id = requestAnimationFrame(() => {
      zonesRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' })
    })
    return () => cancelAnimationFrame(id)
  }, [scrollToZonesTick, pickedMun])
  useEffect(() => {
    setMunVolKey('')
  }, [code, currentCityTopic])
  useEffect(() => {
    setPickedMun(null)
  }, [code])
  const cityComparison = useAsync(
    (signal) =>
      currentCityTopic
        ? fetchComparison({ terms: [currentCityTopic], period: '90d', geo: code, dfs: true }, signal)
        : Promise.resolve(null),
    [currentCityTopic, code],
    { enabled: Boolean(currentCityTopic) && isMexicoMode }
  )
  const munVolume = useAsync(
    (signal) => fetchStateMunicipalitiesVolume({ keyword: currentCityTopic, stateCode: code, limit: 100 }, signal),
    [munVolKey],
    { enabled: munVolActive && Boolean(currentCityTopic) && isMexicoMode }
  )
  const isDfsMunVol = Boolean(munVolActive && munVolume.data?.cities?.length)
  const activeCities = isDfsMunVol ? munVolume.data.cities : (cityComparison.data?.cities ?? [])

  // Datos reales de Por estado para el ReportModal ejecutivo (Excel, PDF vectorial, CSV).
  const stateReportData = useMemo(() => {
    const totalMetric = stateCatSummary.reduce((s, c) => s + (c.metric ?? c.count ?? 0), 0) || 1
    const categories = stateCatSummary.map((c) => ({
      id: c.id,
      label: categoryLabel(c.id),
      sharePct: ((c.metric ?? c.count ?? 0) / totalMetric) * 100,
      prevSharePct: null,
      changePct: null,
      recent: c.metric ?? c.count ?? 0,
      prev: 0,
    }))
    const stateSummary = items.map((it) => {
      const news = it.news?.[0]
      const catId = catOf(it.title, news?.title ?? '')
      const reach = reachOf(it)
      return {
        topic: it.title,
        status: reach?.states?.length === 1 ? 'nuevo' : 'activa',
        category: catId,
        categoryLabel: categoryLabel(catId),
        sources: live ? ['DataForSEO'] : ['Google Trends'],
        traffic: it.traffic ?? 0,
        statesCount: reach?.states?.length ?? (live ? 1 : 0),
      }
    })
    const headlines = {}
    for (const it of items) {
      if (it.news?.[0]) {
        headlines[it.title] = {
          title: it.news[0].title,
          outlet: it.news[0].source || '',
          url: it.news[0].url || '',
        }
      }
    }
    return {
      categories,
      summary: stateSummary,
      headlines,
      movers: topics.slice(0, 40).map((t) => ({
        title: t.title,
        status: 'activa',
        category: catOf(t.title),
        traffic: t.traffic ?? 0,
        states: t.states ?? [],
      })),
      alerts: [],
      zones: liveZones,
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [items, topics, stateCatSummary, live, liveZones, overrides])

  // Excel (alcance 2.9): ranking nacional, cada estado y los temas locales.
  const periodLabel = STATE_PERIODS.find((p) => p.value === period).label
  const excel = () => ({
    filename: `estados-${fileSlug(periodLabel)}-${new Date().toLocaleDateString('en-CA')}.xlsx`,
    sheets: live
      ? [
          {
            name: 'Nacional (DataForSEO)',
            header: ['#', 'Tema', 'Categoría', 'Volumen mensual aprox.'],
            rows: topics.map((t, i) => [i + 1, titleCase(t.title), categoryLabel(catOf(t.title)), t.traffic]),
          },
          {
            name: state.name,
            header: ['#', 'Tema', 'Categoría', 'Volumen mensual aprox.'],
            rows: items.map((it, i) => [i + 1, titleCase(it.title), categoryLabel(catOf(it.title)), it.traffic ?? null]),
          },
          {
            name: 'Mapa 32 estados',
            header: ['Estado', 'Tema', 'Interés (0-100)'],
            rows: (mxTopicGeo.data?.states ?? []).map((s) => [s.name, titleCase(painted?.title ?? ''), s.values?.[0] ?? 0]),
          },
          { name: 'Acerca de', header: ['Dato', 'Valor'], rows: [['Fuente', 'DataForSEO (Google Ads + Google Trends Explore)'], ['Periodo', periodLabel], ['Generado', new Date().toLocaleString('es-MX')]] },
        ]
      : [
          {
            name: 'En más estados',
            header: ['#', 'Tema', 'Categoría', 'Estados', 'Tráfico aprox. (suma)', 'Estados donde es tendencia'],
            rows: topics.map((t, i) => [i + 1, titleCase(t.title), categoryLabel(catOf(t.title)), t.states.length, t.traffic, t.states.map((x) => `${STATE_BY_CODE[x.code]?.name} (#${x.rank})`).join(', ')]),
          },
          {
            name: 'Por estado',
            header: ['Estado', 'Lugar', 'Tema', 'Tráfico máx. aprox.', 'Horas en tendencia', 'Estados donde es tendencia'],
            rows: STATES.flatMap((st) =>
              uniqueTopics(byState[st.code]?.items).map((it, i) => [st.name, i + 1, titleCase(it.title), it.traffic ?? null, it.hours ?? null, topicOf.get(topicKey(it.title))?.states.length ?? 1]),
            ),
          },
          {
            name: 'Temas locales',
            header: ['Estado', 'Tema', 'Tráfico aprox.'],
            rows: localTopics.map((t) => [STATE_BY_CODE[t.states[0].code]?.name, titleCase(t.title), t.traffic]),
          },
          { name: 'Acerca de', header: ['Dato', 'Valor'], rows: [['Fuente', 'Google "Tendencias ahora" por estado'], ['Periodo', periodLabel], ['Generado', new Date().toLocaleString('es-MX')]] },
        ],
  })

  return (
    <div className="page states-page">
      <PageHeader
        title={
          isMexicoMode
            ? 'Tendencias por estado'
            : country
              ? `Tendencias en ${COUNTRY_BY_CODE[country]?.name ?? country}`
              : 'Tendencias Mundiales'
        }
      >
        <Segmented options={SCOPE_OPTIONS} value={scope} onChange={setScope} />
        {!isMexicoMode && (
          <CountrySelect
            value={activeIso}
            onChange={handleWorldCountrySelect}
            allowWorld
            onlyInternational
          />
        )}
        {isMexicoMode && <Segmented options={STATE_PERIODS} value={period} onChange={setPeriod} />}
        {isMexicoMode && (
          <Tip tip={HELP} className="help-pill" label="¿De dónde salen los datos?">
            <Icon name="info" size={15} />
          </Tip>
        )}
        <button
          type="button"
          className="btn btn-sm"
          onClick={() => (isMexicoMode ? all.reload() : worldTrends.reload())}
          disabled={isMexicoMode ? all.loading : worldTrends.loading}
          aria-label="Actualizar"
          title="Actualizar"
        >
          <Icon name="refresh" size={14} />
        </button>
        {isMexicoMode && (
          <button
            type="button"
            className="btn btn-sm"
            onClick={() => setReportOpen(true)}
            disabled={loading}
            title="Generar reporte personalizado (Excel, PDF o CSV)"
          >
            <Icon name="download" size={14} /> <span className="hide-sm">Reporte</span>
          </button>
        )}
        {canSave && isMexicoMode && <SaveQueryButton kind="estado" params={{ state: code, compare: other, period }} />}
      </PageHeader>

      {/* 1. SECCIÓN MUNDIAL */}
      {showWorld && (
        <section className="card trends-map" style={{ marginTop: '1rem' }}>
          <div className="trends-col">
            <div className="block-head">
              <h2>Lo que se busca en el mundo</h2>
            </div>
            <label className="field">
              <span className="sr-only">Buscar tema global</span>
              <input
                className="input"
                type="search"
                placeholder="Buscar tema global…"
                value={worldQuery}
                onChange={(e) => setWorldQuery(e.target.value)}
              />
            </label>

            {worldTrends.loading && !worldTrends.data ? (
              <div className="skeleton">
                {[80, 70, 60, 50, 40].map((w) => (
                  <div key={w} className="skeleton-row">
                    <span style={{ width: `${w}%` }} />
                  </div>
                ))}
              </div>
            ) : filteredWorldItems.length ? (
              <ol className="topic-rank" style={{ maxHeight: 540, overflowY: 'auto', paddingRight: 4 }}>
                {filteredWorldItems.slice(0, 30).map((t, i) => (
                  <li key={t.title}>
                    <button
                      type="button"
                      className="topic-rank-row"
                      aria-pressed={t.title === activeWorldTopic}
                      onClick={() => setWorldTopicSel(t.title)}
                    >
                      <span className="topic-rank-num">{worldQuery.trim() ? '·' : i + 1}</span>
                      <span className="topic-rank-main">
                        <span className="topic-rank-title">{titleCase(t.title)}</span>
                        <span className="topic-rank-bar" aria-hidden="true">
                          <span style={{ width: `${Math.max(6, Math.min(100, (parseInt(t.traffic, 10) || 50) / 10))}%` }} />
                        </span>
                      </span>
                      <span className="topic-rank-count">{t.traffic ? searchesLabel(t.traffic) : 'Tendencia'}</span>
                    </button>
                  </li>
                ))}
              </ol>
            ) : (
              <p className="empty">No se encontraron temas con ese nombre.</p>
            )}
          </div>

          <div className="map-col">
            <div className="block-head">
              <h2>
                {activeWorldTopic ? <>¿Dónde se busca «{titleCase(activeWorldTopic)}»?</> : 'Mapa mundial de tendencias'}
              </h2>
              <p>
                {worldGeo.loading
                  ? 'Consultando interés por país en Google Trends…'
                  : worldGeo.data?.countries?.length
                    ? 'Distribución de interés relativo en los últimos 7 días. Haz clic en México para ver sus 32 estados.'
                    : 'Cargando datos geográficos globales…'}
              </p>
            </div>

            <WorldMap
              fills={worldFills}
              describe={describeCountry}
              onSelect={handleWorldCountrySelect}
              selected={country}
              label={activeWorldTopic ? `Países donde se busca ${activeWorldTopic}` : 'Mapa Mundial'}
            />

            <ul className="map-legend" aria-label="Leyenda">
              <li>
                <i style={{ background: 'var(--series-1)' }} /> Interés alto (60–100)
              </li>
              <li>
                <i style={{ background: 'color-mix(in srgb, var(--series-1) 40%, var(--map-none))' }} /> Interés moderado (1–59)
              </li>
              <li>
                <i className="mx-l0" /> Sin datos suficientes
              </li>
            </ul>

            {topWorldCountries.length > 0 && (
              <p className="note">
                <strong>Mayor interés en:</strong> {topWorldCountries.map((c) => `${c.name} (${c.values[0]}/100)`).join(' · ')}
              </p>
            )}

            {worldGeo.data?.countries && worldGeo.data.countries.length > 0 && (
              <details className="map-text">
                <summary>Ver lista completa de países ({worldGeo.data.countries.length})</summary>
                <div style={{ maxHeight: '200px', overflowY: 'auto', marginTop: '8px' }}>
                  <ol className="compare-states" style={{ margin: 0 }}>
                    {worldGeo.data.countries.map((c) => (
                      <li key={c.code} style={{ display: 'flex', justifyContent: 'space-between', padding: '3px 0' }}>
                        <span>{c.name}</span>
                        <strong>{c.values[0]} / 100</strong>
                      </li>
                    ))}
                  </ol>
                </div>
              </details>
            )}
          </div>
        </section>
      )}

      {country && (
        <div ref={regionsRef} style={{ scrollMarginTop: 80 }}>
          <CountryTrendsPanel key={country} iso={country} fallbackTopic={activeWorldTopic} onClose={() => updateCountry('')} onAnalyze={onAnalyze} />
        </div>
      )}

      {/* 2. SECCIÓN ESTADOS: Indicadores y mapa de México */}
      {showStates && !country && (
        <>
          {loading ? (
            <div className="load-bar" role="status" style={{ marginTop: '1rem' }}>
              {live ? (
                <>
                  <span>Consultando los {TOTAL} estados…</span>
                  <progress />
                </>
              ) : (
                <span>Cargando el historial…</span>
              )}
            </div>
          ) : (
            <p className="data-status" style={{ marginTop: '1rem' }}>
              <Icon name="clock" size={14} />{' '}
              {live ? (
                <>Actualizado {timeAgo(all.data?.updatedAt ?? new Date())} · DataForSEO (caché 24 h)</>
              ) : (
                <HistoryStatus data={all.data} />
              )}
              {all.error && (
                <>
                  {' · '}
                  <span className="warn">{all.error.message}</span>{' '}
                  <button type="button" className="btn-link" onClick={all.reload}>
                    Reintentar
                  </button>
                </>
              )}
              {failed.length > 0 && (
                <>
                  {' · '}
                  <span className="warn">{failed.length === 1 ? `${failed[0].name} no respondió` : `${failed.length} estados no respondieron`}</span>{' '}
                  <button type="button" className="btn-link" onClick={all.reload}>
                    Reintentar
                  </button>
                </>
              )}
            </p>
          )}

          {/* Indicadores clave */}
          <section className="kpi-row" aria-label="Resumen">
            <Kpi
              loading={loading}
              label="Tema #1 del país"
              value={topics[0] && titleCase(topics[0].title)}
              sub={
                topics[0] &&
                (live
                  ? `${searchesLabel(topics[0].traffic)} búsquedas/mes en México`
                  : `Tendencia en ${topics[0].states.length} de ${TOTAL} estados`)
              }
              onClick={topics[0] && (() => pickTopic(topics[0].key))}
            />
            <Kpi
              loading={loading}
              label={live ? 'Temas en DataForSEO' : 'Temas distintos'}
              value={topics.length}
              sub={live ? 'consultados en México' : `entre los ${TOTAL} estados`}
            />
            {live ? (
              <Kpi
                loading={stateLoading}
                label={`Lo #1 en ${state.name}`}
                value={top ? titleCase(top.title) : '—'}
                sub={top ? `${searchesLabel(top.traffic)} búsquedas/mes` : 'Sin datos aún'}
                onClick={() => stateRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' })}
              />
            ) : (
              <Kpi loading={loading} label="Temas locales" value={localTopics.length} sub="se buscan en un solo estado" />
            )}
            <Kpi
              loading={live ? stateLoading : loading}
              label={live ? 'Estado explorado' : 'Estado con más temas propios'}
              value={live ? state.name : mostLocal ? STATE_BY_CODE[mostLocal].name : '—'}
              sub={
                live
                  ? `${items.length} temas locales en DataForSEO`
                  : mostLocal
                    ? `${mostLocalCount} ${mostLocalCount === 1 ? 'tema que solo se busca' : 'temas que solo se buscan'} ahí`
                    : 'Ninguno por ahora'
              }
              onClick={live ? () => stateRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' }) : mostLocal && (() => setCode(mostLocal, { scroll: true }))}
            />
          </section>

          {/* Lo que se repite en más estados + mapa de México */}
          <section className="card trends-map">
            <div className="trends-col">
              <div className="block-head">
                <h2>{live ? 'Lo más buscado en México (DataForSEO)' : 'Lo que se busca en más estados'}</h2>
              </div>
              <form
                className="field"
                style={{ display: 'flex', gap: 6 }}
                onSubmit={(e) => {
                  e.preventDefault()
                  if (live && query.trim()) setCustomMapTopic(query.trim())
                }}
              >
                <span className="sr-only">Buscar un tema</span>
                <input
                  className="input"
                  type="search"
                  placeholder={live ? 'Filtrar o escribir tema para mapear…' : 'Buscar un tema (ej. Pachuca, lluvia)…'}
                  value={query}
                  onChange={(e) => setQuery(e.target.value)}
                />
                {live && query.trim() && (
                  <button type="submit" className="btn btn-sm" title="Ver interés por estado con DataForSEO">
                    Mapear
                  </button>
                )}
              </form>
              <label className="field field-inline">
                <span>Categoría</span>
                <select className="select select-sm" value={catFilter} onChange={(e) => setCatFilter(e.target.value)}>
                  <option value="">Todas</option>
                  {CATEGORIES.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.label}
                    </option>
                  ))}
                </select>
              </label>
              {loading ? (
                <div className="skeleton">
                  {[80, 70, 60, 50, 40].map((w) => (
                    <div key={w} className="skeleton-row">
                      <span style={{ width: `${w}%` }} />
                    </div>
                  ))}
                </div>
              ) : ranking.length ? (
                <>
                  <ol className="topic-rank" style={{ maxHeight: 540, overflowY: 'auto', paddingRight: 4 }}>
                    {ranking.map((t, i) => (
                      <li key={t.key}>
                        <button type="button" className="topic-rank-row" aria-pressed={t.key === painted?.key} onClick={() => pickTopic(t.key)}>
                          <span className="topic-rank-num">{query.trim() ? '·' : i + 1}</span>
                          <span className="topic-rank-main">
                            <span className="topic-rank-title">
                              {titleCase(t.title)} <small className="topic-rank-cat">{categoryLabel(catOf(t.title))}</small>
                            </span>
                            <span className="topic-rank-bar" aria-hidden="true">
                              <span
                                style={{
                                  width: `${Math.max(4, live ? ((t.traffic || 0) / (topics[0]?.traffic || 1)) * 100 : (t.states.length / maxStates) * 100)}%`,
                                }}
                              />
                            </span>
                          </span>
                          <span className="topic-rank-count">
                            {live ? (
                              `${searchesLabel(t.traffic)}/mes`
                            ) : (
                              <>
                                {t.traffic > 0 && (
                                  <strong style={{ color: 'var(--text)', marginRight: 6 }}>
                                    {searchesLabel(t.traffic)}
                                  </strong>
                                )}
                                <span>
                                  {t.states.length === 1
                                    ? `Solo ${STATE_BY_CODE[t.states[0].code].short}`
                                    : `${t.states.length} estados`}
                                </span>
                              </>
                            )}
                          </span>
                        </button>
                      </li>
                    ))}
                  </ol>
                  {baseRanking.length > LIST && (
                    <button type="button" className="more-btn" onClick={() => setShowAllTopics((v) => !v)}>
                      {showAllTopics ? `Ver Top ${LIST}` : `Ver todas las tendencias (${baseRanking.length})`}
                    </button>
                  )}
                </>
              ) : (
                <p className="empty">
                  {live && query.trim()
                    ? `No está en el Top ${topics.length} inicial, pero puedes pulsar «Mapear» para consultarlo en los 32 estados con DataForSEO.`
                    : catFilter && !query.trim()
                      ? `Ningún tema de ${categoryLabel(catFilter)} fue tendencia ${periodText}.`
                      : `Ese tema no fue tendencia en ningún estado ${periodText}.`}
                </p>
              )}
            </div>

            <div className="map-col" ref={mapRef}>
              <div className="block-head">
                <h2>{painted ? <>¿Dónde se busca «{titleCase(painted.title)}»?</> : 'Mapa de México por estados'}</h2>
                <p>
                  {live
                    ? mxTopicGeo.loading
                      ? 'Consultando los 32 estados en DataForSEO…'
                      : mxTopicGeo.error
                        ? mxTopicGeo.error.message
                        : painted
                          ? `Interés en ${strong.length + soft.length} de ${TOTAL} estados (DataForSEO)${strong.length ? ` · en ${strong.length} tiene interés alto` : ''}.`
                          : 'Elige o escribe un tema.'
                    : painted
                      ? `Tendencia en ${painted.states.length === TOTAL ? 'los 32 estados' : `${painted.states.length} de ${TOTAL} estados`}${strong.length ? ` · en ${strong.length} está entre lo 3 más buscado` : ''}.`
                      : 'Cargando…'}
                </p>
              </div>
              <MexicoMap levels={levels} selected={code} describe={describe} onSelect={(c) => setCode(c, { scroll: true })} label={painted ? `Estados donde se busca ${painted.title}` : 'Mapa de México'} />
              <ul className="map-legend" aria-label="Leyenda">
                <li>
                  <i className="mx-l2" /> {live ? 'Interés alto (65–100)' : 'Entre sus 3 temas principales'}
                </li>
                <li>
                  <i className="mx-l1" /> {live ? 'Interés moderado (1–64)' : 'También fue tendencia'}
                </li>
                <li>
                  <i className="mx-l0" /> {live ? 'Sin datos suficientes' : 'No es tendencia'}
                </li>
              </ul>
              {painted && (strong.length > 0 || soft.length > 0) && (
                <details className="map-text">
                  <summary>Ver la lista de estados</summary>
                  {strong.length > 0 && (
                    <p>
                      <strong>{live ? 'Interés alto:' : 'Entre lo 3 más buscado:'}</strong> {nameList(strong)}.
                    </p>
                  )}
                  {soft.length > 0 && (
                    <p>
                      <strong>{live ? 'Interés moderado:' : 'Entre lo 10 más buscado:'}</strong> {nameList(soft)}.
                    </p>
                  )}
                </details>
              )}
            </div>
          </section>

          {!live && painted && <TopicEvolution key={`${painted.key}|${period}`} title={painted.title} period={period} />}
        </>
      )}

      {/* 3. EXPLORAR UN ESTADO Y SUS MUNICIPIOS (solo en modo México) */}
      {isMexicoMode && (
      <section className="state-explore" ref={stateRef} style={{ marginTop: '1.5rem' }}>
        <div className="explore-head">
          <div>
            <p className="eyebrow">
              <Icon name="pin" size={14} /> Explora un estado
            </p>
            <h2>{state.name}</h2>
          </div>
          <SelectField label="Cambiar de estado" value={code} onChange={setCode} options={STATE_OPTIONS} />
        </div>

        {stateDfs.error && live && (
          <p className="error" style={{ marginTop: 8 }}>
            {stateDfs.error.message}
          </p>
        )}

        {(items.length > 0 || stateLoading) && (
          <div className="insight-row">
            <div className="insight insight-top">
              <p className="insight-label">
                <Icon name="trending" size={15} /> Lo #1 en {state.name}
              </p>
              {stateLoading ? (
                <span className="kpi-loading" />
              ) : (
                <>
                  <p className="insight-value">{titleCase(top.title)}</p>
                  <p className="insight-sub">
                    {searchesLabel(top.traffic)} búsquedas{live ? '/mes' : ''}
                    {!live && <> · <Reach topic={reachOf(top)} here={code} /></>}
                  </p>
                  {top.news?.[0] && (
                    <p className="insight-why">
                      Por qué:{' '}
                      <a href={top.news[0].url} target="_blank" rel="noreferrer">
                        {top.news[0].title}
                      </a>
                    </p>
                  )}
                </>
              )}
            </div>
            {!live && (
              <>
                <div className="insight">
                  <p className="insight-label">
                    <Icon name="pin" size={15} /> Solo en {state.name} <span className="insight-count">{stateLoading ? '…' : exclusive.length}</span>
                  </p>
                  {exclusive.length ? (
                    <div className="topic-chips">
                      {exclusive.map((it) => (
                        <button key={it.title} type="button" className="chip" onClick={() => pickTopic(topicKey(it.title))}>
                          {titleCase(it.title)}
                        </button>
                      ))}
                    </div>
                  ) : (
                    !stateLoading && <p className="insight-empty">Ahora no tiene temas exclusivos: todo lo que busca también se busca en otros estados.</p>
                  )}
                </div>
                <div className="insight">
                  <p className="insight-label">
                    <Icon name="users" size={15} /> Igual que el resto del país <span className="insight-count">{stateLoading ? '…' : national.length}</span>
                  </p>
                  {national.length ? (
                    <div className="topic-chips">
                      {national.map((it) => (
                        <button key={it.title} type="button" className="chip" onClick={() => pickTopic(topicKey(it.title))}>
                          {titleCase(it.title)}
                        </button>
                      ))}
                    </div>
                  ) : (
                    !stateLoading && <p className="insight-empty">Ninguno de sus temas se busca en la mayoría del país.</p>
                  )}
                </div>
              </>
            )}
          </div>
        )}

        {items.length > 0 && !stateLoading && (
          <CategoryFilterPanel
            title={`Categorías en tendencia en ${state.name}`}
            summary={stateCatSummary}
            selected={stateCats}
            onToggle={toggleStateCat}
            onClear={() => setStateCats([])}
            totalCount={items.length}
            formatMetric={(c) => `${c.count}`}
          />
        )}

        <div className="states-detail">
          <Card
            title={`Todo lo que se busca en ${state.name}`}
            subtitle={
              stateLoading
                ? 'Consultando DataForSEO…'
                : stateCats.length
                  ? `${shownStateItems.length} de ${items.length} temas en ${stateCats.map((id) => categoryLabel(id)).join(', ')}`
                  : `${items.length} temas, del más al menos buscado${live ? ' (DataForSEO)' : ''}`
            }
          >
            {!stateLoading && (
              shownStateItems.length === 0 ? (
                <p className="empty">Ningún tema de {state.name} coincide con las categorías seleccionadas. Pulsa «Todas» para ver todo.</p>
              ) : (
              <ol className="trend-list">
                {shownStateItems.map((it, i) => {
                  const news = it.news?.[0]
                  const catId = catOf(it.title, news?.title ?? '')
                  return (
                    <li key={it.title} className="trend-row">
                      <span className="trend-rank">{i + 1}</span>
                      <div className="trend-main">
                        <p className="trend-title">
                          <strong>{titleCase(it.title)}</strong> <small className="topic-rank-cat">{categoryLabel(catId)}</small>{' '}
                          {!live && <Reach topic={reachOf(it)} here={code} />}
                        </p>
                        <p className="trend-why">
                          {news ? (
                            <>
                              <a href={news.url} target="_blank" rel="noreferrer">
                                {news.title}
                              </a>
                              <span> · {news.source}</span>
                            </>
                          ) : it.url ? (
                            <a href={it.url} target="_blank" rel="noreferrer">
                              Ver noticias sobre este tema
                            </a>
                          ) : (
                            <span>
                              Volumen mensual en {state.name}
                              {it.cpc != null ? ` · CPC $${Number(it.cpc).toFixed(2)}` : ''}
                            </span>
                          )}
                          {it.hours != null ? (
                            <span> · {it.hours} h en tendencia</span>
                          ) : it.started ? (
                            <span> · desde hace {timeAgo(it.started).replace(/^hace /, '')}</span>
                          ) : null}
                        </p>
                      </div>
                      <div className="trend-side">
                        <span className="trend-searches">{searchesLabel(it.traffic)}</span>
                        <span className="trend-searches-label">{live ? 'búsquedas/mes' : 'búsquedas'}</span>
                        <span className="trend-actions">
                          <button type="button" className="icon-btn" onClick={() => setCityTerm(it.title)} title="Ver en municipios">
                            <Icon name="pin" size={15} />
                          </button>
                          {onAnalyze && (
                            <button type="button" className="icon-btn" onClick={() => onAnalyze(it.title)} title="Analizar a fondo">
                              <Icon name="target" size={15} />
                            </button>
                          )}
                        </span>
                      </div>
                    </li>
                  )
                })}
              </ol>
              )
            )}
          </Card>

          <div style={{ gridColumn: '1 / -1' }}>
            <Card title={`Comparar con ${otherName}`} actions={<SelectField label="Comparar con" value={other} onChange={setOther} options={STATE_OPTIONS.filter((s) => s.value !== code)} />}>
              {stateLoading || (live && otherDfs.loading && !otherDfs.data) ? (
                <p className="empty">Cargando…</p>
              ) : (
                <>
                  <p className="note" style={{ marginBottom: '14px' }}>
                    {two.both.length > 0
                      ? `${state.name} y ${otherName} coinciden en ${two.both.length} ${two.both.length === 1 ? 'tema' : 'temas'}.`
                      : `No coinciden en ningún tema en este momento: cada estado busca cosas distintas.`}
                  </p>
                  <div className="compare-cols">
                    {[
                      { title: `Solo en ${state.name}`, list: two.onlyA, tone: 'a' },
                      { title: 'En los dos', list: two.both, tone: 'both' },
                      { title: `Solo en ${otherName}`, list: two.onlyB, tone: 'b' },
                    ].map((col) => (
                      <div key={col.tone} className={`compare-col compare-${col.tone}`}>
                        <h3>
                          <span>{col.title}</span>
                          <span className="compare-count">{col.list.length}</span>
                        </h3>
                        {col.list.length ? (
                          <ol className="compare-list">
                            {col.list.map((i, idx) => (
                              <li key={i.title}>
                                <span className="compare-idx">{idx + 1}</span>
                                {onAnalyze ? (
                                  <button type="button" className="compare-topic-btn" onClick={() => onAnalyze(i.title)}>
                                    {titleCase(i.title)}
                                  </button>
                                ) : (
                                  <span className="compare-topic-text">{titleCase(i.title)}</span>
                                )}
                              </li>
                            ))}
                          </ol>
                        ) : (
                          <p className="empty">Ninguno</p>
                        )}
                      </div>
                    ))}
                  </div>
                </>
              )}
            </Card>
          </div>

          {/* Desglose a nivel Ciudad y Municipio */}
          <div style={{ gridColumn: '1 / -1', marginTop: '1.5rem' }}>
            <Card
              title={`Ciudades y municipios de ${state.name}`}
              subtitle={
                <span>
                  Interés por municipio para: <strong>{titleCase(currentCityTopic || 'tema')}</strong>
                  {cityComparison.data?.source === 'dataforseo' ? ' · DataForSEO' : ''} · toca un municipio para medir su volumen
                </span>
              }
              actions={
                cityTopicGroups.total > 0 && (
                  <label className="field field-inline" style={{ margin: 0 }}>
                    <span style={{ fontSize: '0.85rem' }}>Tema ({cityTopicGroups.total}):</span>
                    <select
                      className="select select-sm"
                      value={currentCityTopic}
                      onChange={(e) => setCityTerm(e.target.value)}
                    >
                      {(() => {
                        const groups = [
                          { label: `En ${state.name} (${cityTopicGroups.stateTopics.length})`, list: cityTopicGroups.stateTopics },
                          { label: `Tendencias en México (${cityTopicGroups.nationalTopics.length})`, list: cityTopicGroups.nationalTopics },
                          { label: `Otros temas (${cityTopicGroups.extraTopics.length})`, list: cityTopicGroups.extraTopics },
                        ].filter((g) => g.list.length > 0)
                        if (groups.length === 1) {
                          return groups[0].list.map((title) => (
                            <option key={title} value={title}>
                              {titleCase(title)}
                            </option>
                          ))
                        }
                        return groups.map((g) => (
                          <optgroup key={g.label} label={g.label}>
                            {g.list.map((title) => (
                              <option key={title} value={title}>
                                {titleCase(title)}
                              </option>
                            ))}
                          </optgroup>
                        ))
                      })()}
                    </select>
                  </label>
                )
              }
            >
              <MunicipalMap
                stateCode={code}
                topic={currentCityTopic}
                cities={activeCities}
                loading={cityComparison.loading || munVolume.loading}
                selectedId={pickedMun?.id}
                onMeasureAll={() => setMunVolKey(`${code}|${currentCityTopic}`)}
                measuringAll={munVolume.loading}
                measureError={munVolume.error?.message}
                isDfsVolume={isDfsMunVol}
                onSelect={(m) => {
                  setPickedMun(m)
                  filtersStore.setState({ country: 'MX', state: code, city: m.name })
                  setScrollToZonesTick((t) => t + 1)
                }}
              />
              {!cityComparison.loading && !munVolume.loading && !activeCities.length && cityComparison.error && (
                <div className="dfs-city-fallback">
                  <p className="empty" style={{ margin: 0 }}>
                    {cityComparison.error.message}
                  </p>
                </div>
              )}
            </Card>
          </div>

          {/* Tendencias por zonas del municipio seleccionado (Centro, Norte, Sur, Oriente, Poniente) */}
          {pickedMun && (
            <div style={{ gridColumn: '1 / -1', marginTop: '1.25rem', scrollMarginTop: 80 }} ref={zonesRef}>
              <MunicipalityZonesCard
                stateCode={code}
                municipality={pickedMun}
                topic={cityTerm}
                onAnalyze={onAnalyze}
                onOpenPulse={onOpenPulse}
                onPickNeighborhood={(nb) => {
                  setPickedMun({ id: nb.id, name: nb.name })
                  filtersStore.setState({ country: 'MX', state: code, city: nb.name })
                }}
                onDataChange={setLiveZones}
              />
            </div>
          )}

          {/* Volumen real y qué busca más la gente a nivel Municipio / Estado / País (DataForSEO) */}
          <div style={{ gridColumn: '1 / -1', marginTop: '1.25rem' }} ref={explorerRef}>
            <MunicipalityExplorer
              stateCode={code}
              trendItems={items}
              pickedMunicipality={pickedMun}
              onMunicipalitySelect={(m) => {
                if (m?.name && (!pickedMun || pickedMun.id !== m.id)) {
                  setPickedMun({ id: m.id, name: m.name })
                  filtersStore.setState({ country: 'MX', state: code, city: m.name })
                }
              }}
              onAnalyze={onAnalyze}
            />
          </div>
        </div>
      </section>
      )}

      {/* 4. NOTICIAS GLOBALES (si showWorld está activo) */}
      {showWorld && (
        <section className="card" style={{ marginTop: '1.5rem' }}>
          <div className="block-head">
            <h2>Noticias y contexto global</h2>
            <p>Cobertura periodística internacional de los temas en tendencia.</p>
          </div>
          {worldTrends.loading && !worldTrends.data ? (
            <p className="empty">Cargando noticias mundiales…</p>
          ) : worldTrends.error ? (
            <div className="page-actions">
              <p className="error" style={{ margin: 0 }}>No se pudieron cargar las noticias ({worldTrends.error.message}).</p>
              <button type="button" className="btn btn-sm" onClick={worldTrends.reload}>
                Reintentar
              </button>
            </div>
          ) : (
            <ol className="trend-list">
              {filteredWorldItems.map((it, i) => (
                <li key={it.title} className="trend-row">
                  <span className="trend-rank">{i + 1}</span>
                  <div className="trend-main">
                    <p className="trend-title">
                      <strong>{titleCase(it.title)}</strong>
                    </p>
                    <p className="trend-why">
                      {it.news?.[0] ? (
                        <>
                          <a href={it.news[0].url} target="_blank" rel="noreferrer">
                            {it.news[0].title}
                          </a>
                          <span> · {it.news[0].source}</span>
                        </>
                      ) : (
                        <a href={it.url} target="_blank" rel="noreferrer">
                          Ver noticias mundiales
                        </a>
                      )}
                      <span> · {it.started ? `desde hace ${timeAgo(it.started).replace(/^hace /, '')}` : 'últimas horas'}</span>
                    </p>
                  </div>
                  <div className="trend-side">
                    {it.traffic != null && (
                      <>
                        <span className="trend-searches">{searchesLabel(it.traffic)}</span>
                        <span className="trend-searches-label">búsquedas</span>
                      </>
                    )}
                    {onAnalyze && (
                      <span className="trend-actions">
                        <button type="button" className="icon-btn" onClick={() => onAnalyze(it.title)} title="Analizar a fondo">
                          <Icon name="target" size={15} />
                        </button>
                      </span>
                    )}
                  </div>
                </li>
              ))}
            </ol>
          )}
        </section>
      )}

      {reportOpen && (
        <ReportModal
          contextLabel={`Estado · ${STATE_BY_CODE[code].name}`}
          liveData={stateReportData}
          onClose={() => setReportOpen(false)}
        />
      )}
    </div>
  )
}
