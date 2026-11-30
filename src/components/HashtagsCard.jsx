import { useMemo } from 'react'
import { extractHashtags, hashtagLinks, toHashtag } from '../lib/hashtags.js'
import { SOURCES } from '../lib/sources/index.js'
import RankList from './RankList.jsx'
import SourceCard from './SourceCard.jsx'

/**
 * Hashtags (alcance 2.3), en dos partes:
 *   · los que usan las fuentes mexicanas en sus textos (títulos de YouTube, Reddit, notas…),
 *   · las tendencias del momento escritas como hashtag, con enlaces para buscarlas en cada red.
 * texts: [{ text, source }] · topics: nombres de las tendencias (las 5 y lo más buscado).
 */
export default function HashtagsCard({ texts, topics, loading, onAnalyze }) {
  // Solo hashtags en alfabeto latino: las fuentes traen algunos en otros idiomas (p. ej. coreano) que no aportan.
  const found = useMemo(() => extractHashtags(texts).filter((h) => /^#[\p{Script=Latin}\p{N}_]+$/u.test(h.tag)).slice(0, 6), [texts])
  const fromTopics = useMemo(() => {
    const seen = new Set()
    return topics
      .map((t) => ({ topic: t, tag: toHashtag(t) }))
      .filter((x) => x.tag.length > 2 && !seen.has(x.tag.toLowerCase()) && seen.add(x.tag.toLowerCase()))
      .slice(0, 8)
  }, [topics])

  return (
    <SourceCard
      id="social"
      title="Hashtags"
      subtitle="México"
      noteTip="Las redes no publican sus tendencias de forma abierta: aquí van los hashtags que aparecen en las fuentes mexicanas y las tendencias del momento escritas como hashtag, para buscarlas en cada red."
      note="Vía fuentes"
    >
      <h4 className="sub-head">Usados en las fuentes</h4>
      {found.length ? (
        <RankList
          items={found.map((h) => ({
            key: h.tag,
            title: h.tag,
            href: hashtagLinks(h.tag)[0].url,
            value: h.count,
            valueLabel: `${h.count} ${h.count === 1 ? 'vez' : 'veces'}`,
            meta: <span className="meta-item">{h.sources.map((s) => SOURCES[s]?.short ?? s).join(' · ')}</span>,
          }))}
        />
      ) : (
        <p className="empty">{loading ? 'Cargando…' : 'Sin hashtags por ahora.'}</p>
      )}
      <h4 className="sub-head">Las tendencias como hashtag</h4>
      <ul className="hashtag-list">
        {fromTopics.map(({ topic, tag }) => (
          <li key={tag}>
            {onAnalyze ? (
              <button type="button" className="hashtag" onClick={() => onAnalyze(topic)} title={`Analizar ${topic}`}>
                {tag}
              </button>
            ) : (
              <span className="hashtag">{tag}</span>
            )}
            <span className="hashtag-links">
              {hashtagLinks(tag).map((l) => (
                <a key={l.id} href={l.url} target="_blank" rel="noreferrer" title={`Buscar ${tag} en ${l.label}`}>
                  {l.label}
                </a>
              ))}
            </span>
          </li>
        ))}
      </ul>
    </SourceCard>
  )
}
