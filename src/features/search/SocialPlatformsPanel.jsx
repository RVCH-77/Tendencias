import { useEffect, useMemo, useState } from 'react'
import { fetchApifyStatus, searchApifyPlatform } from '../../api/apify.js'
import { NETWORK_ICONS } from '../../lib/sources/index.js'
import { fmtInt } from '../../utils/format.js'
import { timeAgo } from '../../utils/time.js'

const APIFY_PLATFORMS = new Set(['tiktok', 'instagram', 'facebook', 'x'])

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
    note: 'Vía medios · usa Apify para publicaciones públicas',
    searchUrl: (q) => `https://www.facebook.com/search/top?q=${encodeURIComponent(q)}`,
  },
  {
    id: 'x',
    name: 'X (Twitter)',
    iconKey: 'x',
    match: ['twitter', 'x.com', 'tuit', 'tweet', 'hilo', 'en x '],
    note: 'Vía medios · usa Apify para posts recientes',
    searchUrl: (q) => `https://x.com/search?q=${encodeURIComponent(q)}&src=typed_query`,
  },
  {
    id: 'tiktok',
    name: 'TikTok',
    iconKey: 'tiktok',
    match: ['tiktok', 'tik tok', 'trend', 'challenge'],
    note: 'Vía medios · usa Apify para videos públicos',
    searchUrl: (q) => `https://www.tiktok.com/search?q=${encodeURIComponent(q)}`,
  },
  {
    id: 'instagram',
    name: 'Instagram',
    iconKey: 'instagram',
    match: ['instagram', 'ig ', 'stories', 'reels'],
    note: 'Vía medios · usa Apify para posts y reels por hashtag',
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

export default function SocialPlatformsPanel({
  topic,
  newsItems = [],
  socialItems = [],
  youtubeItems = [],
  youtubeEnabled = false,
  youtubeError = null,
  loading = false,
}) {
  const [selectedPlatform, setSelectedPlatform] = useState('')
  const [apifyStatus, setApifyStatus] = useState({ configured: false, checked: false })
  // Resultados por plataforma desde Apify: { [platform]: { loading, items, cached, error, fetchedAt } }
  const [apifyByPlatform, setApifyByPlatform] = useState({})

  useEffect(() => {
    let active = true
    fetchApifyStatus()
      .then((res) => {
        if (active) setApifyStatus({ configured: Boolean(res?.configured), checked: true })
      })
      .catch(() => {
        if (active) setApifyStatus({ configured: false, checked: true })
      })
    return () => {
      active = false
    }
  }, [])

  // Al cambiar el tema buscado, limpia resultados previos de Apify para evitar mezclar temas
  useEffect(() => {
    setApifyByPlatform({})
  }, [topic])

  const runApify = async (platformId) => {
    if (!topic?.trim() || !APIFY_PLATFORMS.has(platformId)) return
    setApifyByPlatform((prev) => ({
      ...prev,
      [platformId]: { loading: true, items: [], cached: false, error: null },
    }))
    try {
      const res = await searchApifyPlatform({ platform: platformId, keyword: topic.trim(), limit: 30 })
      setApifyByPlatform((prev) => ({
        ...prev,
        [platformId]: {
          loading: false,
          items: Array.isArray(res?.items) ? res.items : [],
          cached: Boolean(res?.cached),
          error: null,
          fetchedAt: res?.fetchedAt,
        },
      }))
    } catch (err) {
      setApifyByPlatform((prev) => ({
        ...prev,
        [platformId]: {
          loading: false,
          items: [],
          cached: false,
          error: err?.message ?? 'Error al consultar Apify',
        },
      }))
    }
  }

  const runAllApify = () => {
    for (const pid of APIFY_PLATFORMS) {
      if (!apifyByPlatform[pid]?.loading) runApify(pid)
    }
  }

  const anyApifyLoading = [...APIFY_PLATFORMS].some((pid) => apifyByPlatform[pid]?.loading)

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
      if (p.id === 'youtube' && youtubeEnabled && (youtubeItems.length > 0 || !youtubeError)) {
        return {
          ...p,
          note: youtubeError
            ? `Error YouTube API: ${youtubeError}`
            : 'API oficial YouTube Data v3 conectada (videos reales)',
          items: youtubeItems,
          isDirect: true,
        }
      }
      const apifyEntry = apifyByPlatform[p.id]
      if (apifyEntry && !apifyEntry.loading && apifyEntry.fetchedAt) {
        return {
          ...p,
          note: apifyEntry.items?.length
            ? `Apify en vivo${apifyEntry.cached ? ' · caché 24 h' : ''} (${apifyEntry.items.length} posts reales)`
            : 'Apify respondió 0 resultados (revisa el Actor o usa búsqueda directa)',
          items: (apifyEntry.items ?? []).map((it) => ({
            ...it,
            published: it.published ? new Date(it.published) : null,
          })),
          isDirect: true,
        }
      }
      const items = allItems.filter((it) => {
        const hay = ` ${it.title ?? ''} ${it.outlet ?? ''} ${it.url ?? ''} `.toLowerCase()
        return p.match.some((kw) => hay.includes(kw))
      })
      return {
        ...p,
        note:
          APIFY_PLATFORMS.has(p.id) && apifyStatus.configured
            ? 'Listo con Apify · pulsa para consultar posts reales'
            : p.note,
        items,
        isDirect: false,
      }
    })
  }, [allItems, youtubeEnabled, youtubeItems, youtubeError, apifyByPlatform, apifyStatus.configured])

  const activeGroup = useMemo(
    () => grouped.find((g) => g.id === selectedPlatform) ?? null,
    [grouped, selectedPlatform],
  )

  const activeApify = activeGroup ? apifyByPlatform[activeGroup.id] : null
  const combinedDirectItems = useMemo(() => {
    const out = []
    for (const g of grouped) {
      if (g.isDirect && g.items?.length) {
        for (const it of g.items) {
          out.push({ ...it, platformLabel: g.name })
        }
      }
    }
    return out
  }, [grouped])

  const visibleItems = activeGroup
    ? activeGroup.items.map((it) => ({ ...it, platformLabel: activeGroup.name }))
    : combinedDirectItems.length > 0
      ? [...combinedDirectItems, ...socialItems.map((it) => ({ ...it, platformLabel: 'Prensa / Redes' }))]
      : socialItems.length
        ? socialItems
        : allItems.slice(0, 12)

  return (
    <section className="td-card td-section" aria-label="Cobertura por redes sociales y plataformas">
      <div className="td-card-head">
        <div>
          <h3>Redes sociales y plataformas · “{topic}”</h3>
          <p>
            YouTube Data API v3 y Apify (TikTok, Instagram, Facebook y X). Selecciona una plataforma para consultar publicaciones reales o abrir la búsqueda directa.
          </p>
        </div>
        <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', alignItems: 'center' }}>
          {apifyStatus.checked && (
            <span className="td-chip">
              {apifyStatus.configured ? 'Apify conectado' : 'Apify sin APIFY_TOKEN'}
            </span>
          )}
          {apifyStatus.configured && topic?.trim() && (
            <button
              type="button"
              className="td-btn-primary"
              style={{ height: 30, padding: '0 12px', fontSize: 12 }}
              disabled={anyApifyLoading}
              onClick={runAllApify}
            >
              {anyApifyLoading ? 'Consultando redes…' : 'Consultar las 4 redes (Apify)'}
            </button>
          )}
          {selectedPlatform && (
            <button type="button" className="td-btn-ghost" onClick={() => setSelectedPlatform('')}>
              Ver todas
            </button>
          )}
        </div>
      </div>

      <div className="td-social-grid">
        {grouped.map((g) => {
          const isSelected = selectedPlatform === g.id
          const isApifyLoading = Boolean(apifyByPlatform[g.id]?.loading)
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
                <span className="td-social-count">
                  {isApifyLoading || loading ? '…' : fmtInt(g.items.length)}
                </span>
              </div>
              <span className="td-social-note">{g.note}</span>
            </button>
          )
        })}
      </div>

      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 10, flexWrap: 'wrap', marginBottom: 8 }}>
        <span style={{ fontSize: 13, fontWeight: 700, color: 'var(--td-ink)' }}>
          {activeGroup
            ? `${activeGroup.isDirect ? 'Publicaciones reales' : 'Menciones'} en ${activeGroup.name} (${fmtInt(activeGroup.items.length)})`
            : `Menciones recientes en plataformas (${fmtInt(visibleItems.length)})`}
        </span>

        {activeGroup && (
          <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
            {APIFY_PLATFORMS.has(activeGroup.id) && apifyStatus.configured && (
              <button
                type="button"
                className="td-btn-primary"
                style={{ height: 32, padding: '0 12px', fontSize: 12.5 }}
                disabled={Boolean(activeApify?.loading)}
                onClick={() => runApify(activeGroup.id)}
              >
                {activeApify?.loading
                  ? `Consultando ${activeGroup.name}…`
                  : activeApify?.items?.length
                    ? `Actualizar ${activeGroup.name} (Apify)`
                    : `Consultar ${activeGroup.name} en vivo (Apify)`}
              </button>
            )}
            <a
              href={activeGroup.searchUrl(topic)}
              target="_blank"
              rel="noreferrer"
              className="td-btn-ghost"
              style={{ textDecoration: 'none' }}
            >
              Buscar “{topic}” directo en {activeGroup.name} ↗
            </a>
          </div>
        )}
      </div>

      {activeApify?.error && (
        <div className="td-empty" style={{ marginBottom: 10, color: '#dc2626' }}>
          {activeApify.error}
        </div>
      )}

      {visibleItems.length ? (
        <div className="td-social-feed">
          {visibleItems.map((it) => (
            <a
              key={it.url || `${it.outlet}-${it.title}`}
              className="td-article"
              href={it.url || '#'}
              target="_blank"
              rel="noreferrer"
              style={it.thumbnail ? { display: 'flex', gap: 10, alignItems: 'center' } : undefined}
            >
              {it.thumbnail && (
                <img
                  src={it.thumbnail}
                  alt=""
                  loading="lazy"
                  style={{ width: 92, height: 54, objectFit: 'cover', borderRadius: 4, flexShrink: 0 }}
                />
              )}
              <div style={{ minWidth: 0 }}>
                <div className="td-article-title">{it.title}</div>
                <div className="td-article-meta">
                  <span className="td-article-outlet">{it.outlet || it.channel || 'Medio'}</span>
                  {it.platformLabel && !activeGroup && <span className="td-chip" style={{ height: 18, fontSize: 10.5, padding: '0 6px' }}>{it.platformLabel}</span>}
                  {it.isYouTubeDirect && <span className="td-pill-today">YouTube</span>}
                  {it.isApifyDirect && <span className="td-pill-today">Apify</span>}
                  {it.views != null && it.views > 0 && <span>{fmtInt(it.views)} vistas</span>}
                  {it.likes != null && it.likes > 0 && <span>{fmtInt(it.likes)} likes</span>}
                  {it.comments != null && it.comments > 0 && <span>{fmtInt(it.comments)} com.</span>}
                  <span>{it.published && !Number.isNaN(it.published.getTime?.()) ? timeAgo(it.published) : ''}</span>
                </div>
              </div>
            </a>
          ))}
        </div>
      ) : (
        <div className="td-empty">
          {loading || activeApify?.loading
            ? 'Buscando publicaciones en plataformas…'
            : activeGroup
              ? APIFY_PLATFORMS.has(activeGroup.id) && apifyStatus.configured
                ? `Pulsa “Consultar ${activeGroup.name} en vivo (Apify)” para traer publicaciones reales sobre “${topic}”.`
                : `No se detectaron notas mencionando explícitamente ${activeGroup.name} para “${topic}” en este periodo.`
              : `No hay menciones virales reportadas para “${topic}” en este periodo.`}
        </div>
      )}
    </section>
  )
}
