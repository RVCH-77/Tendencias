// GDELT Project DOC 2.0 (100% gratis, sin clave): cobertura de noticias y eventos en tiempo real.
import { api } from '../../api/api.js'
import { fetchOk } from '../../api/http.js'
import { safeUrl } from '../../utils/safeUrl.js'

export async function fetchGdeltArticles(keyword, { lang = 'spanish', country = 'MX', max = 12 } = {}, signal) {
  const q = String(keyword ?? '').trim()
  if (!q) return { articles: [] }
  const filters = [q]
  if (lang) filters.push(`sourcelang:${lang}`)
  if (country) filters.push(`sourcecountry:${country}`)
  const query = encodeURIComponent(filters.join(' '))
  const res = await fetchOk(api(`/api/gdelt?query=${query}&mode=ArtList&maxrecords=${max}&format=json`), {
    signal,
    source: 'GDELT',
  })
  const data = await res.json().catch(() => ({}))
  const articles = (data.articles ?? [])
    .map((a) => ({
      title: String(a.title ?? '').trim(),
      url: safeUrl(a.url),
      domain: String(a.domain ?? ''),
      country: String(a.sourcecountry ?? ''),
      seenDate: a.seendate ?? '',
    }))
    .filter((a) => a.title && a.url)
  return { articles }
}
