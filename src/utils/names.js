// Nombres de personas en la página: texto normalizado para buscar y sugerencia de usuario.

// Sin acentos, en minúsculas y sin signos (salvo los de usuario y correo: @ . _ -).
export const normalizeText = (s) =>
  String(s ?? '')
    .normalize('NFD')
    .replace(/\p{Diacritic}/gu, '')
    .toLowerCase()
    .replace(/[^\p{L}\p{N}@._-]+/gu, ' ')
    .replace(/\s+/g, ' ')
    .trim()

// ¿`text` (ya normalizado) contiene todas las palabras de la búsqueda, en cualquier orden?
// "lopez maria" encuentra a "María José López".
export function matchesSearch(text, query) {
  const words = normalizeText(query).split(' ').filter(Boolean)
  return words.every((w) => text.includes(w))
}

// Partículas que no cuentan como apellido: "Juan de la Cruz" → cruz.
const PARTICLES = new Set(['de', 'del', 'la', 'las', 'los', 'y', 'da', 'van', 'von'])

// Primera palabra útil de un nombre, apta para usuario: sin acentos, ñ → n, solo [a-z0-9].
function firstWord(name) {
  const words = normalizeText(name)
    .replace(/[^a-z0-9 ]/g, '')
    .split(' ')
    .filter((w) => w && !PARTICLES.has(w))
  return words[0] ?? ''
}

// Usuario sugerido: primer nombre + primer apellido ("María José López" → maria.lopez). Si ya
// existe (`taken`, en minúsculas; incluye cuentas eliminadas), agrega un número: maria.lopez2.
// '' si no hay suficiente para sugerir (mínimo 3 caracteres, como exige el servidor).
export function suggestUsername(firstName, lastName, taken = new Set()) {
  const base = [firstWord(firstName), firstWord(lastName)].filter(Boolean).join('.').slice(0, 46)
  if (base.length < 3) return ''
  if (!taken.has(base)) return base
  for (let n = 2; n < 1000; n++) if (!taken.has(`${base}${n}`)) return `${base}${n}`
  return ''
}
