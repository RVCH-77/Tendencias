// Registro de fuentes (todas enfocadas en México): nombre, color e ícono. El color es su
// "identidad" en toda la app. La paleta validada para daltonismo tiene 8 colores en orden
// fijo, así que las redes sociales (Reddit, TikTok, Instagram, X, Facebook) comparten una
// sola identidad ("Redes sociales"); cada tarjeta muestra el logo de su red.
import { siApple, siFacebook, siGoogle, siGooglenews, siInstagram, siReddit, siSpotify, siTiktok, siWikipedia, siX, siYoutube } from 'simple-icons'

const SEARCH_ICON =
  'M10 2a8 8 0 0 1 6.32 12.9l5.39 5.4-1.41 1.41-5.4-5.39A8 8 0 1 1 10 2zm0 2a6 6 0 1 0 0 12 6 6 0 0 0 0-12z'
// Burbujas de conversación (Material Icons "forum", licencia Apache 2.0)
const SOCIAL_ICON =
  'M21 6h-2v9H6v2c0 .55.45 1 1 1h11l4 4V7c0-.55-.45-1-1-1zm-4 6V3c0-.55-.45-1-1-1H3c-.55 0-1 .45-1 1v14l4-4h10c.55 0 1-.45 1-1z'

export const SOURCES = {
  google: { name: 'Google Tendencias', short: 'Google', color: 'var(--series-1)', icon: siGoogle.path, home: 'https://trends.google.com/trending?geo=MX' },
  social: { name: 'Redes sociales', short: 'Redes', color: 'var(--series-2)', icon: SOCIAL_ICON, home: 'https://www.tiktok.com/explore' },
  news: { name: 'Google Noticias', short: 'Noticias', color: 'var(--series-3)', icon: siGooglenews.path, home: 'https://news.google.com/home?hl=es-419&gl=MX&ceid=MX:es-419' },
  wikipedia: { name: 'Wikipedia', short: 'Wikipedia', color: 'var(--series-4)', icon: siWikipedia.path, home: 'https://es.wikipedia.org' },
  suggest: { name: 'Autocompletado de Google', short: 'Búsquedas', color: 'var(--series-5)', icon: SEARCH_ICON, home: 'https://www.google.com.mx' },
  spotify: { name: 'Spotify', short: 'Spotify', color: 'var(--series-6)', icon: siSpotify.path, home: 'https://open.spotify.com/playlist/37i9dQZEVXbO3qyFxbkOE1' },
  apple: { name: 'Apple Music y Podcasts', short: 'Apple', color: 'var(--series-7)', icon: siApple.path, home: 'https://music.apple.com/mx/browse' },
  youtube: { name: 'YouTube', short: 'YouTube', color: 'var(--series-8)', icon: siYoutube.path, home: 'https://www.youtube.com' },
}

// Logos de cada red dentro de la identidad "Redes sociales".
export const NETWORK_ICONS = {
  reddit: siReddit.path,
  tiktok: siTiktok.path,
  instagram: siInstagram.path,
  x: siX.path,
  facebook: siFacebook.path,
}

export const SOURCE_IDS = Object.keys(SOURCES).filter((id) => id !== 'wikipedia')
