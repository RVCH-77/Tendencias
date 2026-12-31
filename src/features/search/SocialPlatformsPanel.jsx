import { useMemo, useState } from 'react'
import { NETWORK_ICONS } from '../../lib/sources/index.js'
import { fmtInt } from '../../utils/format.js'
import { timeAgo } from '../../utils/time.js'

const PLATFORMS = [
  {
    id: 'youtube',
    name: 'YouTube',
    iconKey: 'youtube',
    match: ['youtube', 'youtu.be', 'video', 'canal'],
    note: 'Vía medios · conecta VITE_YOUTUBE_API_KEY para videos directos',
    searchUrl: (q) => `https://www.youtube.com/results?search_query=${encodeURIComponent(q)}`,
  },
  {
    id: 'facebook',
    name: 'Facebook',
    iconKey: 'facebook',
    match: ['facebook', 'fb.com', 'reel', 'página'],
    note: 'Vía medios · Meta no abre búsqueda pública sin API aprobada',
    searchUrl: (q) => `https://www.facebook.com/search/top?q=${encodeURIComponent(q)}`,
  },
  {
    id: 'x',
    name: 'X (Twitter)',
    iconKey: 'x',
    match: ['twitter', 'x.com', 'tuit', 'tweet', 'hilo', 'en x '],
    note: 'Vía medios · X requiere API de pago para posts directos',
    searchUrl: (q) => `https://x.com/search?q=${encodeURIComponent(q)}&src=typed_query`,
  },
  {
    id: 'tiktok',
    name: 'TikTok',
    iconKey: 'tiktok',
    match: ['tiktok', 'tik tok', 'trend', 'challenge'],
    note: 'Vía medios · TikTok no abre búsqueda pública sin API externa',
    searchUrl: (q) => `https://www.tiktok.com/search?q=${encodeURIComponent(q)}`,
  },
  {
    id: 'instagram',
    name: 'Instagram',
    iconKey: 'instagram',
    match: ['instagram', 'ig ', 'stories', 'reels'],
    note: 'Vía medios · Meta no abre búsqueda pública de reels sin API',
    searchUrl: (q) => `https://www.instagram.com/explore/tags/${encodeURIComponent(q.replace(/\s+/g, '').toLowerCase())}/`,
  },
  {
    id: 'web',
    name: 'Navegadores / Web',
    iconKey: null,
    match: ['google', 'chrome', 'navegador', 'búsqueda', 'buscador'],
    note: 'Cobertura de portales y búsquedas web',
    searchUrl: (q) => `https://www.google.com/search?q=${encodeURIComponent(q)}`,
  },
]

function PlatformIcon({ iconKey }) {
  const d = iconKey ? NETWORK_ICONS[iconKey] : null
  if (!d) {
    return (
      <svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true">
        <circle cx="12" cy="12" r="9" />
        <path d="M3 12h18M12 3a14 14 0 0 1 0 18M12 3a14 14 0 0 0 0 18" />
      </svg>
    )
  }
  return (
    <svg viewBox="0 0 24 24" width="16" height="16" fill="currentColor" aria-hidden="true">
      <path d={d} />
    </svg>
  )
}

export default function SocialPlatformsPanel({ topic, newsItems = [], socialItems = [], loading = false }) {
  const [selectedPlatform, setSelectedPlatform] = useState('')

  const allItems = useMemo(() => {
    const seen = new Set()
    const merged = []
    for (const raw of [...socialItems, ...newsItems]) {
      const key = raw.url || `${raw.title}-${raw.outlet}`
      if (seen.has(key)) continue
      seen.add(key)
      merged.push(raw)
    }
    return merged
  }, [newsItems, socialItems])

  const grouped = useMemo(() => {
    return PLATFORMS.map((p) => {
      const items = allItems.filter((it) => {
        const hay = ` ${it.title ?? ''} ${it.outlet ?? ''} ${it.url ?? ''} `.toLowerCase()
        return p.match.some((kw) => hay.includes(kw))
      })
      return { ...p, items }
    })
  }, [allItems])

  const activeGroup = useMemo(
    () => grouped.find((g) => g.id === selectedPlatform) ?? null,
    [grouped, selectedPlatform],
  )

  const visibleItems = activeGroup ? activeGroup.items : socialItems.length ? socialItems : allItems.slice(0, 6)

  return (
    <section className="td-card td-section" aria-label="Cobertura por redes sociales y plataformas">
      <div className="td-card-head">
        <div>
          <h3>Redes sociales y plataformas · “{topic}”</h3>
          <p>
            Desglose dedicado para YouTube, Facebook, X (Twitter), TikTok, Instagram y Navegadores / Web. Selecciona una plataforma para filtrar sus menciones.
          </p>
        </div>
        {selectedPlatform && (
          <button type="button" className="td-btn-ghost" onClick={() => setSelectedPlatform('')}>
            Ver todas
          </button>
        )}
      </div>

      <div className="td-social-grid">
        {grouped.map((g) => {
          const isSelected = selectedPlatform === g.id
          return (
            <button
              key={g.id}
              type="button"
              className={`td-social-card${isSelected ? ' is-selected' : ''}`}
              onClick={() => setSelectedPlatform(isSelected ? '' : g.id)}
              aria-pressed={isSelected}
            >
              <div className="td-social-card-top">
                <span className="td-social-name">
                  <PlatformIcon iconKey={g.iconKey} />
                  <span>{g.name}</span>
                </span>
                <span className="td-social-count">{loading ? '…' : fmtInt(g.items.length)}</span>
              </div>
              <span className="td-social-note">{g.note}</span>
            </button>
          )
        })}
      </div>

      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 10, flexWrap: 'wrap', marginBottom: 8 }}>
        <span style={{ fontSize: 13, fontWeight: 700, color: 'var(--td-ink)' }}>
          {activeGroup
            ? `Menciones en ${activeGroup.name} (${fmtInt(activeGroup.items.length)})`
            : `Menciones recientes en plataformas (${fmtInt(visibleItems.length)})`}
        </span>
        {activeGroup && (
          <a
            href={activeGroup.searchUrl(topic)}
            target="_blank"
            rel="noreferrer"
            className="td-btn-ghost"
            style={{ textDecoration: 'none' }}
          >
            Buscar “{topic}” directo en {activeGroup.name} ↗
          </a>
        )}
      </div>

      {visibleItems.length ? (
        <div className="td-social-feed">
          {visibleItems.slice(0, 10).map((it) => (
            <a
              key={it.url || `${it.outlet}-${it.title}`}
              className="td-article"
              href={it.url || '#'}
              target="_blank"
              rel="noreferrer"
            >
              <div className="td-article-title">{it.title}</div>
              <div className="td-article-meta">
                <span className="td-article-outlet">{it.outlet || 'Medio'}</span>
                <span>{it.published ? timeAgo(it.published) : ''}</span>
              </div>
            </a>
          ))}
        </div>
      ) : (
        <div className="td-empty">
          {loading
            ? 'Buscando menciones en plataformas…'
            : activeGroup
              ? `No se detectaron notas mencionando explícitamente ${activeGroup.name} para “${topic}” en este periodo.`
              : `No hay menciones virales reportadas para “${topic}” en este periodo.`}
        </div>
      )}
    </section>
  )
}
