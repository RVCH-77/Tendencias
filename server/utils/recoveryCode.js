// Códigos de recuperación: la forma de restablecer la contraseña sin correo. Cada cuenta tiene
// uno; la página se lo muestra una sola vez al usuario para que lo guarde, y sirve una sola vez.
//
//   K7QM-3XRP-9DWA-T2HF   16 caracteres de un alfabeto de 32 (base32 de Crockford) = 80 bits
//
// Con 80 bits no se puede adivinar ni probando en línea (hay límite por IP) ni con una copia de
// la base, así que basta con guardar su SHA-256 (como los tokens de sesión). Al escribirlo se
// ignoran mayúsculas, espacios y guiones, y se aceptan O/I/L por 0/1/1: las letras que se
// confunden no forman parte del alfabeto.

import { createHash, randomInt, timingSafeEqual } from 'node:crypto'

const ALPHABET = '0123456789ABCDEFGHJKMNPQRSTVWXYZ' // sin I, L, O, U
const LENGTH = 16

export function generateCode() {
  let raw = ''
  for (let i = 0; i < LENGTH; i++) raw += ALPHABET[randomInt(ALPHABET.length)]
  return raw.match(/.{4}/g).join('-')
}

// Forma canónica de lo que escribió la persona, o null si no puede ser un código.
export function normalizeCode(input) {
  if (typeof input !== 'string') return null
  const raw = input.toUpperCase().replace(/[\s-]/g, '').replace(/O/g, '0').replace(/[IL]/g, '1')
  return raw.length === LENGTH && [...raw].every((c) => ALPHABET.includes(c)) ? raw : null
}

export const hashCode = (code) => createHash('sha256').update(normalizeCode(code) ?? '').digest('hex')

// ¿El código escrito corresponde al hash guardado? Comparación en tiempo constante.
export function codeMatches(input, storedHash) {
  if (!storedHash || !normalizeCode(input)) return false
  return timingSafeEqual(Buffer.from(hashCode(input)), Buffer.from(storedHash))
}
