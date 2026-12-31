import { useEffect, useState } from 'react'
import useAsync from '../hooks/useAsync.js'
import { fetchDfsDemography, fetchDfsSentiment, fetchDfsSerp } from '../api/dataforseo.js'
import { fmtInt } from '../utils/format.js'
import { fetchGdeltArticles } from '../lib/sources/gdelt.js'
import Icon from './Icon.jsx'
import { Card } from './ui.jsx'

const EMOTION_LABELS = {
  happiness: 'Alegría',
  love: 'Aprecio',
  fun: 'Entretenimiento',
  share: 'Compartible',
  sadness: 'Tristeza',
  anger: 'Enojo',
}

/**
 * Panel de inteligencia ampliada para "Analizar tema":
 *   · GDELT Project (gratis): cobertura de prensa en español/México en tiempo real.
 *   · DataForSEO bajo demanda (botón explícito + caché):
 *       - Demografía real (edad y sexo)
 *       - Sentimiento y emociones web
 *       - Preguntas frecuentes de Google (People Also Ask) y resultados locales
 */
export default function TopicDfsCard({ topic, country = 'MX', autoLoad = false }) {
  const [demo, setDemo] = useState({ loading: false, data: null, error: null })
  const [sent, setSent] = useState({ loading: false, data: null, error: null })
  const [serp, setSerp] = useState({ loading: false, data: null, error: null })

  useEffect(() => {
    setDemo({ loading: false, data: null, error: null })
    setSent({ loading: false, data: null, error: null })
    setSerp({ loading: false, data: null, error: null })
    if (!autoLoad || !topic?.trim()) return
    let active = true
    setDemo({ loading: true, data: null, error: null })
    setSent({ loading: true, data: null, error: null })
    setSerp({ loading: true, data: null, error: null })
    fetchDfsDemography({ keyword: topic })
      .then((data) => active && setDemo({ loading: false, data, error: null }))
      .catch((e) => active && setDemo({ loading: false, data: null, error: e.message }))
    fetchDfsSentiment({ keyword: topic })
      .then((data) => active && setSent({ loading: false, data, error: null }))
      .catch((e) => active && setSent({ loading: false, data: null, error: e.message }))
    fetchDfsSerp({ keyword: topic })
      .then((data) => active && setSerp({ loading: false, data, error: null }))
      .catch((e) => active && setSerp({ loading: false, data: null, error: e.message }))
    return () => {
      active = false
    }
  }, [topic, country, autoLoad])

  const gdelt = useAsync(
    (signal) => fetchGdeltArticles(topic, { lang: 'spanish', country: country === 'MX' ? 'MX' : '', max: 8 }, signal),
    [topic, country],
    { enabled: Boolean(topic) },
  )

  const loadDemo = async () => {
    setDemo({ loading: true, data: null, error: null })
    try {
      const data = await fetchDfsDemography({ keyword: topic })
      setDemo({ loading: false, data, error: null })
    } catch (e) {
      setDemo({ loading: false, data: null, error: e.message })
    }
  }

  const loadSent = async () => {
    setSent({ loading: true, data: null, error: null })
    try {
      const data = await fetchDfsSentiment({ keyword: topic })
      setSent({ loading: false, data, error: null })
    } catch (e) {
      setSent({ loading: false, data: null, error: e.message })
    }
  }

  const loadSerp = async () => {
    setSerp({ loading: true, data: null, error: null })
    try {
      const data = await fetchDfsSerp({ keyword: topic })
      setSerp({ loading: false, data, error: null })
    } catch (e) {
      setSerp({ loading: false, data: null, error: e.message })
    }
  }

  const pol = sent.data?.polarity
  const polTotal = pol ? pol.positive + pol.negative + pol.neutral : 0

  return (
    <div className="topic-extra-grid">
      {/* 1. DataForSEO Demografía, Sentimiento y Preguntas reales */}
      <Card
        title="Inteligencia profunda · DataForSEO"
        subtitle="Demografía real de búsqueda, sentimiento web y preguntas en Google (bajo demanda con caché)"
        actions={
          <div className="dfs-badges">
            <button type="button" className="btn btn-sm" disabled={demo.loading} onClick={loadDemo}>
              <Icon name="users" size={14} /> {demo.loading ? 'Cargando…' : 'Demografía real'}
            </button>
            <button type="button" className="btn btn-sm" disabled={sent.loading} onClick={loadSent}>
              <Icon name="message" size={14} /> {sent.loading ? 'Cargando…' : 'Sentimiento'}
            </button>
            <button type="button" className="btn btn-sm" disabled={serp.loading} onClick={loadSerp}>
              <Icon name="search" size={14} /> {serp.loading ? 'Cargando…' : 'Preguntas Google'}
            </button>
          </div>
        }
      >
        {!demo.data && !sent.data && !serp.data && !demo.error && !sent.error && !serp.error && (
          <p className="note" style={{ margin: 0 }}>
            Pulsa cualquiera de los botones de arriba para consultar la <strong>demografía real</strong> (edad y sexo), el{' '}
            <strong>sentimiento de prensa/web</strong> o las <strong>preguntas más frecuentes en Google</strong> sobre «{topic}».
          </p>
        )}

        {(demo.error || sent.error || serp.error) && (
          <p className="error">{demo.error || sent.error || serp.error}</p>
        )}

        <div className="topic-dfs-blocks">
          {demo.data && (
            <div className="topic-dfs-box">
              <h4>Demografía real en Google ({demo.data.locationLabel})</h4>
              {demo.data.gender?.length > 0 && (
                <div className="dfs-demo-row">
                  {demo.data.gender.map((g) => (
                    <span key={g.label} className="dfs-pill">
                      {g.label}: {fmtInt(g.value)}%
                    </span>
                  ))}
                </div>
              )}
              {demo.data.age?.length > 0 ? (
                <div className="bars">
                  {demo.data.age.map((a) => (
                    <div key={a.label} className="bar-row">
                      <span>{a.label}</span>
                      <span className="bar-track">
                        <span className="bar" style={{ width: `${Math.min(100, a.value)}%` }} />
                        <span className="bar-value">{fmtInt(a.value)}%</span>
                      </span>
                    </div>
                  ))}
                </div>
              ) : (
                <p className="empty">Sin volumen demográfico suficiente reportado para este término.</p>
              )}
            </div>
          )}

          {sent.data && (
            <div className="topic-dfs-box">
              <h4>Sentimiento y menciones web ({fmtInt(sent.data.totalCount)} citas)</h4>
              {polTotal > 0 ? (
                <>
                  <div className="dfs-sent-bar" aria-label="Polaridad">
                    <span className="dfs-sent-pos" style={{ width: `${(pol.positive / polTotal) * 100}%` }} title={`Positivo: ${fmtInt(pol.positive)}`} />
                    <span className="dfs-sent-neu" style={{ width: `${(pol.neutral / polTotal) * 100}%` }} title={`Neutral: ${fmtInt(pol.neutral)}`} />
                    <span className="dfs-sent-neg" style={{ width: `${(pol.negative / polTotal) * 100}%` }} title={`Negativo: ${fmtInt(pol.negative)}`} />
                  </div>
                  <div className="dfs-demo-row">
                    <span className="dfs-delta dfs-up">Positivo {Math.round((pol.positive / polTotal) * 100)}%</span>
                    <span className="dfs-pill dfs-pill-muted">Neutral {Math.round((pol.neutral / polTotal) * 100)}%</span>
                    <span className="dfs-delta dfs-down">Negativo {Math.round((pol.negative / polTotal) * 100)}%</span>
                  </div>
                  <div className="topic-chips" style={{ marginTop: 8 }}>
                    {Object.entries(sent.data.emotions ?? {})
                      .filter(([, v]) => v > 0)
                      .sort((a, b) => b[1] - a[1])
                      .map(([k, v]) => (
                        <span key={k} className="chip">
                          {EMOTION_LABELS[k] ?? k}: {fmtInt(v)}
                        </span>
                      ))}
                  </div>
                </>
              ) : (
                <p className="empty">Sin citas web suficientes para calcular polaridad.</p>
              )}
            </div>
          )}

          {serp.data && (
            <div className="topic-dfs-box">
              <h4>Preguntas frecuentes en Google ({serp.data.locationLabel})</h4>
              {serp.data.peopleAlsoAsk?.length > 0 ? (
                <ul className="dfs-paa-list">
                  {serp.data.peopleAlsoAsk.map((q, i) => (
                    <li key={i}>
                      <strong>{q.question}</strong>
                      {q.answer && <p>{q.answer}</p>}
                    </li>
                  ))}
                </ul>
              ) : (
                <p className="empty">Google no mostró caja de «Más preguntas» para esta búsqueda.</p>
              )}
            </div>
          )}
        </div>
      </Card>

      {/* 2. GDELT Project (100% gratis) */}
      <Card title="Cobertura en tiempo real · GDELT Project" subtitle="Prensa y medios monitoreados sin llave (gratis)">
        {gdelt.loading ? (
          <p className="empty">Consultando GDELT…</p>
        ) : gdelt.error ? (
          <p className="empty">GDELT no respondió en este momento ({gdelt.error.message}).</p>
        ) : gdelt.data?.articles?.length ? (
          <ol className="trend-list">
            {gdelt.data.articles.map((a, i) => (
              <li key={`${a.url}-${i}`} className="trend-row">
                <span className="trend-rank">{i + 1}</span>
                <div className="trend-main">
                  <p className="trend-title">
                    <a href={a.url} target="_blank" rel="noreferrer">
                      {a.title}
                    </a>
                  </p>
                  <p className="trend-why">
                    <span>{a.domain}</span>
                    {a.country && <span> · {a.country}</span>}
                  </p>
                </div>
              </li>
            ))}
          </ol>
        ) : (
          <p className="empty">Sin artículos recientes en GDELT para «{topic}».</p>
        )}
      </Card>
    </div>
  )
}
