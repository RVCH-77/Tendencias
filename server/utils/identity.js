// Reglas para identificar a una persona al iniciar sesión: nombre de usuario o correo.
//
// La distinción es por la "@": los nombres de usuario no la pueden llevar (USERNAME_RE), así
// que todo lo que tenga "@" es un correo y no hay ambigüedad posible. Ambos se guardan y se
// comparan en minúsculas y sin espacios, para que "Juan@Correo.com" y "juan@correo.com" sean
// la misma cuenta.

export const USERNAME_RE = /^[a-z0-9._-]{3,50}$/
// Validación práctica (no el RFC completo): algo@dominio.ext, sin espacios.
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/
export const EMAIL_MAX = 254

export const normalize = (value) => String(value ?? '').trim().toLowerCase()
export const isEmail = (identifier) => identifier.includes('@')

// Devuelve el motivo del rechazo o null si el correo sirve. Recibe el valor ya normalizado.
export function emailProblem(email) {
  if (email.length > EMAIL_MAX) return `Es demasiado largo (máximo ${EMAIL_MAX} caracteres).`
  if (!EMAIL_RE.test(email)) return 'No parece un correo válido (ejemplo: nombre@dominio.com).'
  return null
}
