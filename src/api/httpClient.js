// Cliente HTTP centralizado para los módulos de `src/features/*`.
// Reutiliza el manejo de sesión (401), permisos (403) y límites (429) de `src/lib/http.js`.
import { RateLimitError, fetchOk, fetchedAt } from './http.js'

export { RateLimitError, fetchOk, fetchedAt }

export async function apiJson(url, options = {}) {
  const res = await fetchOk(url, options)
  const data = await res.json()
  return { data, fetchedAt: fetchedAt(res), response: res }
}
