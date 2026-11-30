// Modelo de la tabla auth_tokens: tokens de un solo uso que viajan por correo ('verify' para
// confirmar el correo, 'reset' para restablecer la contraseña). Solo acceso a datos; se guarda
// el SHA-256 del token, nunca el token.

import { randomUUID } from 'node:crypto'
import { query } from '../db/connection.js'
import { guid } from './helpers.js'

export const create = ({ userId, purpose, tokenHash, createdAt, expiresAt, ip }) =>
  query('INSERT INTO auth_tokens (id, user_id, purpose, token_hash, created_at, expires_at, ip) VALUES (?, ?, ?, ?, ?, ?, ?)', [
    randomUUID(),
    userId,
    purpose,
    tokenHash,
    createdAt,
    expiresAt,
    ip,
  ])

// Token vigente y sin usar, o null. No lo gasta (para validar antes de actuar).
export async function findValid(tokenHash, purpose, now) {
  const [row] = await query('SELECT user_id FROM auth_tokens WHERE token_hash = ? AND purpose = ? AND used_at IS NULL AND expires_at > ?', [tokenHash, purpose, now])
  return row ? { userId: guid(row.user_id) } : null
}

// Gasta el token en una sola operación: devuelve true solo a la primera petición que lo usa,
// aunque lleguen dos al mismo tiempo.
export async function consume(tokenHash, purpose, now) {
  const result = await query('UPDATE auth_tokens SET used_at = ? WHERE token_hash = ? AND purpose = ? AND used_at IS NULL AND expires_at > ?', [now, tokenHash, purpose, now])
  return result.affected === 1
}

// Invalida los tokens pendientes de un usuario para un propósito (p. ej. tras cambiar la contraseña).
export const invalidateAll = (userId, purpose, now) =>
  query('UPDATE auth_tokens SET used_at = ? WHERE user_id = ? AND purpose = ? AND used_at IS NULL', [now, userId, purpose])

// Cuántos tokens se emitieron a un usuario desde `since` (para limitar envíos de correo).
export async function countSince(userId, purpose, since) {
  const [row] = await query('SELECT COUNT(*) AS n FROM auth_tokens WHERE user_id = ? AND purpose = ? AND created_at > ?', [userId, purpose, since])
  return Number(row.n)
}

// Limpieza: borra los vencidos hace más de un día.
export const removeExpired = (now) => query('DELETE FROM auth_tokens WHERE expires_at < ?', [now - 86_400_000])
