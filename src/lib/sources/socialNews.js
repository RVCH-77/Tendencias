// Lo viral en TikTok, Instagram, X y Facebook. Estas redes no publican sus tendencias de
// forma abierta (sus APIs son de pago o cerradas, y extraer datos de sus sitios viola sus
// términos), así que usamos lo que los medios mexicanos reportan como viral en cada una,
// vía Google Noticias México. Es una señal indirecta, no los datos de la red.
import { normalize } from '../suggest.js'
import { searchNewsQuery } from './googleNews.js'

export const NETWORKS = [
  { id: 'tiktok', name: 'TikTok', home: 'https://www.tiktok.com/explore', query: 'TikTok (viral OR tendencia OR trend)', subject: 'TikTok', words: ['tiktok'] },
  { id: 'instagram', name: 'Instagram', home: 'https://www.instagram.com/explore/', query: 'Instagram (viral OR tendencia OR trend)', subject: 'Instagram', words: ['instagram'] },
  { id: 'x', name: 'X (Twitter)', home: 'https://x.com/explore', query: '(Twitter OR "red social X") (viral OR tendencia OR "trending topic")', subject: '(Twitter OR "X social network")', words: ['twitter', 'x'] },
  { id: 'facebook', name: 'Facebook', home: 'https://www.facebook.com', query: 'Facebook (viral OR tendencia)', subject: 'Facebook', words: ['facebook'] },
]

const VIRAL_WORDS = [
  'viral', 'virales', 'viraliza', 'tendencia', 'tendencias', 'trend', 'trends', 'trending', 'redes', 'internautas', 'usuarios',
  'tendencia', 'tendência', 'tendances', 'tendance', 'tendenza', 'virale', 'virali', 'viralen', 'netizens', 'users', 'social',
]

// Palabras de "viral" en el idioma de la edición de noticias del país.
const VIRAL_QUERY = {
  es: 'viral OR tendencia OR trend',
  pt: 'viral OR tendência OR trend',
  fr: 'viral OR tendance OR trend',
  de: 'viral OR Trend OR trending',
  it: 'virale OR tendenza OR trend',
  en: 'viral OR trending OR trend',
}

// Ordena las notas: primero las que nombran la red en el titular (o vienen de la propia red,
// como las publicaciones de facebook.com), luego las que hablan de algo viral. El resto se descarta.
export function rankViral(items, network) {
  return items
    .map((it, i) => {
      const words = new Set(normalize(`${it.title} ${it.outlet}`).split(/[^\p{L}\p{N}]+/u))
      const namesNetwork = network.words.some((w) => words.has(w)) || normalize(it.outlet).includes(network.id)
      const isViral = VIRAL_WORDS.some((w) => words.has(w))
      return { ...it, score: (namesNetwork ? 2 : 0) + (isViral ? 1 : 0), order: i }
    })
    .filter((it) => it.score > 0)
    .sort((a, b) => b.score - a.score || a.order - b.order)
}

export async function fetchViral(network, period, signal, region = null) {
  // Sin región (México): la consulta en español de siempre; con región, en el idioma del país.
  const query = region ? `${network.subject} (${VIRAL_QUERY[region.shopLang] ?? VIRAL_QUERY.en})` : network.query
  const { items, updated } = await searchNewsQuery(query, period, signal, region ?? undefined)
  return { items: rankViral(items, network), updated }
}
