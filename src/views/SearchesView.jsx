import { useEffect, useMemo, useRef, useState } from 'react'
import CountrySelect from '../components/CountrySelect.jsx'
import Icon from '../components/Icon.jsx'
import MunicipalityExplorer from '../components/MunicipalityExplorer.jsx'
import PageHeader from '../components/PageHeader.jsx'
import RankList from '../components/RankList.jsx'
import SaveQueryButton from '../components/SaveQueryButton.jsx'
import SourceCard from '../components/SourceCard.jsx'
import { Segmented } from '../components/ui.jsx'
import { regionFor } from '../utils/geo/countries.js'
import { downloadCsv } from '../features/reports/csv.js'
import { fmtInt } from '../utils/format.js'
import useKeywordVolumes from '../hooks/useKeywordVolumes.js'
import { expandQuery, summarize } from '../lib/suggest.js'
import { registerQuery } from '../api/usage.js'

const GROUPS = ['Preguntas', 'Comparaciones', 'A–Z', 'Tema']
const EXAMPLES = ['GTA 6', 'Mundial 2026', 'iPhone 18', 'Bad Bunny']

function WordBars({ words }) {
  const max = Math.max(...words.map((w) => w.count), 1)
  return (
    <div className="bars">
      {words.map((w) => (
        <div className="bar-row" key={w.word} title={`"${w.word}" aparece en ${w.count} búsquedas`}>
          <span>{w.word}</span>
          <span className="bar-track">
            <span className="bar" style={{ width: `${(w.count / max) * 85}%` }} />
            <span className="bar-value">{w.count}</span>
          </span>
        </div>
      ))}
    </div>
  )
}

// `start`: búsqueda con la que arranca (al abrirla desde Mis consultas); se ejecuta sola.
export default function SearchesView({ start, country = 'MX', setCountry, canSave }) {
  const [query, setQuery] = useState(start ?? '')
  const [state, setState] = useState({ loading: false, progress: 0, error: null })
  const [result, setResult] = useState(null)
  const [group, setGroup] = useState('Preguntas')
  const ctrlRef = useRef(null)
  const region = useMemo(() => regionFor(country), [country])

  const run = async (q = query, targetCountry = country, { countUsage = true } = {}) => {
    if (!q.trim()) return
    const targetRegion = regionFor(targetCountry)
    ctrlRef.current?.abort()
    const ctrl = new AbortController()
    ctrlRef.current = ctrl
    setState({ loading: true, progress: 0, error: null })
    try {
      if (countUsage) await registerQuery('busqueda', q) // cuenta para el límite diario (lanza si ya llegó)
      const probes = await expandQuery(q, targetRegion, {
        signal: ctrl.signal,
        onProgress: (done, total) => setState((s) => ({ ...s, progress: done / total })),
      })
      setResult({ query: q.trim(), country: targetCountry, probes, ...summarize(q, probes), updated: new Date() })
      setState({ loading: false, progress: 1, error: null })
    } catch (e) {
      if (e.name === 'AbortError') return
      const offline = e.message.includes('Failed to fetch') || e.message.includes('JSON')
      setState({ loading: false, progress: 0, error: offline ? 'No se pudo conectar con el servidor. Revisa tu conexión e inténtalo de nuevo.' : e.message })
    }
  }

  useEffect(() => {
    if (start) run(start)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  const drillDown = (text) => {
    setQuery(text)
    run(text)
  }

  const handleCountryChange = (nextCountry) => {
    setCountry?.(nextCountry)
    if (result?.query) run(result.query, nextCountry, { countUsage: false })
  }

  const exportCsv = () =>
    downloadCsv(
      `busquedas_${result.query.replace(/\s+/g, '_')}_${(country || 'mundial').toLowerCase()}.csv`,
      ['grupo', 'consulta_sonda', 'posicion', 'sugerencia'],
      result.probes.flatMap((p) => p.suggestions.map((s, i) => [p.group, p.query, i + 1, s])),
    )

  const groupItems = result ? result.ranking.filter((r) => r.groups.has(group)) : []
  const top20 = useMemo(() => (result ? result.ranking.slice(0, 20) : []), [result])
  const top20Texts = useMemo(() => top20.map((r) => r.text), [top20])
  const vols = useKeywordVolumes(top20Texts, { enabled: result?.country === 'MX' })

  return (
    <div className="page">
      <PageHeader title="Qué busca la gente">
        <CountrySelect value={country} onChange={handleCountryChange} allowWorld />
        {canSave && result && <SaveQueryButton kind="busqueda" params={{ query: result.query }} />}
      </PageHeader>

      <section className={`hero searches-hero${result ? ' hero-compact' : ''}`}>
        {!result && (
          <>
            <h2>¿Qué busca la gente en {region.world ? 'el mundo' : region.label} sobre…?</h2>
          </>
        )}
        <form
          className="hero-form"
          onSubmit={(e) => {
            e.preventDefault()
            run()
          }}
        >
          <Icon name="search" size={20} />
          <input value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Ej. GTA 6" aria-label="Tema" enterKeyHint="search" />
          <button className="btn btn-primary" type="submit" disabled={state.loading || !query.trim()}>
            {state.loading ? `${Math.round(state.progress * 100)}%` : 'Buscar'}
          </button>
        </form>
        {state.loading && (
          <div className="searches-progress">
            <span>Revisando lo que se busca en Google ({region.label})…</span>
            <div className="progress" role="progressbar" aria-valuenow={Math.round(state.progress * 100)} aria-valuemin={0} aria-valuemax={100}>
              <div style={{ width: `${state.progress * 100}%` }} />
            </div>
          </div>
        )}
        {state.error && <p className="error">{state.error}</p>}
        {!result && !state.loading && (
          <div className="compare-examples">
            <div className="examples">
              {EXAMPLES.map((t) => (
                <button key={t} type="button" className="chip" onClick={() => drillDown(t)}>
                  {t}
                </button>
              ))}
            </div>
          </div>
        )}
      </section>

      {result && (
        <div className={`stack${state.loading ? ' is-loading' : ''}`}>
          <div className="kpis kpis-3">
            <div className="kpi kpi-plain">
              <div className="kpi-label">Búsquedas distintas</div>
              <div className="kpi-value">{fmtInt(result.ranking.length)}</div>
              <div className="kpi-sub">para “{result.query}”</div>
            </div>
            <div className="kpi kpi-plain">
              <div className="kpi-label">Palabra más frecuente</div>
              <div className="kpi-value">{result.words[0]?.word ?? '—'}</div>
              <div className="kpi-sub">{result.words[0] ? `en ${result.words[0].count} búsquedas` : ''}</div>
            </div>
            <div className="kpi kpi-plain">
              <div className="kpi-label">Preguntas encontradas</div>
              <div className="kpi-value">{fmtInt(result.ranking.filter((r) => r.groups.has('Preguntas')).length)}</div>
              <div className="kpi-sub">cuándo, cómo, cuánto…</div>
            </div>
          </div>

          <div className="card-grid card-grid-2">
            <SourceCard
              id="suggest"
              title="Lo más buscado"
              subtitle={`Google · ${region.label}`}
              updated={result.updated}
              actions={
                <button className="btn btn-sm" type="button" onClick={exportCsv}>
                  CSV
                </button>
              }
            >
              <RankList
                onAnalyze={drillDown}
                barHint={vols.ready ? 'Volumen mensual de búsquedas (Google Ads)' : 'Qué tan arriba y qué tan seguido aparece en las sugerencias de Google'}
                items={top20
                  .map((r) => {
                    const v = vols.get(r.text)
                    return { title: r.text, score: r.score, vol: vols.ready && v != null ? v : -1, value: vols.ready && v > 0 ? v : r.score, valueLabel: vols.label(r.text) }
                  })
                  .sort((a, b) => (b.vol !== a.vol ? b.vol - a.vol : b.score - a.score))}
              />
            </SourceCard>
            <SourceCard id="suggest" title="Palabras que acompañan al tema" subtitle="En cuántas búsquedas aparece cada una">
              <WordBars words={result.words.slice(0, 16)} />
            </SourceCard>
          </div>

          <SourceCard
            id="suggest"
            title="Por tipo de búsqueda"
            subtitle={`${groupItems.length} búsquedas`}
            actions={<Segmented label="" options={GROUPS.map((g) => ({ value: g, label: g }))} value={group} onChange={setGroup} />}
          >
            <div className="suggestion-list">
              {groupItems.map((r) => (
                <button key={r.text} className="chip" type="button" onClick={() => drillDown(r.text)}>
                  {r.text}
                </button>
              ))}
            </div>
          </SourceCard>

          {country === 'MX' && (
            <MunicipalityExplorer
              allowStateSwitch
              allowCountryLevel
              trendItems={result.ranking.slice(0, 40).map((r) => ({ title: r.text }))}
              defaultSeed={result.query}
              onAnalyze={drillDown}
            />
          )}
        </div>
      )}
    </div>
  )
}
