// Módulo de dominio BUSCAR (búsqueda por zona geográfica o por tema + catálogo de plataformas prioritarias).
export { default as TopicView } from '../../views/TopicView.jsx'
export { default as SearchesView } from '../../views/SearchesView.jsx'
export { default as StatesView } from '../../views/StatesView.jsx'

export const SEARCH_MODES = Object.freeze([
  { id: 'zone', label: 'Qué buscan en una zona geográfica' },
  { id: 'topic', label: 'Buscar tema' },
])

// Plataformas priorizadas por el negocio (sin Reddit): Google, Meta y TikTok.
export const PRIORITY_PLATFORMS = Object.freeze([
  { id: 'all', label: 'Todas las fuentes activas', group: 'all', connected: true },
  { id: 'google', label: 'Google (Trends / Búsquedas)', group: 'google', connected: true },
  { id: 'youtube', label: 'YouTube', group: 'google', connected: true },
  { id: 'meta_instagram', label: 'Instagram (Meta)', group: 'meta', connected: false, statusNote: 'Pendiente de API comercial' },
  { id: 'meta_facebook', label: 'Facebook (Meta)', group: 'meta', connected: false, statusNote: 'Pendiente de API comercial' },
  { id: 'tiktok', label: 'TikTok', group: 'tiktok', connected: false, statusNote: 'Pendiente de API comercial' },
])
