// Modelo de la tabla saved_queries: las consultas guardadas de cada usuario. Solo acceso a datos.
// Todas las operaciones van acotadas al usuario dueño (user_id): nadie toca las de otro.

import { randomUUID } from 'node:crypto'
import { query } from '../db/connection.js'
import { guid, num } from './helpers.js'

function toSaved(row) {
  if (!row) return null
  let params = {}
  try {
    params = JSON.parse(row.params)
  } catch {
    // fila dañada: se muestra sin parámetros
  }
  return { id: guid(row.id), intId: num(row.int_id), name: row.name, kind: row.kind, params, createdAt: num(row.created_at), openedAt: num(row.opened_at) }
}

const COLUMNS = 'id, int_id, name, kind, params, created_at, opened_at'

export async function listByUser(userId) {
  return (await query(`SELECT ${COLUMNS} FROM saved_queries WHERE user_id = ? ORDER BY created_at DESC`, [userId])).map(toSaved)
}

export async function findById(userId, id) {
  const [row] = await query(`SELECT ${COLUMNS} FROM saved_queries WHERE user_id = ? AND id = ?`, [userId, id])
  return toSaved(row)
}

export async function findByKey(userId, paramsKey) {
  const [row] = await query(`SELECT ${COLUMNS} FROM saved_queries WHERE user_id = ? AND params_key = ?`, [userId, paramsKey])
  return toSaved(row)
}

export async function countByUser(userId) {
  const [row] = await query('SELECT COUNT(*) AS n FROM saved_queries WHERE user_id = ?', [userId])
  return Number(row.n)
}

export async function create({ userId, name, kind, params, paramsKey, at = Date.now() }) {
  const id = randomUUID()
  await query('INSERT INTO saved_queries (id, user_id, name, kind, params, params_key, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)', [
    id,
    userId,
    name,
    kind,
    JSON.stringify(params),
    paramsKey,
    at,
  ])
  return id
}

// .affected = 0 si no existe o no es de ese usuario.
export const rename = (userId, id, name) => query('UPDATE saved_queries SET name = ? WHERE user_id = ? AND id = ?', [name, userId, id])
export const remove = (userId, id) => query('DELETE FROM saved_queries WHERE user_id = ? AND id = ?', [userId, id])
export const touch = (userId, id, at = Date.now()) => query('UPDATE saved_queries SET opened_at = ? WHERE user_id = ? AND id = ?', [at, userId, id])
