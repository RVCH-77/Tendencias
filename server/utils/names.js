// Nombres de personas: nombres + apellidos (en México, ambos apellidos van juntos en uno),
// nombre completo para mostrar y nombre normalizado para buscar.
//
// users.normalized_name lo arma normalizedName: SOLO nombres y apellidos, sin acentos y en
// minúsculas (usuario y correo tienen sus propias columnas). Se recalcula cada vez que cambian
// los nombres (services/userService.js → setNames); nadie lo edita a mano. Así "jose" encuentra
// a "José" igual en MySQL que en SQL Server.

export const NAME_MAX = 100
export const SEARCH_MAX = 600

// Sin espacios de más; '' si no es texto.
export const cleanName = (raw) => (typeof raw === 'string' ? raw.trim().replace(/\s+/g, ' ').slice(0, NAME_MAX) : '')

// "Nombres Apellidos" (cabe en users.display_name), o null si no hay ninguno.
export const fullName = (first, last) => [first, last].filter(Boolean).join(' ').slice(0, NAME_MAX) || null

// Para nombres que venían en un solo campo: la primera palabra a nombres, el resto a apellidos.
export function splitFullName(full) {
  const words = cleanName(full).split(' ').filter(Boolean)
  return { first: words[0] ?? '', last: words.slice(1).join(' ') }
}

// "María José Núñez" → "maria jose nunez": sin acentos, en minúsculas, sin signos.
export function normalizedName(first, last) {
  return [first, last]
    .filter(Boolean)
    .join(' ')
    .normalize('NFD')
    .replace(/\p{Diacritic}/gu, '')
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, ' ')
    .trim()
    .slice(0, SEARCH_MAX)
}
