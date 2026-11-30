// Contenido oficial de Spotify insertado. Su API ya no da acceso a sus listas para apps
// nuevas, pero su reproductor y su sitio de listas de podcasts sí se pueden insertar sin
// cuenta. Como son iframes, su contenido no entra en "Se repite en varias fuentes".
export const SPOTIFY_PLAYLISTS = {
  daily: '37i9dQZEVXbO3qyFxbkOE1', // Top 50 - México (diario)
  weekly: '37i9dQZEVXbKUoIkUXteF6', // Top Songs - México (semanal)
}

export const PODCAST_CHARTS = [
  { value: 'top-podcasts', label: 'Top' },
  { value: 'trending', label: 'En tendencia' },
]

export default function SpotifyEmbed({ playlist }) {
  return (
    <iframe
      key={playlist}
      className="spotify-embed"
      title="Lista de Spotify"
      src={`https://open.spotify.com/embed/playlist/${playlist}?utm_source=generator&theme=0`}
      allow="autoplay; clipboard-write; encrypted-media; fullscreen; picture-in-picture"
      loading="lazy"
    />
  )
}

// Listas oficiales de podcasts de Spotify por país (podcastcharts.byspotify.com/<país>/<lista>).
export function SpotifyPodcastCharts({ chart, country = 'mx' }) {
  return (
    <iframe
      key={`${country}:${chart}`}
      className="spotify-embed"
      title="Podcasts en Spotify"
      src={`https://podcastcharts.byspotify.com/${country}/${chart}`}
      loading="lazy"
    />
  )
}
