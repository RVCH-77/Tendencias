// Modelo de la tabla login_log: bitácora de intentos de inicio de sesión. Solo acceso a datos.

import { randomUUID } from 'node:crypto'
import { query } from '../db/connection.js'

// reason: null si entró; 'no-user' | 'bad-password' | 'locked' si no; con la contraseña correcta,
// el motivo de services/accountState.js: 'deleted' | 'inactive' | 'pending' | 'unverified' | 'expired'.
// Recuperar con código: 'recovery' (cambió su contraseña), 'recovery-bad-code' o 'recovery-<motivo>'.
// Limpieza: lo anterior a `before` (ms).
export const removeBefore = (before) => query('DELETE FROM login_log WHERE at < ?', [before])

export const add = ({ username, ip, success, reason = null, at = Date.now() }) =>
  query('INSERT INTO login_log (id, username, ip, success, reason, at) VALUES (?, ?, ?, ?, ?, ?)', [randomUUID(), username, ip, success ? 1 : 0, reason, at])
