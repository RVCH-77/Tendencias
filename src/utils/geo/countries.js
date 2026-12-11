// Perfil de cada país para las tarjetas de la app: idioma, edición de Google Noticias, tienda de
// Apple, código de YouTube/Reddit/Wikipedia y listas de Spotify. regionFor('') es el ámbito mundial.
import { COUNTRIES } from './worldMap.js'

// Idioma de Google Noticias por país (hl). Lo que no está aquí usa inglés.
const LANG = {}
const set = (lang, codes) => codes.split(' ').forEach((c) => (LANG[c] = lang))
set('es-419', 'MX AR CO CL PE VE EC GT CU BO DO HN PY SV NI CR PA UY PR')
set('es', 'ES')
set('pt-BR', 'BR')
set('pt-PT', 'PT AO MZ')
set('fr', 'FR BE CH LU SN CI CM MA TN DZ')
set('de', 'DE AT LI')
set('it', 'IT')
set('nl', 'NL')
set('ja', 'JP')
set('ko', 'KR')
set('ru', 'RU BY')
set('uk', 'UA')
set('tr', 'TR')
set('pl', 'PL')
set('id', 'ID')
set('ar', 'SA EG AE JO LB IQ KW QA OM')
set('th', 'TH')
set('vi', 'VN')
set('sv', 'SE')
set('no', 'NO')
set('da', 'DK')
set('fi', 'FI')
set('cs', 'CZ')
set('el', 'GR')
set('hu', 'HU')
set('ro', 'RO')
set('bg', 'BG')
set('iw', 'IL')
set('zh-TW', 'TW HK')

// Idiomas con sondas de compra propias en "Lo que se busca comprar".
const SHOP_LANG = { es: 'es', pt: 'pt', fr: 'fr', de: 'de', it: 'it', en: 'en' }

// Código de idioma en Wikipedia cuando difiere del de Google Noticias.
const WIKI_CODE = { iw: 'he', zh: 'zh' }

const WIKI_LANG_NAMES = {
  es: 'español',
  en: 'inglés',
  pt: 'portugués',
  fr: 'francés',
  de: 'alemán',
  it: 'italiano',
  nl: 'neerlandés',
  ja: 'japonés',
  ko: 'coreano',
  ru: 'ruso',
  uk: 'ucraniano',
  tr: 'turco',
  pl: 'polaco',
  id: 'indonesio',
  ar: 'árabe',
  th: 'tailandés',
  vi: 'vietnamita',
  sv: 'sueco',
  no: 'noruego',
  da: 'danés',
  fi: 'finés',
  cs: 'checo',
  el: 'griego',
  hu: 'húngaro',
  ro: 'rumano',
  bg: 'búlgaro',
  he: 'hebreo',
  zh: 'chino',
}

export function wikiLangLabel(project = '') {
  const code = project.replace('.wikipedia', '')
  return WIKI_LANG_NAMES[code] ?? code
}

// Lista "Top 50" de Spotify por país (las que no están usan la global).
const SPOTIFY = {
  '': '37i9dQZEVXbMDoHDwVN2tF',
  MX: '37i9dQZEVXbO3qyFxbkOE1',
  US: '37i9dQZEVXbLRQDuF5jeBp',
  ES: '37i9dQZEVXbNFJfN1Vw8d9',
  AR: '37i9dQZEVXbMMy2roB9myp',
  CO: '37i9dQZEVXbOa2lmxNORXQ',
  CL: '37i9dQZEVXbL0GavIqMTeb',
  PE: '37i9dQZEVXbJfdy5b0KP7W',
  BR: '37i9dQZEVXbMXbN3EUUhlg',
  GB: '37i9dQZEVXbLnolsZ8PSNw',
  FR: '37i9dQZEVXbIPWwFssbupI',
  DE: '37i9dQZEVXbJiZcmkrIHGU',
  IT: '37i9dQZEVXbIQnj7RRhdSX',
  CA: '37i9dQZEVXbKfIuOAZrk7G',
  JP: '37i9dQZEVXbKXQ4mDTEBXq',
}
const SPOTIFY_WEEKLY_MX = '37i9dQZEVXbKUoIkUXteF6'

// Mercados publicados en podcastcharts.byspotify.com/<mercado>/<lista>.
const PODCAST_MARKETS = new Set([
  'us', 'gb', 'mx', 'br', 'de', 'fr', 'es', 'it', 'ar', 'co', 'cl', 'pe',
  'ca', 'au', 'jp', 'in', 'id', 'ph', 'se', 'no', 'dk', 'fi', 'nl', 'pl',
  'ie', 'nz', 'at', 'ch',
])

export const COUNTRY_NAME = Object.fromEntries(COUNTRIES.map((c) => [c.code, c.name]))

// iso: 'MX', 'US'… o '' (mundial). Devuelve lo que necesita cada fuente.
export function regionFor(iso = 'MX') {
  const world = !iso
  const cc = world ? 'US' : iso
  const lang = world ? 'es-419' : LANG[cc] ?? 'en'
  const base = lang.split('-')[0]
  const wikiCode = WIKI_CODE[base] ?? base
  const lower = cc.toLowerCase()
  const podcastExact = !world && PODCAST_MARKETS.has(lower)
  return {
    id: iso,
    world,
    label: world ? 'Mundial' : COUNTRY_NAME[iso] ?? iso,
    hl: iso === 'MX' || world ? 'es' : base.slice(0, 2),
    gl: lower,
    newsLang: base,
    wiki: world ? 'es.wikipedia' : `${wikiCode}.wikipedia`,
    // Edición de Google Noticias: portada y búsquedas del país en su idioma.
    edition: `hl=${lang}&gl=${cc}&ceid=${cc}:${lang}`,
    apple: lower, // tienda de Apple Music / Podcasts
    youtube: cc, // regionCode de YouTube
    redditGeo: world ? null : cc, // geo_filter de r/popular
    wikiCountry: world ? null : iso, // top-per-country de Wikimedia (null = Wikipedia en inglés global)
    shopLang: SHOP_LANG[base] ?? 'en',
    spotifyDaily: SPOTIFY[iso] ?? SPOTIFY[''],
    spotifyWeekly: iso === 'MX' ? SPOTIFY_WEEKLY_MX : SPOTIFY[iso] ?? SPOTIFY[''],
    spotifyExact: world ? true : Boolean(SPOTIFY[iso]),
    podcastCountry: podcastExact ? lower : 'us',
    podcastExact,
    isLatam: !world && LANG[cc] === 'es-419',
  }
}
