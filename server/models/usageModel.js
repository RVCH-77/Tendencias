// Modelo de la tabla usage_log: las consultas de cada usuario por día (para el límite diario).
// Solo acceso a datos.

import { randomUUID } from 'node:crypto'
import { query } from '../db/connection.js'
import { guid } from './helpers.js'

// Limpieza: los días anteriores a `day` ('AAAA-MM-DD').
export const removeBefore = (day) => query('DELETE FROM usage_log WHERE day < ?', [day])

export async function exists(userId, day, kind, subject) {
  const [row] = await query('SELECT 1 AS x FROM usage_log WHERE user_id = ? AND day = ? AND kind = ? AND subject = ?', [userId, day, kind, subject])
  return Boolean(row)
}

// false si ya estaba (otra petición igual ganó la carrera: la llave única lo impide).
export async function add({ userId, day, kind, subject, at = Date.now() }) {
  try {
    await query('INSERT INTO usage_log (id, user_id, day, kind, subject, at) VALUES (?, ?, ?, ?, ?, ?)', [randomUUID(), userId, day, kind, subject, at])
    return true
  } catch (e) {
    if (/duplicate|unique|uq_usage_log/i.test(e.message)) return false
    throw e
  }
}

export async function countDay(userId, day) {
  const [row] = await query('SELECT COUNT(*) AS n FROM usage_log WHERE user_id = ? AND day = ?', [userId, day])
  return Number(row.n)
}

// Consultas de ese día por usuario: Map(userId → n). Para la lista del panel.
export async function countsForDay(day) {
  const rows = await query('SELECT user_id, COUNT(*) AS n FROM usage_log WHERE day = ? GROUP BY user_id', [day])
  return new Map(rows.map((r) => [guid(r.user_id), Number(r.n)]))
}
