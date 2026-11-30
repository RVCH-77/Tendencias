// Hashtags (alcance 2.3). Las redes no publican sus tendencias de forma abierta, así que:
//   · extractHashtags: los hashtags que aparecen en los textos de las fuentes mexicanas
//     (títulos de YouTube, Reddit, notas sobre lo viral…).
//   · toHashtag: la forma de hashtag de un tema ("Bad Bunny" → #BadBunny), con enlaces para
//     buscarlo en cada red (la búsqueda la hace la persona en la red, no la app).

const strip = (s) => String(s ?? '').normalize('NFD').replace(/(?!̃)\p{Diacritic}/gu, '').normalize('NFC')

// "Día de Muertos 2026" → "#DiaDeMuertos2026". Sin letras ni números → ''.
export function toHashtag(topic) {
  const words = strip(topic)
    .replace(/[^\p{L}\p{N}]+/gu, ' ')
    .trim()
    .split(' ')
    .filter(Boolean)
  if (!words.length) return ''
  return `#${words.map((w) => w.charAt(0).toUpperCase() + w.slice(1).toLowerCase()).join('')}`.slice(0, 100)
}

const HASHTAG_RE = /(^|[^\p{L}\p{N}_&/@])#([\p{L}\p{N}_]{2,60})/gu

/**
 * texts: [{ text, source }] → [{ tag: '#BadBunny', count, sources: ['youtube', …] }] de más a
 * menos menciones. Se agrupan sin importar mayúsculas ni acentos; se muestra la forma más usada.
 * Se ignoran los que son solo números (#1, #2026).
 */
export function extractHashtags(texts) {
  const groups = new Map()
  for (const { text, source } of texts) {
    for (const m of String(text ?? '').matchAll(HASHTAG_RE)) {
      const raw = m[2]
      if (/^[\p{N}_]+$/u.test(raw)) continue
      const key = strip(raw).toLowerCase()
      const g = groups.get(key) ?? { forms: new Map(), count: 0, sources: new Set() }
      g.forms.set(raw, (g.forms.get(raw) ?? 0) + 1)
      g.count++
      if (source) g.sources.add(source)
      groups.set(key, g)
    }
  }
  return [...groups.values()]
    .map((g) => ({ tag: `#${[...g.forms].sort((a, b) => b[1] - a[1])[0][0]}`, count: g.count, sources: [...g.sources] }))
    .sort((a, b) => b.sources.length - a.sources.length || b.count - a.count)
}

// Dónde buscar un hashtag en cada red (se abre en la red).
export function hashtagLinks(tag) {
  const t = encodeURIComponent(String(tag).replace(/^#/, ''))
  return [
    { id: 'x', label: 'X', url: `https://x.com/search?q=%23${t}&src=hashtag_click` },
    { id: 'tiktok', label: 'TikTok', url: `https://www.tiktok.com/tag/${t}` },
    { id: 'instagram', label: 'Instagram', url: `https://www.instagram.com/explore/tags/${t.toLowerCase()}/` },
    { id: 'youtube', label: 'YouTube', url: `https://www.youtube.com/hashtag/${t.toLowerCase()}` },
  ]
}
