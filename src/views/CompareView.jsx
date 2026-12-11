import { Fragment, useRef, useState } from 'react'
import CitiesCard from '../components/CitiesCard.jsx'
import CountryRegionsCard from '../components/CountryRegionsCard.jsx'
import DemographicsCard, { PROFILE_HEADER, profileRows } from '../components/DemographicsCard.jsx'
import ExportButtons from '../components/ExportButtons.jsx'
import Icon from '../components/Icon.jsx'
import MexicoMap from '../components/MexicoMap.jsx'
import WorldMap, { COUNTRY_BY_CODE } from '../components/WorldMap.jsx'
import PageHeader from '../components/PageHeader.jsx'
import SaveQueryButton from '../components/SaveQueryButton.jsx'
import TrendChart from '../components/TrendChart.jsx'
import { Card, Help, Segmented, SelectField } from '../components/ui.jsx'
import useAsync from '../hooks/useAsync.js'
import { COMPARE_PERIODS, comparePeriod, DEFAULT_COMPARE_PERIOD, fetchComparison, MAX_TERMS, pointDate, TERM_MAX, trendsUrl } from '../api/compare.js'
import { downloadCsv } from '../features/reports/csv.js'
import { GT_CATEGORIES } from '../lib/categories.js'
import { topicCategory, useCategoryOverrides } from '../api/categoryApi.js'
import { estimateProfile } from '../lib/demographics.js'
import { fmtDate, fmtInt } from '../utils/format.js'
import { STATE_BY_CODE, STATES } from '../utils/geo/states.js'
import { COUNTRIES } from '../utils/geo/worldMap.js'
import { timeAgo } from '../utils/time.js'
import { fileSlug } from '../features/reports/xlsx.js'

// Comparar términos: cuánto se busca cada uno en el tiempo y en qué estados gana, con datos de
// Google Trends (lib/compare.js). Los términos se arman primero y se consultan con "Comparar":
// así armar una comparación de 3 términos cuenta una sola consulta del límite diario. Cambiar el
// periodo o el estado vuelve a consultar al momento (no cuenta otra).

const COLORS = ['var(--series-1)', 'var(--series-2)', 'var(--series-3)', 'var(--series-4)', 'var(--series-5)']
const EXAMPLES = [
  ['Bad Bunny', 'Peso Pluma'],
  ['iPhone', 'Samsung'],
  ['Coca-Cola', 'Pepsi'],
  ['Liga MX', 'Champions League'],
]
const REGIONS = [
  { value: 'MX', label: '🇲🇽 Todo México' },
  { value: '', label: '🌐 Mundial (Todo el mundo)' },
  ...COUNTRIES.filter((c) => c.code !== 'MX').map((c) => ({ value: c.code, label: `🏳️ ${c.name}` })),
  ...STATES.map((s) => ({ value: s.code, label: `📍 ${s.name} (México)` })),
]
const sameList = (a, b) => a.length === b.length && a.every((t, i) => t === b[i])

// Lo escrito en los campos, ya limpio: sin vacíos ni repetidos (sin importar mayúsculas).
function cleanList(draft) {
  const out = []
  for (const raw of draft) {
    const t = raw.trim().replace(/\s+/g, ' ').slice(0, TERM_MAX)
    if (t && !out.some((x) => x.toLowerCase() === t.toLowerCase())) out.push(t)
  }
  return out
}
// Siempre se ven al menos dos campos: "Término 1 vs Término 2".
const withSlots = (list) => (list.length >= 2 ? [...list] : [...list, ...Array(2 - list.length).fill('')])
const PLACEHOLDERS = ['Ej. Coca-Cola', 'Ej. Pepsi', 'Ej. Jarritos', 'Ej. Sprite', 'Ej. Fanta']

// Cuántos estados gana cada término (el de mayor parte de las búsquedas ahí).
function winsOf(states, n) {
  return Array.from({ length: n }, (_, i) =>
    states.filter((s) => {
      const vals = s.values.map((v) => v ?? 0)
      return Math.max(...vals) > 0 && vals.indexOf(Math.max(...vals)) === i
    }).length,
  )
}

// El formulario: un campo por término ("Término 1 vs Término 2", hasta 5), dónde y cuándo, y
// "Comparar". Enter en cualquier campo también compara. compact: con resultados abajo.
function CompareForm({ draft, setDraft, period, setPeriod, geo, setGeo, cat, setCat, onCompare, dirty, compact }) {
  const slots = useRef([])
  const filled = cleanList(draft)
  const repeated = draft.filter((t) => t.trim()).length > filled.length
  const update = (i, value) => setDraft(draft.map((t, j) => (j === i ? value : t)))
  const remove = (i) => setDraft(draft.length > 2 ? draft.filter((_, j) => j !== i) : draft.map((t, j) => (j === i ? '' : t)))
  const addSlot = () => {
    setDraft([...draft, ''])
    requestAnimationFrame(() => slots.current[draft.length]?.focus())
  }
  const hint = repeated
    ? 'Hay un término repetido; se compara una sola vez.'
    : compact && dirty && filled.length
      ? 'Pulsa Comparar para actualizar.'
      : null

  return (
    <form
      className={`compare-form${compact ? ' is-compact' : ''}`}
      onSubmit={(e) => {
        e.preventDefault()
        if (filled.length) onCompare(filled)
      }}
    >
      <div className="compare-slots">
        {draft.map((t, i) => (
          <Fragment key={i}>
            {i > 0 && (
              <span className="compare-vs" aria-hidden="true">
                vs
              </span>
            )}
            <label className="compare-slot" style={{ '--c': COLORS[i] }}>
              <span className="compare-slot-label">
                <i aria-hidden="true" />
                Término {i + 1}
              </span>
              <input
                ref={(el) => (slots.current[i] = el)}
                value={t}
                maxLength={TERM_MAX}
                placeholder={PLACEHOLDERS[i]}
                onChange={(e) => update(i, e.target.value)}
                enterKeyHint="search"
              />
              {(t || draft.length > 2) && (
                <button type="button" className="compare-slot-clear" onClick={() => remove(i)} aria-label={draft.length > 2 ? `Quitar término ${i + 1}` : `Borrar término ${i + 1}`}>
                  <Icon name="close" size={14} />
                </button>
              )}
            </label>
          </Fragment>
        ))}
        {draft.length < MAX_TERMS && (
          <button type="button" className="compare-add" onClick={addSlot}>
            <Icon name="plus" size={16} />
            <span>Agregar término</span>
          </button>
        )}
      </div>

      <div className="compare-bottom">
        <SelectField label="Dónde" value={geo} onChange={setGeo} options={REGIONS} />
        <SelectField label="Categoría" value={String(cat)} onChange={(v) => setCat(Number(v))} options={GT_CATEGORIES.map((c) => ({ value: String(c.value), label: c.label }))} />
        <Segmented label="Periodo" options={COMPARE_PERIODS} value={period} onChange={setPeriod} />
        <button type="submit" className="btn btn-primary compare-go" disabled={!filled.length || (compact && !dirty)}>
          <Icon name="compare" size={18} />
          Comparar
        </button>
      </div>
      {hint && (
        <p className={`compare-hint${compact && dirty ? ' is-pending' : ''}`} aria-live="polite">
          {hint}
        </p>
      )}
    </form>
  )
}

// La conclusión en una frase: quién gana, por cuánto y en cuántos estados.
function Insight({ data, place }) {
  const { terms, averages, states } = data
  const avg = (i) => fmtInt(averages[i])
  const wins = states ? winsOf(states, terms.length) : null
  if (terms.length === 1) {
    const top = states && [...states].sort((a, b) => (b.values[0] ?? 0) - (a.values[0] ?? 0))[0]
    return (
      <p className="compare-insight">
        <Icon name="trending" size={18} />
        <span>
          <strong>{terms[0]}</strong> tiene un interés promedio de <strong>{avg(0)}</strong> de 100 en {place}
          {top?.values[0] > 0 && (
            <>
              . Donde más se busca: <strong>{STATE_BY_CODE[top.code]?.name}</strong>
            </>
          )}
          .
        </span>
      </p>
    )
  }
  const order = terms.map((_, i) => i).sort((a, b) => (averages[b] ?? 0) - (averages[a] ?? 0))
  const [first, second] = order
  const tie = Math.round(averages[first] ?? 0) === Math.round(averages[second] ?? 0)
  return (
    <p className="compare-insight">
      <Icon name="trending" size={18} />
      <span>
        {tie ? (
          <>
            <strong>{terms[first]}</strong> y <strong>{terms[second]}</strong> están empatados en {place} ({avg(first)} de interés promedio)
          </>
        ) : (
          <>
            <strong>{terms[first]}</strong> es el más buscado en {place}: {avg(first)} de interés promedio contra {avg(second)} de {terms[second]}
          </>
        )}
        {wins &&
          (tie ? (
            <>
              . Por estado, {terms[first]} gana en {wins[first]} y {terms[second]} en {wins[second]}
            </>
          ) : (
            <>
              {' '}
              y gana en <strong>{wins[first]} de {states.length}</strong> estados
            </>
          ))}
        .
      </span>
    </p>
  )
}

// Color de cada estado en el mapa: el del término que gana, más intenso cuanto más gana.
function stateFills(states, mode, n) {
  const fills = {}
  for (const s of states) {
    const vals = s.values.map((v) => v ?? 0)
    const best = Math.max(...vals)
    if (!best) continue
    const i = vals.indexOf(best)
    const strength = mode === 'interes' ? best / 100 : n > 1 ? (best - 100 / n) / (100 - 100 / n) : 1
    fills[s.code] = `color-mix(in srgb, ${COLORS[i]} ${Math.round(35 + 65 * Math.max(0, strength))}%, var(--map-none))`
  }
  return fills
}

function StatesCard({ data, onSelect }) {
  const { terms, states, statesMode } = data
  const single = statesMode === 'interes'
  const describe = (code) => {
    const s = states.find((x) => x.code === code)
    const name = STATE_BY_CODE[code]?.name ?? code
    if (!s || !s.values.some((v) => v > 0)) return `${name}: sin datos suficientes`
    return single ? `${name}: interés ${s.values[0]} de 100` : `${name}: ${terms.map((t, i) => `${t} ${s.values[i] ?? 0} %`).join(' · ')}`
  }
  const sorted = [...states].sort((a, b) => (b.values[0] ?? 0) - (a.values[0] ?? 0))
  const wins = winsOf(states, terms.length)

  return (
    <Card title="Por estado" subtitle={single ? 'Dónde se busca más (100 = el estado con más interés)' : 'Cómo se reparten las búsquedas en cada estado'}>
      {!single && (
        <ul className="map-legend compare-legend">
          {terms.map((t, i) => (
            <li key={t}>
              <i style={{ background: COLORS[i] }} />
              {t} · gana en {wins[i]} {wins[i] === 1 ? 'estado' : 'estados'}
            </li>
          ))}
        </ul>
      )}
      <div className="compare-geo">
        <MexicoMap fills={stateFills(states, statesMode, terms.length)} describe={describe} onSelect={onSelect} label="Mapa: término que gana en cada estado" />
        <ol className="compare-states" aria-label="Estados">
          {sorted.map((s) => (
            <li key={s.code}>
              <button type="button" onClick={() => onSelect(s.code)} title={`Ver ${STATE_BY_CODE[s.code]?.name} en el tiempo`}>
                <span className="compare-state-name">{STATE_BY_CODE[s.code]?.name}</span>
                <span className="share-bar" aria-label={describe(s.code)}>
                  {s.values.map((v, i) => (v ? <span key={i} style={{ width: `${v}%`, background: COLORS[i] }} /> : null))}
                </span>
                <span className="compare-state-value">{single ? fmtInt(s.values[0]) : `${fmtInt(s.values[0])} %`}</span>
              </button>
            </li>
          ))}
        </ol>
      </div>
    </Card>
  )
}

// Color de cada país en el mapa: el del término que gana, más intenso cuanto más gana.
function countryFills(countries, mode, n) {
  const fills = {}
  for (const c of countries) {
    const vals = c.values.map((v) => v ?? 0)
    const best = Math.max(...vals)
    if (!best) continue
    const i = vals.indexOf(best)
    const raw = mode === 'interes' ? Math.sqrt(best / 100) : n > 1 ? (best - 100 / n) / (100 - 100 / n) : 1
    fills[c.code] = `color-mix(in srgb, ${COLORS[i]} ${Math.round(32 + 68 * Math.max(0, raw))}%, var(--map-none))`
  }
  return fills
}

function CountriesCard({ data }) {
  const { terms, countries, countriesMode } = data
  const [picked, setPicked] = useState(null)
  const single = countriesMode === 'interes'
  const sorted = countries ?? []

  const describe = (code) => {
    const c = countries.find((x) => x.code === code)
    const name = COUNTRY_BY_CODE[code]?.name ?? c?.name ?? code
    if (!c || !c.values.some((v) => v > 0)) return `${name}: sin datos suficientes`
    return single ? `${name}: interés ${c.values[0]} de 100` : `${name}: ${terms.map((t, i) => `${t} ${c.values[i] ?? 0} %`).join(' · ')}`
  }

  return (
    <Card
      title="Por país"
      subtitle={
        single
          ? 'Dónde se busca más en el mundo (100 = el país con mayor interés relativo)'
          : 'Cómo se reparten las búsquedas en cada país'
      }
    >
      {!single && (
        <ul className="map-legend compare-legend">
          {terms.map((t, i) => (
            <li key={t}>
              <i style={{ background: COLORS[i] }} />
              {t}
            </li>
          ))}
        </ul>
      )}
      <div className="compare-geo">
        <WorldMap
          fills={countryFills(countries, countriesMode, terms.length)}
          describe={(c) => `${describe(c)} · Clic: ver sus estados / provincias`}
          selected={picked}
          onSelect={(c) => setPicked(c === picked ? null : c)}
          label="Mapa: interés en cada país"
        />
        <ol className="compare-states" aria-label="Países">
          {sorted.slice(0, 30).map((c) => (
            <li key={c.code}>
              <div style={{ display: 'flex', alignItems: 'center', width: '100%', gap: '0.75rem', padding: '0.35rem 0' }}>
                <span className="compare-state-name" style={{ minWidth: '130px', fontWeight: 500 }}>
                  {c.name}
                </span>
                <span className="share-bar" style={{ flex: 1 }}>
                  {c.values.map((v, i) => (v ? <span key={i} style={{ width: `${v}%`, background: COLORS[i] }} /> : null))}
                </span>
                <span className="compare-state-value" style={{ minWidth: '45px', textAlign: 'right' }}>
                  {single ? fmtInt(c.values[0]) : `${fmtInt(c.values[0])} %`}
                </span>
              </div>
            </li>
          ))}
        </ol>
      </div>
      {sorted.length > 30 && (
        <p className="note" style={{ marginTop: '0.75rem' }}>
          Mostrando los 30 países con mayor interés de los {sorted.length} reportados por Google Trends.
        </p>
      )}
      {picked && (
        <div style={{ marginTop: 16 }}>
          <CountryRegionsCard iso={picked} terms={terms} period={data.period} onClose={() => setPicked(null)} />
        </div>
      )}
    </Card>
  )
}

export default function CompareView({ start, country = 'MX', setCountry, canSave }) {
  const [draft, setDraft] = useState(withSlots(start?.terms ?? []))
  const [terms, setTerms] = useState(start?.terms ?? [])
  const [period, setPeriod] = useState(start?.period ?? DEFAULT_COMPARE_PERIOD)
  const [geo, setGeoState] = useState(start?.geo ?? country)
  const setGeo = (nextGeo) => {
    setGeoState(nextGeo)
    if (nextGeo === '' || (!nextGeo.includes('-') && COUNTRY_BY_CODE[nextGeo])) setCountry?.(nextGeo)
  }
  const [cat, setCat] = useState(start?.cat ?? 0) // categoría de Google Trends (0 = todas)
  const result = useAsync((signal) => fetchComparison({ terms, period, geo, cat }, signal), [terms.join('\n'), period, geo, cat], { enabled: terms.length > 0 })

  const compare = (list) => {
    setDraft(withSlots(list))
    setTerms(list)
  }
  const pick = (code) => {
    setGeo(code)
    window.scrollTo({ top: 0, behavior: 'smooth' })
  }

  const data = terms.length && result.data && sameList(result.data.terms, terms) ? result.data : null
  const step = data?.step ?? comparePeriod(period).step
  const rows = (data?.timeline ?? [])
    .filter((p) => !p.partial)
    .map((p) => ({ date: pointDate(p.at, step), ...Object.fromEntries(p.values.map((v, i) => [`t${i}`, v])) }))
  const series = terms.map((t, i) => ({ key: `t${i}`, label: t, color: COLORS[i] }))
  // Mientras llega otra consulta se sigue viendo la anterior (atenuada): el lugar sale de los datos.
  const shownGeo = data?.geo ?? geo
  const place = shownGeo === '' ? 'Mundial' : shownGeo === 'MX' ? 'México' : (STATE_BY_CODE[shownGeo]?.name ?? COUNTRY_BY_CODE[shownGeo]?.name ?? shownGeo)
  const params = { terms, period, ...(geo !== 'MX' && { geo }), ...(cat && { cat }) }
  const catLabel = cat ? GT_CATEGORIES.find((c) => c.value === cat)?.label : null

  // Perfil estimado de quien busca cada término (alcance 2.2): usuarios de internet de los estados
  // donde se busca (según el interés de Google en cada uno) y la actividad ligada a su categoría.
  const overrides = useCategoryOverrides()
  const [profileTerm, setProfileTerm] = useState(0)
  const isMxGeo = shownGeo === 'MX' || shownGeo.startsWith('MX-')
  const profileOf = (i) => {
    if (!data || !isMxGeo) return null
    const weights = data.states ? Object.fromEntries(data.states.map((s) => [s.code, s.values[i] ?? 0])) : data.geo !== 'MX' ? { [data.geo]: 1 } : null
    return estimateProfile({ weights, category: topicCategory(terms[i], '', overrides).category })
  }
  const pi = Math.min(profileTerm, Math.max(terms.length - 1, 0))
  const profile = profileOf(pi)
  // El término con más interés promedio y cuántos estados gana cada uno (para las tarjetas).
  const leader = data ? data.averages.reduce((best, v, i) => ((v ?? 0) > (data.averages[best] ?? 0) ? i : best), 0) : 0
  const wins = data?.states ? winsOf(data.states, terms.length) : null

  const exportCsv = () =>
    downloadCsv(
      `comparar-${terms.join('-').toLowerCase().replace(/[^\p{L}\p{N}]+/gu, '-')}.csv`,
      ['fecha', ...terms],
      rows.map((r) => [r.date, ...terms.map((_, i) => r[`t${i}`])]),
    )

  // Excel (alcance 2.9): interés en el tiempo, promedios y por estado.
  const periodLabel = comparePeriod(period).label
  const excel = () => {
    const single = data.statesMode === 'interes'
    return {
      filename: `comparar-${fileSlug(terms.join(' vs '))}-${new Date().toLocaleDateString('en-CA')}.xlsx`,
      sheets: [
        {
          name: 'Resumen',
          header: ['Término', 'Interés promedio (0-100)', ...(wins ? ['Estados donde gana'] : [])],
          rows: terms.map((t, i) => [t, data.averages[i] ?? null, ...(wins ? [wins[i]] : [])]),
        },
        { name: 'Interés en el tiempo', header: ['Fecha', ...terms], rows: rows.map((r) => [r.date, ...terms.map((_, i) => r[`t${i}`] ?? null)]) },
        ...(data.cities
          ? [
              {
                name: 'Por ciudad',
                header: ['Ciudad o localidad', 'Estado', 'Latitud', 'Longitud', ...(data.citiesMode === 'interes' ? ['Interés (0-100)'] : terms.map((t) => `${t} (%)`))],
                rows: data.cities.map((c) => [c.name, STATE_BY_CODE[data.geo]?.name ?? data.geo, c.lat, c.lng, ...(data.citiesMode === 'interes' ? [c.values[0] ?? null] : terms.map((_, i) => c.values[i] ?? null))]),
              },
            ]
          : []),
        ...(data.states
          ? [
              {
                name: 'Por estado',
                header: ['Estado', ...(single ? ['Interés (0-100)'] : terms.map((t) => `${t} (%)`))],
                rows: [...data.states]
                  .sort((a, b) => (STATE_BY_CODE[a.code]?.name ?? '').localeCompare(STATE_BY_CODE[b.code]?.name ?? '', 'es'))
                  .map((st) => [STATE_BY_CODE[st.code]?.name ?? st.code, ...(single ? [st.values[0] ?? null] : terms.map((_, i) => st.values[i] ?? null))]),
              },
            ]
          : []),
        ...(data.countries
          ? [
              {
                name: 'Por país',
                header: ['País', 'Código', ...(data.countriesMode === 'interes' ? ['Interés (0-100)'] : terms.map((t) => `${t} (%)`))],
                rows: data.countries.map((c) => [c.name, c.code, ...(data.countriesMode === 'interes' ? [c.values[0] ?? null] : terms.map((_, i) => c.values[i] ?? null))]),
              },
            ]
          : []),
        ...terms.map((t, i) => ({ name: `Perfil estimado ${i + 1}`, header: [`${t} · ESTIMADO (INEGI ENDUTIH)`, ...PROFILE_HEADER.slice(1)], rows: profileRows(profileOf(i)) })),
        {
          name: 'Acerca de',
          header: ['Dato', 'Valor'],
          rows: [
            ['Fuente', 'Google Trends (interés relativo 0-100, no búsquedas absolutas)'],
            ['Perfil por edad y sexo', 'Estimado con la ENDUTIH 2025 (INEGI): usuarios de internet de los estados donde se busca y la actividad ligada a la categoría del término'],
            ['Periodo', periodLabel],
            ['Lugar', place],
            ['Categoría de Google', catLabel ?? 'Todas las categorías'],
            ['Generado', new Date().toLocaleString('es-MX')],
          ],
        },
      ],
    }
  }

  return (
    <div className="page">
      <PageHeader title="Comparar términos">
        {data && <ExportButtons excel={excel} report={{ title: `Comparación: ${terms.join(' vs. ')}`, subtitle: `Google Trends · ${periodLabel} · ${place}${catLabel ? ` · ${catLabel}` : ''}` }} />}
        {canSave && terms.length > 0 && <SaveQueryButton kind="comparacion" params={params} />}
      </PageHeader>

      <section className={`hero compare-hero${terms.length ? ' hero-compact' : ''}`}>
        {!terms.length && (
          <>
            <h2>¿Qué quieres comparar?</h2>
          </>
        )}
        <CompareForm
          draft={draft}
          setDraft={setDraft}
          period={period}
          setPeriod={setPeriod}
          geo={geo}
          setGeo={setGeo}
          cat={cat}
          setCat={setCat}
          onCompare={compare}
          dirty={!sameList(cleanList(draft), terms)}
          compact={terms.length > 0}
        />
        {!terms.length && (
          <div className="compare-examples">
            <div className="examples">
              {EXAMPLES.map((ex) => (
                <button key={ex.join()} type="button" className="chip" onClick={() => compare(ex)}>
                  {ex.join(' vs ')}
                </button>
              ))}
            </div>
          </div>
        )}
      </section>

      {!terms.length ? null : result.error && !data ? (
        <section className="card">
          <p className="error">{result.error.message}</p>
          <div className="page-actions">
            <button type="button" className="btn btn-sm" onClick={result.reload}>
              Reintentar
            </button>
            <a className="btn btn-sm" href={trendsUrl({ terms, geo, cat }, comparePeriod(period).time)} target="_blank" rel="noreferrer">
              Ver en Google Trends ↗
            </a>
          </div>
        </section>
      ) : !data ? (
        <section className="card" aria-busy="true">
          <div className="skeleton">
            {[0, 1, 2].map((i) => (
              <div key={i} className="skeleton-row">
                <span />
                <span />
              </div>
            ))}
          </div>
        </section>
      ) : !data.hasData ? (
        <section className="card">
          <div className="state">
            <Icon name="search" size={28} />
            <strong>Sin búsquedas suficientes</strong>
            <span>Google no tiene datos de estos términos en {place} para este periodo. Prueba con otro periodo o con todo México.</span>
          </div>
        </section>
      ) : (
        <div className={`compare-results${result.loading ? ' is-loading' : ''}`} aria-busy={result.loading}>
          {result.error && <p className="error">{result.error.message}</p>}
          {data.stale && (
            <p className="note compare-sparse">
              <Icon name="info" size={15} /> Google Trends no respondió; se muestran los datos guardados {timeAgo(new Date(data.updatedAt))}.
            </p>
          )}
          {data.sparse && (
            <p className="note compare-sparse">
              <Icon name="info" size={15} /> Google tiene pocas búsquedas de estos términos en {place} para este periodo: muchos días salen en 0.
              {data.step !== 'semana' && ' Con 12 meses o 5 años los datos se agrupan por semana y se ven mejor.'}
            </p>
          )}
          <Insight data={data} place={place} />
          <div className="tiles compare-tiles">
            {terms.map((t, i) => (
              <div key={t} className="tile" style={{ '--c': COLORS[i] }}>
                <div className="tile-label">
                  <i className="term-dot" aria-hidden="true" />
                  <span>{t}</span>
                  {terms.length > 1 && i === leader && <span className="compare-badge">Más buscado</span>}
                </div>
                <div className="tile-value">
                  {fmtInt(data.averages[i])}
                  <small> / 100</small>
                </div>
                <div className="tile-sub">
                  interés promedio{wins && terms.length > 1 && ` · gana en ${wins[i]} ${wins[i] === 1 ? 'estado' : 'estados'}`}
                </div>
              </div>
            ))}
          </div>

          <Card
            title={`Interés en el tiempo · ${place}`}
            subtitle={
              <Help tip="Google no da el número de búsquedas. 100 es el momento con más búsquedas del periodo (de cualquiera de los términos) y lo demás es en proporción: 50 es la mitad.">
                Índice 0–100
              </Help>
            }
            actions={
              shownGeo !== 'MX' && (
                <button type="button" className="btn btn-sm" onClick={() => setGeo('MX')}>
                  Ver México
                </button>
              )
            }
          >
            <TrendChart rows={rows} series={series} granularity={step} format={fmtInt} labelMax={terms.length === 1} />
          </Card>

          {data.states && <StatesCard data={data} onSelect={pick} />}
          {data.countries && <CountriesCard data={data} />}
          {data.regions && shownGeo && shownGeo !== 'MX' && !shownGeo.includes('-') && (
            <CountryRegionsCard iso={shownGeo} terms={terms} period={data.period} prefetched={data.regions} />
          )}
          {data.cities && <CitiesCard data={data} colors={COLORS} onAllMexico={() => setGeo('MX')} />}
          {profile && (
            <DemographicsCard
              profile={profile}
              title={`Perfil estimado · ${terms[pi]}`}
              actions={terms.length > 1 && <Segmented options={terms.map((t, i) => ({ value: i, label: t }))} value={pi} onChange={setProfileTerm} />}
            />
          )}
          {data.citiesMissing && (
            <p className="note compare-sparse">
              <Icon name="info" size={15} /> Google Trends no entregó los datos por ciudad de {place} en este momento (en algunos estados no los da). Intenta más tarde o ábrelo en Google Trends.
            </p>
          )}
          {data.states && (
            <p className="note compare-sparse no-print">
              <Icon name="pin" size={15} /> Elige un estado para ver sus ciudades.
            </p>
          )}

          <p className="note compare-foot">
            Google Trends · {data.updatedAt ? `actualizado ${timeAgo(new Date(data.updatedAt))}` : ''}
            {rows.length > 0 && ` · del ${fmtDate(rows[0].date, step)} al ${fmtDate(rows.at(-1).date, step)}`} ·{' '}
            <a href={trendsUrl({ terms, geo: shownGeo, cat: data.cat ?? 0 }, comparePeriod(data.period).time)} target="_blank" rel="noreferrer">
              Abrir en Google Trends ↗
            </a>{' '}
            ·{' '}
            <button type="button" className="btn-link" onClick={exportCsv}>
              Descargar CSV
            </button>
          </p>
        </div>
      )}
    </div>
  )
}
