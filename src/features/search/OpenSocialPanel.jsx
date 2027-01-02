import { useEffect, useState } from 'react'
import { fetchMentions as fetchHnMentions } from '../../lib/sources/global/hackerNews.js'
import { fetchTag as fetchMastodonTag } from '../../lib/sources/global/mastodon.js'
import { fmtInt } from '../../utils/format.js'
import { timeAgo } from '../../utils/time.js'

async function searchBlueskyPosts(query, signal, limit = 8) {
  const params = new URLSearchParams({ q: query, limit: String(limit), sort: 'latest' })
  const res = await fetch(`https://public.api.bsky.app/xrpc/app.bsky.feed.searchPosts?${params}`, { signal })
  if (!res.ok) throw new Error(`Bluesky respondió ${res.status}`)
  const data = await res.json()
  return (data?.posts ?? []).map((p) => {
    const id = String(p.uri ?? '').split('/').pop()
    const handle = p.author?.handle ?? 'bsky'
    return {
      title: String(p.record?.text ?? 'Post en Bluesky').slice(0, 220),
      outlet: `@${handle}`,
      url: id ? `https://bsky.app/profile/${handle}/post/${id}` : `https://bsky.app/profile/${handle}`,
      published: p.record?.createdAt ? new Date(p.record.createdAt) : null,
      likes: Number(p.likeCount ?? 0) || 0,
      comments: Number(p.replyCount ?? 0) || 0,
    }
  })
}

export default function OpenSocialPanel({ topic, days = 7 }) {
  const [bsky, setBsky] = useState({ loading: false, items: [], error: null })
  const [masto, setMasto] = useState({ loading: false, tag: null, error: null })
  const [hn, setHn] = useState({ loading: false, items: [], total: 0, error: null })

  useEffect(() => {
    if (!topic?.trim()) {
      setBsky({ loading: false, items: [], error: null })
      setMasto({ loading: false, tag: null, error: null })
      setHn({ loading: false, items: [], total: 0, error: null })
      return
    }
    const ctrl = new AbortController()
    const { signal } = ctrl

    setBsky({ loading: true, items: [], error: null })
    searchBlueskyPosts(topic, signal, 8)
      .then((items) => !signal.aborted && setBsky({ loading: false, items, error: null }))
      .catch((e) => !signal.aborted && setBsky({ loading: false, items: [], error: e.message }))

    setMasto({ loading: true, tag: null, error: null })
    fetchMastodonTag(topic, signal)
      .then((tag) => !signal.aborted && setMasto({ loading: false, tag, error: null }))
      .catch((e) => !signal.aborted && setMasto({ loading: false, tag: null, error: e.message }))

    setHn({ loading: true, items: [], total: 0, error: null })
    fetchHnMentions(topic, Math.max(7, Number(days) || 30), signal)
      .then((res) => !signal.aborted && setHn({ loading: false, items: res?.stories?.slice(0, 6) ?? [], total: res?.total ?? 0, error: null }))
      .catch((e) => !signal.aborted && setHn({ loading: false, items: [], total: 0, error: e.message }))

    return () => ctrl.abort()
  }, [topic, days])

  return (
    <section className="td-card td-section" aria-label="APIs abiertas en tiempo real">
      <div className="td-card-head">
        <div>
          <h3>APIs abiertas en tiempo real · “{topic}”</h3>
          <p>
            Fuentes gratuitas sin llave adicional: Bluesky (posts públicos), Mastodon (historial de hashtag 7 días) y Hacker News (menciones globales).
          </p>
        </div>
        <span className="td-chip">Gratis · Sin API key</span>
      </div>

      <div className="td-social-grid">
        {/* Bluesky */}
        <div className="td-social-card" style={{ cursor: 'default' }}>
          <div className="td-social-card-top">
            <span className="td-social-name">Bluesky</span>
            <span className="td-social-count">{bsky.loading ? '…' : fmtInt(bsky.items.length)}</span>
          </div>
          <span className="td-social-note">
            {bsky.error ? `Error: ${bsky.error}` : 'Posts públicos recientes'}
          </span>
        </div>

        {/* Mastodon */}
        <div className="td-social-card" style={{ cursor: 'default' }}>
          <div className="td-social-card-top">
            <span className="td-social-name">Mastodon #{topic.replace(/\s+/g, '').toLowerCase()}</span>
            <span className="td-social-count">{masto.loading ? '…' : masto.tag ? fmtInt(masto.tag.week) : '0'}</span>
          </div>
          <span className="td-social-note">
            {masto.error
              ? `Error: ${masto.error}`
              : masto.tag
                ? `${fmtInt(masto.tag.today)} usos hoy · ${fmtInt(masto.tag.weekAccounts)} cuentas (7d)`
                : 'Sin usos recientes del hashtag'}
          </span>
        </div>

        {/* Hacker News */}
        <div className="td-social-card" style={{ cursor: 'default' }}>
          <div className="td-social-card-top">
            <span className="td-social-name">Hacker News</span>
            <span className="td-social-count">{hn.loading ? '…' : fmtInt(hn.total)}</span>
          </div>
          <span className="td-social-note">
            {hn.error ? `Error: ${hn.error}` : 'Menciones en discusiones tech/noticias'}
          </span>
        </div>
      </div>

      {(bsky.items.length > 0 || hn.items.length > 0) && (
        <div className="td-social-feed">
          {bsky.items.slice(0, 4).map((it) => (
            <a key={it.url} className="td-article" href={it.url} target="_blank" rel="noreferrer">
              <div className="td-article-title">{it.title}</div>
              <div className="td-article-meta">
                <span className="td-article-outlet">Bluesky · {it.outlet}</span>
                {it.likes > 0 && <span>{fmtInt(it.likes)} likes</span>}
                {it.comments > 0 && <span>{fmtInt(it.comments)} resp.</span>}
                <span>{it.published ? timeAgo(it.published) : ''}</span>
              </div>
            </a>
          ))}
          {hn.items.slice(0, 4).map((it) => (
            <a key={it.discussion} className="td-article" href={it.url} target="_blank" rel="noreferrer">
              <div className="td-article-title">{it.title}</div>
              <div className="td-article-meta">
                <span className="td-article-outlet">Hacker News</span>
                <span>{fmtInt(it.points)} pts</span>
                <span>{fmtInt(it.comments)} com.</span>
                <span>{it.created ? timeAgo(it.created) : ''}</span>
              </div>
            </a>
          ))}
        </div>
      )}
    </section>
  )
}
