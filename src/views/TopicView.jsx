import { useEffect, useMemo, useState } from 'react'
import CategoryBadge from '../components/CategoryBadge.jsx'
import ColumnChart from '../components/ColumnChart.jsx'
import CountrySelect from '../components/CountrySelect.jsx'
import DemographicsCard, { PROFILE_HEADER, profileRows } from '../components/DemographicsCard.jsx'
import ExportButtons from '../components/ExportButtons.jsx'
import Icon, { SourceIcon } from '../components/Icon.jsx'
import LifecycleCard, { lifecycleRows } from '../components/LifecycleCard.jsx'
import PageHeader, { PeriodSelect } from '../components/PageHeader.jsx'
import RankList from '../components/RankList.jsx'
import SaveQueryButton from '../components/SaveQueryButton.jsx'
import SourceCard from '../components/SourceCard.jsx'
import TopicDfsCard from '../components/TopicDfsCard.jsx'
import TrendChart from '../components/TrendChart.jsx'
import { Segmented } from '../components/ui.jsx'
import useAsync from '../hooks/useAsync.js'
import { analyzeSeries } from '../lib/analysis.js'
import { categoryLabel } from '../lib/categories.js'
import { topicCategory, useCategoryOverrides } from '../api/categoryApi.js'
import { fetchComparison, pointDate } from '../api/compare.js'
import { fetchKeywordsVolume, fetchLocalDiscover } from '../api/dataforseo.js'
import { regionFor } from '../utils/geo/countries.js'
import { mentions } from '../lib/crossref.js'
import { today } from '../utils/dates.js'
import { estimateProfile } from '../lib/demographics.js'
import { fmtDate, fmtInt, fmtPct } from '../utils/format.js'
import { hashtagLinks, toHashtag } from '../lib/hashtags.js'
import { lifecycle } from '../lib/lifecycle.js'
import { periodInfo } from '../utils/periods.js'
import { fetchTopStories, searchNews, searchNewsQuery } from '../lib/sources/googleNews.js'
import { fetchTrendingResilient } from '../lib/sources/googleTrends.js'
import { SOURCES } from '../lib/sources/index.js'
import { expandQuery, summarize } from '../lib/suggest.js'
import { timeAgo } from '../utils/time.js'
import { registerQuery } from '../api/usage.js'
import { fileSlug } from '../features/reports/xlsx.js'

const EXAMPLES = ['GTA 6', 'Bad Bunny', 'Mundial 2026', 'Checo Pérez', 'iPhone 18']
const TOPIC_SOURCES = ['google', 'suggest', 'news', 'social']

function SearchHero({ initial, onSubmit, compact, region }) {
  const [value, setValue] = useState(initial ?? '')
  useEffect(() => setValue(initial ?? ''), [initial])
  return (
    <div className={`hero${compact ? ' hero-compact' : ''}`}>
      {!compact && (
        <>
          <h2>¿Qué tema quieres analizar?</h2>
          <div className="hero-sources">
            {TOPIC_SOURCES.map((id) => (
              <SourceIcon key={id} id={id} size={30} />
            ))}
            <span>Buscamos en Google Trends, Búsquedas, Noticias y Redes {region.world ? 'globales' : `de ${region.label}`}</span>
          </div>
        </>
      )}
      <form
        className="hero-form"
        onSubmit={(e) => {
          e.preventDefault()
          if (value.trim()) onSubmit(value.trim())
        }}
      >
        <Icon name="search" size={20} />
        <input value={value} onChange={(e) => setValue(e.target.value)} placeholder="GTA 6, Bad Bunny, Mundial 2026…" aria-label="Tema" />
        <button className="btn btn-primary" type="submit">
          Analizar
        </button>
      </form>
      <div className="examples">
        {EXAMPLES.map((t) => (
          <button key={t} className="chip" type="button" onClick={() => onSubmit(t)}>
            {t}
          </button>
        ))}
      </div>
    </div>
  )
}

function Kpi({ id, icon, label, value, sub, loading }) {
  return (
    <div className="kpi">
      <SourceIcon id={id} path={icon} size={30} />
      <div>
        <div className="kpi-label">{label}</div>
        <div className="kpi-value">{loading ? <span className="kpi-loading" /> : value}</div>
        {sub && !loading && <div className="kpi-sub">{sub}</div>}
      </div>
    </div>
  )
}

function NowPills({ checks }) {
  if (checks.some((c) => c.loading)) return null
  const hits = checks.filter((c) => c.hit)
  if (!hits.length) return null
  return (
    <span className="now-badge" title={hits.map((c) => `${SOURCES[c.id].name}: ${c.match}`).join(' · ')}>
      <Icon name="trending" size={13} /> En tendencia en {hits.map((c) => SOURCES[c.id].short).join(', ')}
    </span>
  )
}

// Cuenta notas por hora (hoy: últimas 24 h) o por día (semana/mes), en hora local.
function activityBuckets(items, period, days) {
  const localDay = (d) => d.toLocaleDateString('en-CA') // AAAA-MM-DD en hora local
  const count = (keys, keyOf) => {
    const counts = new Map(keys.map((k) => [k, 0]))
    for (const it of items) {
      const k = keyOf(it.published)
      if (counts.has(k)) counts.set(k, counts.get(k) + 1)
    }
    return counts
  }
  if (period === 'dia') {
    const hours = Array.from({ length: 24 }, (_, i) => new Date(Date.now() - (23 - i) * 3600000))
    const keyOf = (d) => `${localDay(d)} ${d.getHours()}`
    const counts = count(hours.map(keyOf), keyOf)
    return hours.map((h) => ({ label: `${h.getHours()}h`, full: h.toLocaleString('es-MX', { weekday: 'short', hour: 'numeric' }), value: counts.get(keyOf(h)) }))
  }
  const list = Array.from({ length: days }, (_, i) => localDay(new Date(Date.now() - (days - 1 - i) * 86400000)))
  const counts = count(list, localDay)
  return list.map((d) => ({
    label: days <= 7 ? new Date(`${d}T12:00:00`).toLocaleDateString('es-MX', { weekday: 'short' }) : String(Number(d.slice(8))),
    full: fmtDate(d),
    value: counts.get(d),
  }))
}

function countBy(items, key) {
  const counts = new Map()
  for (const i of items) counts.set(i[key], (counts.get(i[key]) ?? 0) + 1)
  return [...counts.entries()].sort((a, b) => b[1] - a[1])
}

function TopicResults({ topic, period, country = 'MX', onAnalyze, canEditCategories, onCompare }) {
  const overrides = useCategoryOverrides()
  const p = periodInfo(period)
  const region = useMemo(() => regionFor(country), [country])
  const isMexico = region.id === 'MX'
  const [progress, setProgress] = useState(0)

  // Interés en el tiempo de los últimos 90 días vía Google Trends (sustituye a Wikipedia).
  const trends = useAsync(
    async (signal) => {
      const data = await fetchComparison({ terms: [topic], period: '90d', geo: country, bg: true }, signal)
      const pts = (data?.timeline ?? []).filter((pt) => !pt.partial)
      const dates = pts.map((pt) => pointDate(pt.at, data.step))
      const values = pts.map((pt) => pt.values[0] ?? 0)
      const hasData = values.some((v) => v > 0)
      return {
        dates,
        values,
        average: data?.averages?.[0] ?? null,
        hasData,
        analysis: hasData ? analyzeSeries(dates, values, { minValue: 5 }) : null,
        lifecycle: hasData ? lifecycle(dates, values, { minValue: 5 }) : null,
        updated: data?.updatedAt ? new Date(data.updatedAt) : new Date(),
      }
    },
    [topic, country],
  )

  const searches = useAsync(
    async (signal) => {
      setProgress(0)
      const probes = await expandQuery(topic, region, { signal, onProgress: (d, t) => setProgress(d / t) })
      return { probes, ...summarize(topic, probes), updated: new Date() }
    },
    [topic, country],
  )
  const [chartUnit, setChartUnit] = useState('volume') // 'volume' | 'index'
  const normKey = (s) =>
    String(s ?? '')
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .toLowerCase()
      .replace(/\s+/g, ' ')
      .trim()

  const relatedTexts = useMemo(() => (searches.data?.ranking ?? []).slice(0, 30).map((r) => r.text), [searches.data])
  const relatedKey = relatedTexts.join('|')
  const volumes = useAsync(
    async (signal) => {
      if (!isMexico) return null
      const keywords = [topic, ...relatedTexts]
      return fetchKeywordsVolume({ keywords }, signal).catch(() => null)
    },
    [topic, isMexico, relatedKey],
    { enabled: Boolean(topic && isMexico && (searches.data || searches.error)) },
  )
  const volByText = useMemo(() => {
    const map = new Map()
    for (const item of volumes.data?.items ?? []) {
      const k1 = normKey(item.title)
      const k2 = normKey(item.keyword)
      const vol = Number(item.searchVolume ?? 0)
      if (k1) map.set(k1, vol)
      if (k2 && !map.has(k2)) map.set(k2, vol)
    }
    return map
  }, [volumes.data])
  const topicVolume = volByText.get(normKey(topic)) ?? 0
  const hasRealVolume = topicVolume > 0
  const showVolumeSeries = hasRealVolume && chartUnit === 'volume'

  // Histórico con mayor volumen real de búsqueda (Google Ads / DataForSEO)
  const discover = useAsync(
    async (signal) => {
      if (!isMexico) return null
      return fetchLocalDiscover({ seeds: [topic], limit: 30 }, signal)
    },
    [topic, isMexico],
    { enabled: Boolean(topic && isMexico) },
  )
  const topHistorical = useMemo(
    () => (discover.data?.items ?? []).filter((it) => (it.searchVolume ?? 0) > 0).slice(0, 30),
    [discover.data],
  )

  const news = useAsync((signal) => searchNews(topic, period, signal, region), [topic, period, country])
  const social = useAsync(
    (signal) => searchNewsQuery(`"${topic}" (TikTok OR Instagram OR viral OR tendencia OR trend)`, period, signal, region),
    [topic, period, country],
  )

  // Listas "del momento" para saber si el tema está en tendencia ahora mismo
  const gNow = useAsync((signal) => fetchTrendingResilient(region, signal), [country])
  const nNow = useAsync((signal) => fetchTopStories(signal, region), [country])

  const find = (state, getTitle) => state.data?.items.map(getTitle).find((t) => mentions(topic, t))
  const checks = [
    { id: 'google', loading: gNow.loading && !gNow.data, match: find(gNow, (i) => i.title) },
    { id: 'news', loading: nNow.loading && !nNow.data, match: find(nNow, (i) => i.title) },
  ].map((c) => ({ ...c, hit: Boolean(c.match) }))

  const tr = trends.data
  const n = p.days

  const newsItems = useMemo(() => news.data?.items ?? [], [news.data])
  const newsActivity = useMemo(() => activityBuckets(newsItems, period, n), [newsItems, period, n])
  const outlets = useMemo(() => countBy(newsItems, 'outlet'), [newsItems])
  const socialItems = useMemo(() => social.data?.items ?? [], [social.data])

  const category = topicCategory(topic, newsItems[0]?.title, overrides)
  const hashtag = toHashtag(topic)
  const profile = isMexico ? estimateProfile({ category: category.category }) : null

  const excel = () => ({
    filename: `tema-${fileSlug(topic)}-${fileSlug(region.label)}-${today()}.xlsx`,
    sheets: [
      {
        name: 'Resumen',
        header: ['Indicador', 'Valor', 'Detalle'],
        rows: [
          ['Tema', topic, ''],
          ['País / Ámbito', region.label, ''],
          ['Periodo', p.label, ''],
          ['Categoría', categoryLabel(category.category), category.manual ? 'Corregida a mano' : category.matched.join(', ')],
          ['Hashtag', hashtag, ''],
          ['Generado', new Date().toLocaleString('es-MX'), ''],
          ...checks.map((c) => [`En tendencia ahora en ${SOURCES[c.id].name}`, c.loading ? 'Consultando' : c.hit ? 'Sí' : 'No', c.match ?? '']),
          ['Interés promedio en Google Trends (90d)', tr?.average ?? null, 'Índice relativo 0-100'],
          ['Búsquedas relacionadas en Google', searches.data?.ranking.length ?? null, `Autocompletado de Google (${region.label})`],
          ['Notas en medios', newsItems.length, `${outlets.length} medios distintos${news.data?.capped ? ' (100+)' : ''}`],
          ['Menciones virales en redes', socialItems.length, 'TikTok, Instagram, X y Facebook (vía medios)'],
        ],
      },
      ...(profile ? [{ name: 'Perfil estimado', header: ['Edad · ESTIMADO (INEGI ENDUTIH)', ...PROFILE_HEADER.slice(1)], rows: profileRows(profile) }] : []),
      { name: 'Ciclo de vida', header: ['Etapa', 'Valor', 'Detalle'], rows: lifecycleRows(tr?.lifecycle) },
      {
        name: 'Google Trends (90 días)',
        header: ['Fecha', 'Interés (0-100)', 'Pico'],
        rows: (tr?.dates ?? []).map((d, i) => [d, tr.values[i], tr.analysis?.spikes.some((s) => s.date === d) ? 'Sí' : '']),
      },
      {
        name: 'Qué busca la gente',
        header: ['Búsqueda', 'Volumen mensual', 'Puntaje'],
        rows: (searches.data?.ranking ?? []).map((r) => [r.text, volByText.get(normKey(r.text)) ?? null, r.score]),
      },
      ...(topHistorical.length
        ? [
            {
              name: 'Mayor volumen histórico',
              header: ['Búsqueda', 'Volumen mensual (Google Ads)', 'Competencia'],
              rows: topHistorical.map((it) => [it.keyword || it.title, it.searchVolume, it.competition ?? '']),
            },
          ]
        : []),
      { name: 'Notas en medios', header: ['Titular', 'Medio', 'Publicada', 'Enlace'], rows: newsItems.map((i) => [i.title, i.outlet, i.published?.toLocaleString('es-MX') ?? '', i.url]) },
      { name: 'Medios', header: ['Medio', 'Notas'], rows: outlets },
      { name: 'Redes sociales', header: ['Titular', 'Medio', 'Publicada', 'Enlace'], rows: socialItems.map((i) => [i.title, i.outlet, i.published?.toLocaleString('es-MX') ?? '', i.url]) },
    ],
  })

  return (
    <>
      <div className="topic-head">
        <div className="topic-title">
          <h2>{topic}</h2>
          <span className="topic-tags">
            <CategoryBadge title={topic} info={category} canEdit={canEditCategories} />
            {hashtag && (
              <a className="hashtag" href={hashtagLinks(hashtag)[0].url} target="_blank" rel="noreferrer" title={`Buscar ${hashtag} en X`}>
                {hashtag}
              </a>
            )}
          </span>
        </div>
        <div className="topic-actions">
          <NowPills checks={checks} />
          {onCompare && (
            <button type="button" className="btn btn-sm no-print" onClick={() => onCompare(topic)} title="Interés por región y ciudad (Google Trends)">
              <Icon name="pin" size={14} /> <span className="hide-sm">{isMexico ? 'Por estado y ciudad' : 'Por región'}</span>
            </button>
          )}
          <ExportButtons excel={excel} report={{ title: `Análisis de tema: ${topic}`, subtitle: `Periodo: ${p.label} · ${region.label}` }} />
        </div>
      </div>

      <div className="kpis">
        <Kpi
          id="google"
          label={hasRealVolume ? 'Búsquedas mensuales (Google)' : 'Google Trends · 90 días'}
          loading={!trends.data && !trends.error}
          value={hasRealVolume ? `${fmtInt(topicVolume)} /mes` : tr?.hasData && tr.average != null ? `${fmtInt(tr.average)} / 100` : '—'}
          sub={
            hasRealVolume
              ? `~${fmtInt(Math.round(topicVolume / 30))} /día · índice ${fmtInt(tr?.average)}/100`
              : tr?.hasData
                ? 'interés promedio relativo'
                : 'Sin volumen suficiente'
          }
        />
        <Kpi id="suggest" label="Búsquedas relacionadas" loading={!searches.data && !searches.error} value={fmtInt(searches.data?.ranking.length)} sub={`en Google ${region.label} (actual)`} />
        <Kpi
          id="news"
          label={`Notas en medios · ${p.label.toLowerCase()}`}
          loading={!news.data && !news.error}
          value={news.data ? `${fmtInt(newsItems.length)}${news.data.capped ? '+' : ''}` : '—'}
          sub={news.data ? `de ${fmtInt(outlets.length)} medios distintos` : ''}
        />
        <Kpi
          id="social"
          label={`Eco en redes · ${p.label.toLowerCase()}`}
          loading={!social.data && !social.error}
          value={social.data ? fmtInt(socialItems.length) : '—'}
          sub="menciones virales reportadas"
        />
      </div>

      <LifecycleCard lc={tr?.lifecycle} subtitleLabel={`Interés diario de “${topic}” en Google Trends (${region.label}) · últimos 90 días`} loading={!trends.data && !trends.error} />

      {profile && <DemographicsCard profile={profile} title="Perfil estimado de quien busca el tema" />}

      <div className="card-grid">
        <SourceCard
          id="google"
          span={2}
          title="Interés en el tiempo"
          subtitle={
            showVolumeSeries
              ? `Google Trends + DataForSEO · ${region.label} · búsquedas diarias estimadas (base: ${fmtInt(topicVolume)} /mes) · sombreado: ${p.text}`
              : `Google Trends · ${region.label} · 90 días (índice 0–100) · sombreado: ${p.text}`
          }
          state={trends}
          updated={tr?.updated}
        >
          {!tr?.hasData ? (
            <p className="empty">Google Trends no reportó volumen suficiente para “{topic}” en {region.label} durante los últimos 90 días.</p>
          ) : (
            <>
              {hasRealVolume && (
                <div style={{ display: 'flex', justifyContent: 'flex-end', marginBottom: 8 }}>
                  <Segmented
                    options={[
                      { value: 'volume', label: 'Búsquedas est.' },
                      { value: 'index', label: 'Índice (0–100)' },
                    ]}
                    value={chartUnit}
                    onChange={setChartUnit}
                  />
                </div>
              )}
              {(() => {
                const totalIdx = tr.values.reduce((acc, v) => acc + (v ?? 0), 0)
                const total90d = topicVolume * 3
                const chartRows = tr.dates.map((date, i) => ({
                  date,
                  v: showVolumeSeries && totalIdx > 0 ? Math.round(((tr.values[i] ?? 0) / totalIdx) * total90d) : tr.values[i],
                }))
                const peakVal = showVolumeSeries && totalIdx > 0 ? Math.round(((tr.analysis?.summary.max ?? 0) / totalIdx) * total90d) : tr.analysis?.summary.max
                return (
                  <>
                    <TrendChart
                      rows={chartRows}
                      series={[
                        {
                          key: 'v',
                          label: showVolumeSeries ? 'Búsquedas est. / día' : 'Interés (0-100)',
                          color: 'var(--src)',
                        },
                      ]}
                      markers={{ v: new Set(tr.analysis?.spikes.map((s) => s.date)) }}
                      highlightFrom={tr.dates[Math.max(0, tr.dates.length - n)]}
                      height={300}
                    />
                    <div className="chart-foot">
                      {hasRealVolume && (
                        <span>
                          Volumen real: <strong>{fmtInt(topicVolume)} búsquedas/mes</strong>
                        </span>
                      )}
                      <span>
                        <strong>{tr.analysis?.spikes.length ?? 0}</strong> picos detectados
                      </span>
                      <span>
                        Máximo <strong>{fmtInt(peakVal)}{showVolumeSeries ? ' búsquedas' : ''}</strong> el {fmtDate(tr.analysis?.summary.maxDate)}
                      </span>
                      {tr.analysis?.halfLife != null && (
                        <span>
                          El interés bajó a la mitad en <strong>{tr.analysis.halfLife} {tr.analysis.halfLife === 1 ? 'día' : 'días'}</strong>
                        </span>
                      )}
                    </div>
                  </>
                )
              })()}
            </>
          )}
        </SourceCard>

        <SourceCard
          id="suggest"
          title="Qué busca la gente (tiempo real)"
          subtitle={`Autocompletado de Google${
            volumes.data
              ? ' · ordenado por volumen mensual (Google Ads)'
              : volumes.loading
                ? ' · consultando volumen mensual…'
                : ''
          } · ${region.label}`}
          note={period === 'dia' ? null : 'Solo actual'}
          state={searches.data || searches.error ? searches : undefined}
          updated={searches.data?.updated}
        >
          {searches.data ? (
            <RankList
              limit={10}
              onAnalyze={onAnalyze}
              items={searches.data.ranking
                .slice(0, 30)
                .map((r) => {
                  const vol = volByText.get(normKey(r.text))
                  const hasVol = volumes.data != null && vol != null
                  return {
                    title: r.text,
                    score: r.score,
                    vol: hasVol ? vol : -1,
                    value: hasVol && vol > 0 ? vol : r.score,
                    valueLabel: hasVol ? (vol > 0 ? `${fmtInt(vol)} /mes` : '< 10 /mes') : undefined,
                  }
                })
                .sort((a, b) => (b.vol !== a.vol ? b.vol - a.vol : b.score - a.score))}
            />
          ) : (
            <div className="state">
              <div className="progress" style={{ width: '70%' }}>
                <div style={{ width: `${progress * 100}%` }} />
              </div>
              <span>Consultando Google… {Math.round(progress * 100)}%</span>
            </div>
          )}
        </SourceCard>

        {isMexico && (
          <SourceCard
            id="google"
            title="Mayor volumen histórico"
            subtitle="Google Ads (DataForSEO) · México · promedio mensual de búsquedas"
            state={discover}
            updated={discover.data?.updatedAt ? new Date(discover.data.updatedAt) : undefined}
          >
            {topHistorical.length ? (
              <RankList
                limit={10}
                onAnalyze={onAnalyze}
                items={topHistorical.map((it) => ({
                  title: it.keyword || it.title,
                  value: it.searchVolume,
                  valueLabel: `${fmtInt(it.searchVolume)} /mes`,
                }))}
              />
            ) : (
              <p className="empty">Sin búsquedas históricas con volumen reportado para “{topic}”.</p>
            )}
          </SourceCard>
        )}

        <SourceCard id="news" span={2} title="Cobertura en medios" subtitle={`Google Noticias · ${region.label} · ${p.text}`} state={news} updated={news.data?.updated}>
          {newsItems.length ? (
            <>
              <div className="split">
                <div>
                  <h4 className="sub-head">{period === 'dia' ? 'Notas por hora' : 'Notas por día'}</h4>
                  <ColumnChart color="var(--src)" unit="notas" data={newsActivity} />
                </div>
                <div>
                  <h4 className="sub-head">Medios que más lo cubren</h4>
                  <RankList limit={10} items={outlets.slice(0, 20).map(([outlet, count]) => ({ title: outlet, value: count, valueLabel: `${count} ${count === 1 ? 'nota' : 'notas'}` }))} />
                </div>
              </div>
              <h4 className="sub-head">Lo último</h4>
              <RankList
                limit={10}
                showBars={false}
                items={newsItems.slice(0, 30).map((i) => ({ key: i.url, title: i.title, href: i.url, meta: <span className="meta-item">{i.outlet} · {timeAgo(i.published)}</span> }))}
              />
            </>
          ) : (
            <p className="empty">Ningún medio en {region.label} ha publicado sobre esto {p.text}.</p>
          )}
        </SourceCard>

        <SourceCard
          id="social"
          title="Lo viral en redes"
          subtitle={`TikTok, Instagram, X y Facebook · ${region.label} · ${p.text}`}
          note="Vía medios"
          state={social}
          updated={social.data?.updated}
        >
          {socialItems.length ? (
            <RankList
              limit={10}
              showBars={false}
              items={socialItems.slice(0, 30).map((i) => ({ key: i.url, title: i.title, href: i.url, meta: <span className="meta-item">{i.outlet} · {timeAgo(i.published)}</span> }))}
            />
          ) : (
            <p className="empty">Sin menciones virales reportadas sobre esto {p.text} en {region.label}.</p>
          )}
        </SourceCard>
      </div>

      <TopicDfsCard topic={topic} country={country} />
    </>
  )
}

export default function TopicView({ topic, setTopic, period, setPeriod, country = 'MX', setCountry, canSave, canEditCategories, onCompare }) {
  const region = useMemo(() => regionFor(country), [country])
  return (
    <div className="page">
      <PageHeader title="Analizar un tema">
        <CountrySelect value={country} onChange={setCountry} allowWorld />
        <PeriodSelect period={period} setPeriod={setPeriod} />
        {canSave && topic && <SaveQueryButton kind="tema" params={{ topic, period }} />}
      </PageHeader>
      <SearchHero initial={topic} onSubmit={setTopic} compact={Boolean(topic)} region={region} />
      {topic && <TopicGate key={topic} topic={topic} period={period} country={country} onAnalyze={setTopic} canEditCategories={canEditCategories} onCompare={onCompare} />}
    </div>
  )
}

// Registra la consulta (límite diario) antes de pedir los datos del tema. Cambiar el periodo
// o el país no vuelve a contar: el mismo tema el mismo día cuenta una vez.
function TopicGate(props) {
  const usage = useAsync(() => registerQuery('tema', props.topic), [props.topic])
  if (usage.error) {
    return (
      <div className="card limit-card" role="alert">
        <Icon name="clock" size={22} />
        <p>{usage.error.message}</p>
      </div>
    )
  }
  if (!usage.data) return null
  return <TopicResults {...props} />
}
