// Dirección del intermediario de datos (las rutas /api/…).
//
// Si se define VITE_API_BASE explícitamente al compilar, se usa ese valor.
// Si queda vacía, se detecta automáticamente según la ruta donde se abrió la app:
//   - Puerto dedicado en raíz ("/" o "/dist/")               → ""            (/api/…)
//   - Subcarpeta ("/tendencias/" o "/tendencias/dist/")      → "/tendencias" (/tendencias/api/…)
// El `?.` y typeof window permiten ejecutar pruebas en Node sin navegador.
function detectBase() {
  const env = (import.meta.env?.VITE_API_BASE ?? '').trim().replace(/\/+$/, '')
  if (env) return env
  if (typeof window === 'undefined') return ''
  return window.location.pathname
    .replace(/\/index\.html$/i, '')
    .replace(/\/+$/, '')
    .replace(/\/dist$/i, '')
}

const BASE = detectBase()

export const api = (path) => BASE + path
