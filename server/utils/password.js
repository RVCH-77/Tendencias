// Contraseñas con scrypt (incluido en Node, sin dependencias nativas).
//
// Nunca se guarda la contraseña: se guarda "scrypt$N$r$p$sal$hash". La sal es aleatoria por
// usuario, así que dos personas con la misma contraseña tienen hashes distintos. Los
// parámetros quedan dentro del texto para poder endurecerlos después sin invalidar los
// hashes viejos (needsRehash avisa cuándo conviene recalcular uno).

import { randomBytes, scrypt as scryptCb, timingSafeEqual } from 'node:crypto'
import { promisify } from 'node:util'

const scrypt = promisify(scryptCb)

// Valores recomendados por OWASP para scrypt (N=2^17, r=8, p=1): ~128 MB y unos 300 ms
// por intento, lo que hace muy lento probar contraseñas por fuerza bruta.
const PARAMS = { N: 2 ** 17, r: 8, p: 1 }
const KEY_LEN = 64
const maxmem = (p) => 256 * p.N * p.r // 2× la memoria que usa scrypt

export const MIN_LENGTH = 8

// Cada scrypt usa ~128 MB: como mucho 2 a la vez, los demás esperan su turno. Así muchos inicios
// de sesión simultáneos no se comen la memoria del servidor ni los hilos con que Node también
// resuelve las direcciones de las fuentes.
const MAX_CONCURRENT = 2
let running = 0
const waiting = []
async function limited(fn) {
  if (running >= MAX_CONCURRENT) await new Promise((resolve) => waiting.push(resolve))
  running++
  try {
    return await fn()
  } finally {
    running--
    waiting.shift()?.()
  }
}

export async function hashPassword(password) {
  const salt = randomBytes(16)
  const hash = await limited(() => scrypt(password.normalize('NFKC'), salt, KEY_LEN, { ...PARAMS, maxmem: maxmem(PARAMS) }))
  return ['scrypt', PARAMS.N, PARAMS.r, PARAMS.p, salt.toString('base64'), hash.toString('base64')].join('$')
}

export async function verifyPassword(password, stored) {
  const [alg, N, r, p, salt, hash] = String(stored).split('$')
  if (alg !== 'scrypt' || !hash) return false
  const params = { N: Number(N), r: Number(r), p: Number(p) }
  const expected = Buffer.from(hash, 'base64')
  const actual = await limited(() => scrypt(password.normalize('NFKC'), Buffer.from(salt, 'base64'), expected.length, { ...params, maxmem: maxmem(params) }))
  // Comparación en tiempo constante: no deja adivinar por cuánto tarda en fallar.
  return timingSafeEqual(actual, expected)
}

export function needsRehash(stored) {
  const [, N, r, p] = String(stored).split('$')
  return Number(N) !== PARAMS.N || Number(r) !== PARAMS.r || Number(p) !== PARAMS.p
}

// Hash válido de una contraseña que nadie tiene. Cuando el usuario no existe se verifica
// contra este para que la respuesta tarde lo mismo y no revele qué usuarios existen.
let dummy = null
export const dummyHash = () => (dummy ??= hashPassword(randomBytes(16).toString('hex')))

// Reglas mínimas. Devuelve el motivo del rechazo o null si la contraseña sirve.
export function passwordProblem(password, username = '') {
  if (typeof password !== 'string' || password.length < MIN_LENGTH) return `Debe tener al menos ${MIN_LENGTH} caracteres.`
  if (password.length > 200) return 'Es demasiado larga (máximo 200 caracteres).'
  if (username && password.toLowerCase().includes(username.toLowerCase())) return 'No debe contener el nombre de usuario.'
  if (new Set(password).size < 5) return 'Usa más variedad de caracteres.'
  return null
}
