// Modelo de las tablas permissions y role_permissions (qué permisos tiene cada rol).
// Solo acceso a datos.

import { randomUUID } from 'node:crypto'
import { query } from '../db/connection.js'
import { guid, num } from './helpers.js'

const toPermission = (row) => row && { id: guid(row.id), intId: num(row.int_id), code: row.code, description: row.description ?? null }

export async function list() {
  return (await query('SELECT id, int_id, code, description FROM permissions ORDER BY code')).map(toPermission)
}

export async function findByCode(code) {
  const [row] = await query('SELECT id, int_id, code, description FROM permissions WHERE code = ?', [code])
  return toPermission(row) ?? null
}

export async function create({ code, description = null }) {
  const id = randomUUID()
  await query('INSERT INTO permissions (id, code, description) VALUES (?, ?, ?)', [id, code, description])
  return id
}

export const setDescription = (id, description) => query('UPDATE permissions SET description = ? WHERE id = ?', [description, id])

// Códigos de permiso del rol de un usuario (users → role_permissions → permissions).
export async function codesForUser(userId) {
  const rows = await query(
    `SELECT p.code FROM users u
       JOIN role_permissions rp ON rp.role_id = u.role_id
       JOIN permissions p ON p.id = rp.permission_id
      WHERE u.id = ?`,
    [userId],
  )
  return rows.map((r) => r.code).sort()
}

// Todas las asignaciones rol → permiso, como [{ roleId, code }].
export async function grants() {
  const rows = await query('SELECT rp.role_id, p.code FROM role_permissions rp JOIN permissions p ON p.id = rp.permission_id ORDER BY p.code')
  return rows.map((r) => ({ roleId: guid(r.role_id), code: r.code }))
}

// Da un permiso a un rol (si ya lo tenía, no hace nada).
export async function grant(roleId, permissionId) {
  const [has] = await query('SELECT 1 AS x FROM role_permissions WHERE role_id = ? AND permission_id = ?', [roleId, permissionId])
  if (!has) await query('INSERT INTO role_permissions (id, role_id, permission_id) VALUES (?, ?, ?)', [randomUUID(), roleId, permissionId])
}

export const revoke = (roleId, permissionId) => query('DELETE FROM role_permissions WHERE role_id = ? AND permission_id = ?', [roleId, permissionId])
