// Modelo de la tabla roles. Solo acceso a datos.

import { randomUUID } from 'node:crypto'
import { query } from '../db/connection.js'
import { guid, num } from './helpers.js'

const toRole = (row) =>
  row && {
    id: guid(row.id),
    intId: num(row.int_id),
    name: row.name,
    description: row.description ?? null,
    isSystem: Boolean(row.is_system),
  }

export async function findByName(name) {
  const [row] = await query('SELECT id, int_id, name, description, is_system FROM roles WHERE name = ?', [name])
  return toRole(row) ?? null
}

export async function list() {
  return (await query('SELECT id, int_id, name, description, is_system FROM roles ORDER BY name')).map(toRole)
}

export async function create({ name, description = null, isSystem = false }) {
  const id = randomUUID()
  await query('INSERT INTO roles (id, name, description, is_system) VALUES (?, ?, ?, ?)', [id, name, description, isSystem ? 1 : 0])
  return id
}

export const setDescription = (id, description) => query('UPDATE roles SET description = ? WHERE id = ?', [description, id])

// Sus filas de role_permissions se borran solas (ON DELETE CASCADE).
export const remove = (id) => query('DELETE FROM roles WHERE id = ?', [id])
