// Modelo de la tabla sessions. Se guarda el SHA-256 del token, nunca el token: quien lea la
// tabla no puede usarla para hacerse pasar por nadie. Solo acceso a datos.

import { randomUUID } from 'node:crypto'
import { query } from '../db/connection.js'
import { guid } from './helpers.js'

export const create = ({ tokenHash, userId, createdAt, expiresAt, ip, userAgent }) =>
  query('INSERT INTO sessions (id, token_hash, user_id, created_at, expires_at, ip, user_agent) VALUES (?, ?, ?, ?, ?, ?, ?)', [
    randomUUID(),
    tokenHash,
    userId,
    createdAt,
    expiresAt,
    ip,
    userAgent,
  ])

// Sesión vigente cuyo usuario sigue activo y aprobado, o null.
export async function findActive(tokenHash, now) {
  const [row] = await query(
    `SELECT s.user_id, s.expires_at
       FROM sessions s JOIN users u ON u.id = s.user_id
      WHERE s.token_hash = ? AND s.expires_at > ? AND u.is_active = 1 AND u.approved_at IS NOT NULL`,
    [tokenHash, now],
  )
  return row ? { userId: guid(row.user_id), expiresAt: Number(row.expires_at) } : null
}

export const remove = (tokenHash) => query('DELETE FROM sessions WHERE token_hash = ?', [tokenHash])
export const removeByUser = (userId) => query('DELETE FROM sessions WHERE user_id = ?', [userId])
export const removeExpired = (now) => query('DELETE FROM sessions WHERE expires_at < ?', [now])
