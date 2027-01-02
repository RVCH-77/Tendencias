import { useEffect, useMemo, useState } from 'react'
import CountryRegionsCard from '../components/CountryRegionsCard.jsx'
import CountrySelect from '../components/CountrySelect.jsx'
import ExportButtons from '../components/ExportButtons.jsx'
import HashtagsCard from '../components/HashtagsCard.jsx'
import Icon from '../components/Icon.jsx'
import MomentumCard from '../components/MomentumCard.jsx'
import PageHeader, { PeriodSelect } from '../components/PageHeader.jsx'
import RankList from '../components/RankList.jsx'
import ShoppingCard from '../components/ShoppingCard.jsx'
import SourceCard from '../components/SourceCard.jsx'
import SpotifyEmbed, { PODCAST_CHARTS, SpotifyPodcastCharts } from '../components/SpotifyEmbed.jsx'
import TrendSummary from '../components/TrendSummary.jsx'
import ViralCard from '../components/ViralCard.jsx'
import WorldMap, { COUNTRY_BY_CODE } from '../components/WorldMap.jsx'
import { Segmented } from '../components/ui.jsx'
import useAsync from '../hooks/useAsync.js'
import useSettled from '../hooks/useSettled.js'
import { categoryLabel } from '../lib/categories.js'
import { topicCategory, useCategoryOverrides } from '../api/categoryApi.js'
import { fetchComparison } from '../api/compare.js'
import { regionFor } from '../utils/geo/countries.js'
import { findOverlaps, mentions } from '../lib/crossref.js'
import { fmtCompact, searchesLabel, titleCase } from '../utils/format.js'
import { MOMENTUM } from '../lib/momentum.js'
import { periodInfo } from '../utils/periods.js'
import { fetchShopping } from '../lib/shopping.js'
import { normalize } from '../lib/suggest.js'
import { SOURCES } from '../lib/sources/index.js'
import { fetchTopPodcasts, fetchTopSongs } from '../lib/sources/apple.js'
import { fetchHeadlines, fetchNewsForPeriod } from '../lib/sources/googleNews.js'
import { fetchTrendingResilient, topicFromHeadline } from '../lib/sources/googleTrends.js'
import { fetchViral, NETWORKS } from '../lib/sources/socialNews.js'
import { fetchMostPopular, youtubeEnabled } from '../lib/sources/youtube.js'
import { STATE_BY_CODE } from '../utils/geo/states.js'
import { topicKey } from '../lib/trendKeys.js'
import { buildSummary, STATUS } from '../lib/summary.js'
import { timeAgo } from '../utils/time.js'
import { fetchMovers } from '../api/trendHistory.js'
import { fileSlug } from '../features/reports/xlsx.js'

const TOP = 30 // cada fuente conserva hasta el Top 30 de elementos
const INITIAL_SHOWN = 10 // filas visibles antes de pulsar "Ver más"

// `fixed`: no se recorta (la hora siempre se lee completa; el titular es el que cede espacio).
function Meta({ children, fixed }) {
  return <span className={`meta-item${fixed ? ' meta-fixed' : ''}`}>{children}</span>
}

function Section({ icon, title, children }) {
  return (
    <section className="pulse-section">
      <h2 className="section-title">
        <Icon name={icon} size={18} /> {title}
      </h2>
      <div className="card-grid">{children}</div>
    </section>
  )
}

// Titulares como lista: medio y antigüedad debajo.
const headlineItems = (items) =>
  items.slice(0, TOP).map((it) => ({
    key: it.url,
    title: it.title,
    href: it.url,
    meta: (
      <>
        <Meta>{it.outlet}</Meta>
        <Meta fixed>{timeAgo(it.published)}</Meta>
      </>
    ),
  }))

// Lista de Apple (canciones o podcasts): solo orden de ranking, con portada.
const appleItems = (state) =>
  (state.data?.items ?? []).slice(0, TOP).map((it) => ({
    key: it.url,
    title: it.title,
    href: it.url,
    thumb: it.thumbnail,
    meta: (
      <>
        <Meta>{it.artist}</Meta>
        {it.genre && <Meta>{it.genre}</Meta>}
      </>
    ),
  }))

const NEWS_TITLE = { dia: 'Noticias de hoy', semana: 'Noticias de la semana', mes: 'Noticias del mes' }
const SUMMARY_TITLE = { dia: 'Principales tendencias de hoy', semana: 'Principales tendencias de la semana', mes: 'Principales tendencias del mes' }
const SCOPE_OPTIONS = [
  { value: 'MX', label: '🇲🇽 México' },
  { value: '', label: '🌐 Mundial' },
]

export default function PulseView({
  period,
  setPeriod,
  onAnalyze,
  onOpenState,
  onReportDataChange,
  country: appCountry,
  setCountry: setAppCountry,
  selectedState,
  onSelectState,
  belowMapSlot,
}) {
  const [localScope, setLocalScope] = useState('MX')
  const scope = appCountry !== undefined ? appCountry : localScope
  const setScope = setAppCountry ?? setLocalScope

  const [pulseTopicSel, setPulseTopicSel] = useState('')
  const [showWorldMap, setShowWorldMap] = useState(false)
  const [pulseCountry, setPulseCountry] = useState(null)

  const region = useMemo(() => regionFor(scope), [scope])
  const isWorld = region.world
  const isMexico = region.id === 'MX'
  const p = periodInfo(period)
  const isToday = period === 'dia'
  // Fuentes que no permiten elegir periodo: se avisa con una etiqueta en su tarjeta.
  const onlyNow = isToday ? null : 'Solo actual'

  const [podcastChart, setPodcastChart] = useState(PODCAST_CHARTS[0].value)

  // Todas las fuentes activas reaccionan al país seleccionado (`scope` / `region`).
  const google = useAsync((signal) => fetchTrendingResilient(region, signal), [scope])
  const shopping = useAsync((signal) => fetchShopping(signal, region), [scope])
  const news = useAsync((signal) => fetchNewsForPeriod(period, signal, region), [period, scope])
  const viral = useAsync((signal) => Promise.all(NETWORKS.map((n) => fetchViral(n, period, signal, isMexico ? null : region))), [period, scope])
  const songs = useAsync((signal) => fetchTopSongs(signal, region.apple), [scope])
  const podcasts = useAsync((signal) => fetchTopPodcasts(signal, region.apple), [scope])
  const youtube = useAsync((signal) => fetchMostPopular({ id: region.youtube }, signal), [region.youtube], { enabled: youtubeEnabled })
  const movers = useAsync((signal) => fetchMovers(period, signal), [period], { enabled: isMexico })
  const all = [google, shopping, news, viral, songs, podcasts, youtube, ...(isMexico ? [movers] : [])]
  const overrides = useCategoryOverrides()

  // Google Trends reales (sin titulares de respaldo de Google Noticias). En México se enriquecen
  // con las tendencias activas en los 32 estados (`movers`), que sí traen tráfico y presencia estatal.
  const realGoogleItems = useMemo(() => {
    const raw = (google.data?.items ?? []).filter((it) => !it.fromNews).map((it) => ({ ...it }))
    if (!isMexico || !movers.data?.topics?.length) return raw

    const byKey = new Map()
    for (const it of raw) {
      const k = topicKey(it.title)
      if (k && !byKey.has(k)) byKey.set(k, it)
    }

    const activeMovers = [...movers.data.topics]
      .filter((t) => (t.recent ?? 0) > 0)
      .sort((a, b) => (b.traffic ?? 0) - (a.traffic ?? 0) || (b.states?.length ?? 0) - (a.states?.length ?? 0))

    const out = [...raw]
    for (const t of activeMovers) {
      const k = topicKey(t.title)
      if (!k) continue
      const existing = byKey.get(k)
      const stCount = t.states?.length ?? 0
      if (existing) {
        if (!existing.statesCount && stCount > 0) existing.statesCount = stCount
        if ((t.traffic ?? 0) > (existing.traffic ?? 0)) existing.traffic = t.traffic
        if (!existing.news?.length && t.news) existing.news = [t.news]
        continue
      }
      const item = {
        title: t.title,
        traffic: t.traffic > 0 ? t.traffic : null,
        statesCount: stCount,
        started: null,
        news: t.news ? [t.news] : [],
        url: `https://www.google.com/search?q=${encodeURIComponent(t.title)}&tbm=nws`,
        fromHistory: true,
      }
      byKey.set(k, item)
      out.push(item)
    }
    return out
  }, [google.data, movers.data, isMexico])

  // Listas de todas las fuentes (textos, o { exact } para nombres que solo cuentan completos).
  const lists = useMemo(() => {
    const metaTitles = []
    const socialTitles = []
    ;(viral.data ?? []).forEach((v, idx) => {
      const id = NETWORKS[idx]?.id
      const titles = (v?.items ?? []).slice(0, TOP).map((i) => i.title)
      if (id === 'facebook' || id === 'instagram') metaTitles.push(...titles)
      else socialTitles.push(...titles)
    })
    return {
      google: realGoogleItems.map((i) => i.title),
      suggest: shopping.data?.products.slice(0, 25).map((g) => ({ exact: g.label })) ?? [],
      news: news.data?.items.map((i) => i.title) ?? [],
      meta: metaTitles,
      social: socialTitles,
      // De Apple solo cuentan los nombres completos de artistas y podcasts.
      apple: [
        ...(songs.data?.items.flatMap((i) => i.artist.split(/\s*(?:,|&|\sy\s|\sx\s|feat\.?)\s*/i)) ?? []),
        ...(podcasts.data?.items.map((i) => i.title) ?? []),
      ].map((name) => ({ exact: name })),
      youtube: youtube.data?.items.map((i) => i.title) ?? [],
    }
  }, [realGoogleItems, shopping.data, news.data, viral.data, songs.data, podcasts.data, youtube.data])
  // Coincidencias por palabras entre fuentes independientes (Meta y redes vienen de medios, así que se excluyen aquí para no duplicar Noticias).
  const overlaps = useMemo(() => findOverlaps({ ...lists, social: [], meta: [] }), [lists])
  const strongOverlaps = useMemo(() => overlaps.filter((o) => o.word.includes(' ') || o.sources.length >= 3), [overlaps])
  const summary = useMemo(
    () =>
      buildSummary({
        lists,
        google: isToday || isMexico ? realGoogleItems : [],
        extra: strongOverlaps.map((o) => o.word),
        newsTitles: (news.data?.items ?? []).slice(0, 30).map((n) => topicFromHeadline(n.title)),
        period,
        days: p.days,
        limit: 30,
      }),
    [lists, strongOverlaps, realGoogleItems, news.data, isToday, isMexico, period, p.days],
  )

  // Evidencia concreta por tema y fuente para el panel desplegable de "Principales tendencias".
  const sourceMatches = useMemo(() => {
    const gItems = realGoogleItems
    const sProducts = shopping.data?.products?.slice(0, 25) ?? []
    const nItems = news.data?.items ?? []
    const songItems = songs.data?.items ?? []
    const podItems = podcasts.data?.items ?? []
    const ytItems = youtube.data?.items ?? []

    const metaItems = []
    const socialItems = []
    ;(viral.data ?? []).forEach((v, idx) => {
      const net = NETWORKS[idx]
      const target = net?.id === 'facebook' || net?.id === 'instagram' ? metaItems : socialItems
      for (const it of (v?.items ?? []).slice(0, TOP)) {
        target.push({ ...it, networkName: net?.name ?? 'Red social' })
      }
    })

    const out = {}
    for (const t of summary) {
      const topicNorm = normalize(t.topic)
      const bySource = {}

      const gHits = gItems
        .filter((it) => mentions(t.topic, it.title) || mentions(it.title, t.topic))
        .slice(0, 3)
        .map((it) => ({
          label: it.title,
          meta: [
            it.traffic > 0 ? `${searchesLabel(it.traffic)} ${period === 'dia' ? 'hoy' : period === 'semana' ? 'esta sem.' : 'este mes'}` : '',
            it.statesCount > 0 ? `${it.statesCount} estados` : '',
            it.news?.[0]?.title ?? '',
          ]
            .filter(Boolean)
            .join(' · '),
          url: it.news?.[0]?.url || it.url,
        }))
      if (gHits.length) bySource.google = gHits

      const nHits = nItems
        .filter((it) => mentions(t.topic, it.title))
        .slice(0, 3)
        .map((it) => ({
          label: it.title,
          meta: [it.outlet, it.published ? timeAgo(it.published) : ''].filter(Boolean).join(' · '),
          url: it.url,
        }))
      if (nHits.length) bySource.news = nHits

      const mHits = metaItems
        .filter((it) => mentions(t.topic, it.title))
        .slice(0, 3)
        .map((it) => ({
          label: it.title,
          meta: [it.networkName, it.outlet].filter(Boolean).join(' · '),
          url: it.url,
        }))
      if (mHits.length) bySource.meta = mHits

      const vHits = socialItems
        .filter((it) => mentions(t.topic, it.title))
        .slice(0, 3)
        .map((it) => ({
          label: it.title,
          meta: [it.networkName, it.outlet].filter(Boolean).join(' · '),
          url: it.url,
        }))
      if (vHits.length) bySource.social = vHits

      const sugHits = sProducts
        .filter((g) => normalize(g.label) === topicNorm)
        .slice(0, 3)
        .map((g) => ({
          label: g.label,
          meta: 'Producto en autocompletado',
        }))
      if (sugHits.length) bySource.suggest = sugHits

      const appleHits = [
        ...songItems
          .filter((it) =>
            it.artist
              .split(/\s*(?:,|&|\sy\s|\sx\s|feat\.?)\s*/i)
              .some((part) => normalize(part) === topicNorm),
          )
          .map((it) => ({ label: it.title, meta: `Canción · ${it.artist}`, url: it.url })),
        ...podItems
          .filter((it) => normalize(it.title) === topicNorm)
          .map((it) => ({ label: it.title, meta: `Podcast · ${it.artist}`, url: it.url })),
      ].slice(0, 3)
      if (appleHits.length) bySource.apple = appleHits

      const ytHits = ytItems
        .filter((it) => mentions(t.topic, it.title))
        .slice(0, 3)
        .map((it) => ({
          label: it.title,
          meta: it.channel || 'Video en tendencia',
          url: it.url,
        }))
      if (ytHits.length) bySource.youtube = ytHits

      out[t.topic] = bySource
    }
    return out
  }, [summary, realGoogleItems, shopping.data, news.data, viral.data, songs.data, podcasts.data, youtube.data, period])
  const others = []
  for (const o of strongOverlaps) {
    const inSummary = summary.some((t) => mentions(o.word, t.topic) || mentions(t.topic, o.word))
    const repeats = others.some((x) => o.word.split(' ').some((w) => x.word.split(' ').includes(w)))
    if (!inSummary && !repeats && others.length < 12) others.push(o)
  }

  // Aprovecha primero los titulares que ya vinieron en Google Trends o Google Noticias.
  const localHeadlines = useMemo(() => {
    const map = {}
    const gItems = realGoogleItems
    const nItems = news.data?.items ?? []
    for (const t of summary) {
      const gHit = gItems.find((g) => g.news?.[0] && (mentions(t.topic, g.title) || mentions(g.title, t.topic)))
      if (gHit?.news?.[0]) {
        map[t.topic] = { title: gHit.news[0].title, url: gHit.news[0].url, outlet: gHit.news[0].source, published: gHit.started }
        continue
      }
      const nHit = nItems.find((n) => mentions(t.topic, n.title))
      if (nHit) map[t.topic] = nHit
    }
    return map
  }, [summary, realGoogleItems, news.data])

  const missingTopicsKey = useSettled(
    summary
      .filter((t) => !localHeadlines[t.topic])
      .slice(0, 8)
      .map((t) => t.topic)
      .join('|'),
  )
  const fetchedHeadlines = useAsync(
    (signal) => fetchHeadlines(missingTopicsKey.split('|'), period, signal, region),
    [missingTopicsKey, period, scope],
    { enabled: Boolean(missingTopicsKey) },
  )
  const headlinesData = useMemo(() => ({ ...(fetchedHeadlines.data ?? {}), ...localHeadlines }), [fetchedHeadlines.data, localHeadlines])

  useEffect(() => {
    if (!onReportDataChange) return
    const enrichedSummary = summary.map((t) => {
      const cat = topicCategory(t.topic, headlinesData?.[t.topic]?.title, overrides)
      return {
        ...t,
        category: cat.category,
        categoryLabel: categoryLabel(cat.category),
      }
    })
    onReportDataChange({
      summary: enrichedSummary,
      headlines: headlinesData,
      movers: movers.data?.topics ?? [],
    })
  }, [onReportDataChange, summary, headlinesData, movers.data, overrides])

  // El "por qué" de cada búsqueda de Google Tendencias que no traiga nota embebida.
  const googleMissingKey = (google.data?.items ?? [])
    .slice(0, TOP)
    .filter((i) => !i.news?.[0])
    .slice(0, 8)
    .map((i) => i.title)
    .join('|')
  const googleWhy = useAsync((signal) => fetchHeadlines(googleMissingKey.split('|'), 'dia', signal, region), [googleMissingKey, scope], { enabled: Boolean(googleMissingKey) })
  const loadingAny = all.some((s) => s.loading)

  // Hashtags: los que aparecen en los textos de las fuentes y las tendencias escritas como hashtag.
  const hashtagTexts = useMemo(
    () => [
      ...(youtube.data?.items ?? []).map((i) => ({ text: i.title, source: 'youtube' })),
      ...(viral.data ?? []).flatMap((v) => v.items.map((i) => ({ text: i.title, source: 'social' }))),
      ...(news.data?.items ?? []).map((i) => ({ text: i.title, source: 'news' })),
    ],
    [youtube.data, viral.data, news.data],
  )
  const hashtagTopics = useMemo(() => [...summary.map((t) => t.topic), ...(google.data?.items ?? []).slice(0, TOP).map((i) => i.title)], [summary, google.data])

  // Mapa mundial interactivo en Pulso
  const mapVisible = isWorld || showWorldMap
  const pulseTopics = useMemo(() => {
    const list = []
    for (const g of google.data?.items ?? []) {
      if (g.title && !list.includes(g.title)) list.push(g.title)
    }
    for (const t of summary) {
      if (t.topic && !list.includes(t.topic)) list.push(t.topic)
    }
    return list.slice(0, 30)
  }, [summary, google.data])

  const activePulseTopic = (pulseTopics.includes(pulseTopicSel) ? pulseTopicSel : '') || pulseTopics[0] || ''

  const pulseGeo = useAsync(
    (signal) => (activePulseTopic ? fetchComparison({ terms: [activePulseTopic], geo: '', period: '7d', bg: true }, signal) : Promise.resolve(null)),
    [activePulseTopic, mapVisible],
    { enabled: Boolean(activePulseTopic) && mapVisible },
  )

  const pulseFills = useMemo(() => {
    if (!pulseGeo.data?.countries) return {}
    const fills = {}
    for (const c of pulseGeo.data.countries) {
      const val = c.values?.[0] ?? 0
      if (val > 0) {
        fills[c.code] = `color-mix(in srgb, var(--series-1) ${Math.round(32 + 68 * Math.sqrt(val / 100))}%, var(--map-none))`
      }
    }
    return fills
  }, [pulseGeo.data])

  const describePulseCountry = (code) => {
    const c = pulseGeo.data?.countries?.find((x) => x.code === code)
    const name = COUNTRY_BY_CODE[code]?.name ?? c?.name ?? code
    if (!c || !c.values?.[0]) return `${name}: sin datos suficientes`
    return `${name}: interés ${c.values[0]} de 100 para «${titleCase(activePulseTopic)}»`
  }

  const topPulseCountries = useMemo(() => {
    return (pulseGeo.data?.countries ?? []).filter((c) => (c.values?.[0] ?? 0) > 0).slice(0, 30)
  }, [pulseGeo.data])

  const activeRegionCountry = pulseCountry ?? (!isWorld && !isMexico ? scope : null)
  const titleText = isWorld ? 'Pulso Mundial' : `Pulso de ${region.label}`

  // Excel del panel (alcance 2.9): resumen, movimiento y cada lista activa.
  const excel = () => {
    const list = (name, header, rows) => ({ name, header, rows })
    const stamp = new Date().toLocaleDateString('en-CA')
    return {
      filename: `pulso-${fileSlug(region.label)}-${fileSlug(p.label)}-${stamp}.xlsx`,
      sheets: [
        list('Principales tendencias', ['#', 'Tema', 'Estado', 'Categoría', 'Fuentes', 'Detalle fuentes', 'Titular', 'Medio', 'Enlace'], summary.map((t, i) => {
          const h = headlinesData?.[t.topic]
          const detail = t.sources.map((s) => SOURCES[s]?.short ?? s).join(', ')
          return [i + 1, t.topic, STATUS[t.status].label, categoryLabel(topicCategory(t.topic, h?.title, overrides).category), t.sources.length, detail, h?.title ?? '', h?.outlet ?? '', h?.url ?? '']
        })),
        ...(isMexico
          ? [
              list('Movimiento', ['Grupo', 'Tema', 'Categoría', 'Estados-hora (actual)', 'Estados-hora (anterior)', 'Cambio', 'Estados', 'Principales estados'], (movers.data?.topics ?? []).map((t) => [
                MOMENTUM[t.status].label, t.title, categoryLabel(overrides[t.key] ?? t.category), t.recent, t.prev, t.change, t.states.length, t.states.slice(0, 8).map((s) => STATE_BY_CODE[s.code]?.name ?? s.code).join(', '),
              ])),
            ]
          : []),
        list('Google (lo más buscado)', ['#', 'Búsqueda', 'Tráfico aprox.', 'Por qué', 'Enlace'], (google.data?.items ?? []).map((it, i) => [i + 1, it.title, it.traffic, it.news?.[0]?.title ?? googleWhy.data?.[it.title]?.title ?? '', it.url])),
        list('Compras', ['#', 'Producto', 'Puntaje'], (shopping.data?.products ?? []).map((g, i) => [i + 1, g.label, g.score ?? null])),
        list('Noticias', ['#', 'Titular', 'Medio', 'Enlace'], (news.data?.items ?? []).map((it, i) => [i + 1, it.title, it.outlet, it.url])),
        list('Lo viral en redes', ['Red', 'Titular', 'Medio', 'Enlace'], (viral.data ?? []).flatMap((v, n) => v.items.map((it) => [NETWORKS[n].name, it.title, it.outlet ?? '', it.url]))),
        list('Apple Music', ['#', 'Canción', 'Artista'], (songs.data?.items ?? []).map((it, i) => [i + 1, it.title, it.artist])),
        list('Apple Podcasts', ['#', 'Podcast', 'Autor'], (podcasts.data?.items ?? []).map((it, i) => [i + 1, it.title, it.artist])),
      ],
    }
  }

  const pickCountryFromMap = (code) => {
    setShowWorldMap(true)
    setPulseCountry(code)
    setScope(code)
  }

  return (
    <div className="page">
      <PageHeader title={titleText}>
        <Segmented
          options={SCOPE_OPTIONS}
          value={isMexico ? 'MX' : ''}
          onChange={(v) => {
            setPulseCountry(null)
            setScope(v)
          }}
        />
        {!isMexico && (
          <CountrySelect
            value={scope}
            onChange={(c) => {
              setPulseCountry(c && c !== 'MX' ? c : null)
              setScope(c)
            }}
            allowWorld
            onlyInternational
          />
        )}
        {isMexico && (
          <button
            type="button"
            className={`btn btn-sm${showWorldMap ? ' is-active' : ''}`}
            onClick={() => setShowWorldMap(!showWorldMap)}
            title="Mostrar / ocultar mapa mundial"
          >
            <Icon name="map" size={14} /> {showWorldMap ? 'Ocultar mapa mundial' : 'Mapa mundial'}
          </button>
        )}
        <PeriodSelect period={period} setPeriod={setPeriod} />
        <ExportButtons excel={excel} report={{ title: titleText, subtitle: `Periodo: ${p.label}` }} />
        <button className="btn btn-sm" type="button" onClick={() => all.forEach((s) => s.reload())} aria-label="Actualizar" title="Actualizar">
          <Icon name="refresh" size={14} />
        </button>
      </PageHeader>

      <TrendSummary
        title={SUMMARY_TITLE[period]}
        topics={summary}
        headlines={headlinesData}
        sourceMatches={sourceMatches}
        country={isMexico ? 'MX' : (scope || 'MX')}
        period={period}
        others={others}
        loading={loadingAny}
        onAnalyze={onAnalyze}
        withVolume={isMexico}
        categoryInfo={(t) => topicCategory(t.topic, headlinesData?.[t.topic]?.title, overrides)}
      />

      {mapVisible && (
        <section className="card trends-map" style={{ marginBottom: '24px' }}>
          <div className="trends-col">
            <div className="block-head">
              <h2>Mapa Mundial de Interés</h2>
              <p>Elige cualquiera de las {pulseTopics.length} tendencias o haz clic en un país para adaptar sus estados y tarjetas.</p>
            </div>
            {pulseTopics.length > 0 && (
              <div style={{ display: 'flex', flexWrap: 'wrap', gap: '6px', marginBottom: '12px', maxHeight: 190, overflowY: 'auto', paddingRight: 4 }}>
                {pulseTopics.map((t) => (
                  <button
                    key={t}
                    type="button"
                    className={`chip${t === activePulseTopic ? ' is-active' : ''}`}
                    onClick={() => setPulseTopicSel(t)}
                  >
                    {titleCase(t)}
                  </button>
                ))}
              </div>
            )}
            {topPulseCountries.length > 0 && (
              <div style={{ marginTop: 'auto', paddingTop: '8px' }}>
                <strong>Países con mayor interés ({topPulseCountries.length}):</strong>
                <ol className="compare-states" style={{ marginTop: '8px', maxHeight: 220, overflowY: 'auto', paddingRight: 4 }}>
                  {topPulseCountries.map((c) => (
                    <li key={c.code} style={{ display: 'flex', justifyContent: 'space-between', padding: '3px 0' }}>
                      <button type="button" className="btn-link" onClick={() => pickCountryFromMap(c.code)}>
                        {c.name}
                      </button>
                      <strong>{c.values[0]} / 100</strong>
                    </li>
                  ))}
                </ol>
              </div>
            )}
          </div>

          <div className="map-col">
            <div className="block-head">
              <h2>
                {activePulseTopic ? <>¿Dónde se busca «{titleCase(activePulseTopic)}»?</> : 'Mapa de interés global'}
              </h2>
              <p>
                {pulseGeo.loading
                  ? 'Consultando interés geográfico en Google Trends…'
                  : pulseGeo.data?.countries?.length
                    ? 'Distribución de búsquedas en los últimos 7 días · Clic en un país para ver su Pulso y regiones'
                    : 'Sin datos geográficos suficientes'}
              </p>
            </div>

            <WorldMap
              fills={pulseFills}
              describe={(c) => `${describePulseCountry(c)} · Clic: ver Pulso y estados de este país`}
              selected={scope || pulseCountry}
              onSelect={pickCountryFromMap}
              label={activePulseTopic ? `Mapa mundial de ${activePulseTopic}` : 'Mapa Mundial'}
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
          </div>
        </section>
      )}

      {activeRegionCountry && (
        <div style={{ marginBottom: 24 }}>
          <CountryRegionsCard
            iso={activeRegionCountry}
            terms={activePulseTopic ? [activePulseTopic] : []}
            onClose={() => {
              setPulseCountry(null)
              if (!isMexico && !isWorld) setScope('')
            }}
          />
        </div>
      )}

      {isMexico && (
        <MomentumCard
          state={movers}
          period={period}
          onAnalyze={onAnalyze}
          overrides={overrides}
          selectedState={selectedState}
          onSelectState={onSelectState ?? onOpenState}
        />
      )}
      {isMexico && belowMapSlot}

      <Section icon="search" title="Lo que se busca">
        <SourceCard
          id="google"
          title={isWorld ? 'Lo más buscado en el mundo' : `Lo más buscado en ${region.label}`}
          subtitle={`Google Trends · ${region.label} · últimas horas`}
          note={isToday ? null : 'Solo últimas horas'}
          state={google}
          updated={google.data?.updated}
        >
          <RankList
            limit={15}
            onAnalyze={onAnalyze}
            items={(realGoogleItems.length ? realGoogleItems : (google.data?.items ?? [])).slice(0, TOP).map((it) => ({
              title: it.title,
              href: it.url,
              value: it.traffic ?? 0,
              valueLabel: it.traffic ? `${fmtCompact(it.traffic)}+` : '',
              meta: (
                <>
                  {it.started ? (
                    <Meta fixed>{timeAgo(it.started)}</Meta>
                  ) : it.statesCount > 0 ? (
                    <Meta fixed>{it.statesCount} estados</Meta>
                  ) : null}
                  {(it.news?.[0]?.title ?? googleWhy.data?.[it.title]?.title) && (
                    <Meta>{it.news?.[0]?.title ?? googleWhy.data?.[it.title]?.title}</Meta>
                  )}
                </>
              ),
            }))}
          />
        </SourceCard>

        <ShoppingCard shopping={shopping} note={onlyNow} onAnalyze={onAnalyze} region={region} />
      </Section>

      <Section icon="message" title="Redes sociales y noticias">
        <ViralCard state={viral} periodText={p.text} region={region} />

        <SourceCard
          id="news"
          title={NEWS_TITLE[period]}
          subtitle={isToday ? `Google Noticias · ${region.label} · portada` : `Google Noticias · ${region.label} · lo más relevante de ${p.text}`}
          state={news}
          updated={news.data?.updated}
        >
          <RankList limit={INITIAL_SHOWN} showBars={false} items={headlineItems(news.data?.items ?? [])} />
        </SourceCard>

        <HashtagsCard texts={hashtagTexts} topics={hashtagTopics} loading={loadingAny} onAnalyze={onAnalyze} />
      </Section>

      <Section icon="music" title="Música, podcasts y video">
        <SourceCard
          id="spotify"
          title="Canciones en Spotify"
          subtitle={
            isWorld
              ? 'Top 50 Global (diario)'
              : region.spotifyExact
                ? isToday || !isMexico
                  ? `Top 50 ${region.label} (diario)`
                  : `Top Songs ${region.label} (semanal)`
                : `Top 50 Global (${region.label})`
          }
          note={!region.spotifyExact ? 'Lista global' : period === 'mes' && isMexico ? 'Semanal' : null}
          noteTip={
            !region.spotifyExact
              ? `Spotify no publica una lista Top 50 pública para ${region.label}; se muestra el Top 50 Global.`
              : 'Spotify publica listas diarias y semanales; para el mes se muestra la semanal más reciente.'
          }
        >
          <SpotifyEmbed playlist={isToday ? region.spotifyDaily : region.spotifyWeekly} />
        </SourceCard>

        <SourceCard
          id="spotify"
          title="Podcasts en Spotify"
          subtitle={region.podcastExact ? `Listas oficiales de ${region.label}` : 'Listas oficiales globales (EE. UU.)'}
          note={onlyNow ?? (!region.podcastExact && !isWorld ? 'Lista global' : null)}
          href={`https://podcastcharts.byspotify.com/${region.podcastCountry}`}
          actions={<Segmented options={PODCAST_CHARTS} value={podcastChart} onChange={setPodcastChart} />}
        >
          <SpotifyPodcastCharts chart={podcastChart} country={region.podcastCountry} />
        </SourceCard>

        <SourceCard
          id="apple"
          title="Canciones en Apple Music"
          subtitle={isWorld ? 'Lo más escuchado (Global / EE. UU.)' : `Lo más escuchado en ${region.label}`}
          note={onlyNow}
          state={songs}
          updated={songs.data?.updated}
        >
          <RankList limit={INITIAL_SHOWN} showBars={false} items={appleItems(songs)} />
        </SourceCard>

        <SourceCard
          id="apple"
          title="Podcasts en Apple"
          subtitle={isWorld ? 'Lo más popular (Global / EE. UU.)' : `Lo más popular en ${region.label}`}
          note={onlyNow}
          state={podcasts}
          updated={podcasts.data?.updated}
        >
          <RankList limit={INITIAL_SHOWN} showBars={false} items={appleItems(podcasts)} />
        </SourceCard>

        {/* Sin llave de YouTube (VITE_YOUTUBE_API_KEY) la tarjeta no se muestra. */}
        {youtubeEnabled && (
          <SourceCard
            id="youtube"
            title="Videos populares"
            subtitle={`YouTube · ${isWorld ? 'Global (EE. UU.)' : region.label}`}
            note={onlyNow}
            state={youtube}
            updated={youtube.data?.updated}
          >
            <RankList
              limit={INITIAL_SHOWN}
              items={(youtube.data?.items ?? []).slice(0, TOP).map((it) => ({
                key: it.url,
                title: it.title,
                href: it.url,
                thumb: it.thumbnail,
                value: it.views,
                valueLabel: fmtCompact(it.views),
                meta: <Meta>{it.channel}</Meta>,
              }))}
            />
          </SourceCard>
        )}
      </Section>
    </div>
  )
}
