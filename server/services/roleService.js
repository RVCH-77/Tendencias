// Roles y permisos: reglas de negocio (el rol de sistema no se toca, no se borra un rol en uso…).
// Lo usan la CLI (cli/roles.js), el panel de administración (controllers/adminController.js) y
// la migración (db/migrate.js). Lanza AppError si algo no procede.

import { DEFAULT_ROLES, PERMISSIONS } from '../config/permissions.js'
import * as Permission from '../models/permissionModel.js'
import * as Role from '../models/roleModel.js'
import * as User from '../models/userModel.js'
import { badRequest, conflict, notFound } from '../utils/errors.js'
import { normalize } from '../utils/identity.js'
import * as SessionCache from './sessionCache.js'

const ROLE_RE = /^[a-z0-9_-]{3,30}$/

async function getRole(raw) {
  const role = await Role.findByName(normalize(raw))
  if (!role) throw notFound(`No existe el rol "${raw ?? ''}" (ver npm run role -- list)`)
  return role
}

// ids de los permisos pedidos; falla si alguno no existe en el catálogo.
async function permissionIds(codes) {
  if (!codes.length) throw badRequest('Indica al menos un permiso')
  const all = new Map((await Permission.list()).map((p) => [p.code, p.id]))
  const unknown = codes.filter((c) => !all.has(c))
  if (unknown.length) throw badRequest(`Permisos desconocidos: ${unknown.join(', ')}`)
  return codes.map((c) => all.get(c))
}

// Roles con sus permisos y cuántos usuarios tiene cada uno.
export async function listRoles() {
  const [roles, grants, users] = await Promise.all([Role.list(), Permission.grants(), User.list()])
  return roles.map((r) => ({
    ...r,
    permissions: grants.filter((g) => g.roleId === r.id).map((g) => g.code),
    users: users.filter((u) => u.roleId === r.id).length,
  }))
}

export const listPermissions = () => Permission.list()

export async function createRole(rawName, description = null) {
  const name = normalize(rawName)
  if (!ROLE_RE.test(name)) throw badRequest('El nombre del rol: 3 a 30 caracteres, solo letras minúsculas, números, guion y guion bajo')
  if (await Role.findByName(name)) throw conflict(`El rol "${name}" ya existe`)
  await Role.create({ name, description })
  return name
}

export async function grant(roleName, codes) {
  const role = await getRole(roleName)
  for (const id of await permissionIds(codes)) await Permission.grant(role.id, id)
}

export async function revoke(roleName, codes) {
  const role = await getRole(roleName)
  if (role.isSystem) throw badRequest(`"${role.name}" es un rol de sistema: siempre tiene todos los permisos`)
  for (const id of await permissionIds(codes)) await Permission.revoke(role.id, id)
}

export async function deleteRole(roleName) {
  const role = await getRole(roleName)
  if (role.isSystem) throw badRequest(`"${role.name}" es un rol de sistema y no se puede borrar`)
  const n = await User.countByRole(role.id)
  if (n > 0) throw conflict(`${n} usuario(s) tienen el rol "${role.name}". Asígnales otro rol antes de borrarlo.`)
  await Role.remove(role.id)
}

const cleanDescription = (raw) => (typeof raw === 'string' ? raw.trim().slice(0, 200) || null : null)

// Desde el panel: rol nuevo con su descripción y permisos.
export async function createRoleWith({ name, description, permissions = [] }) {
  const ids = await permissionIds(permissions) // antes de crear nada: si falla, no queda un rol a medias
  const created = await createRole(name, cleanDescription(description))
  const role = await getRole(created)
  for (const id of ids) await Permission.grant(role.id, id)
  return created
}

// Desde el panel: deja el rol con esta descripción y EXACTAMENTE estos permisos. Al rol de sistema
// solo se le cambia la descripción (siempre tiene todos). El cambio aplica al instante en este
// servidor; con varios procesos, en lo que dura la caché de sesiones.
export async function updateRole({ name, description, permissions = [] }) {
  const role = await getRole(name)
  await Role.setDescription(role.id, cleanDescription(description))
  if (role.isSystem) return
  const wanted = new Set(await permissionIds(permissions))
  const all = await Permission.list()
  const current = new Set((await Permission.grants()).filter((g) => g.roleId === role.id).map((g) => all.find((p) => p.code === g.code).id))
  for (const id of wanted) if (!current.has(id)) await Permission.grant(role.id, id)
  for (const id of current) if (!wanted.has(id)) await Permission.revoke(role.id, id)
  SessionCache.clear()
}

// Da de alta el catálogo de config/permissions.js. Los permisos iniciales de un rol solo se
// ponen al crearlo (para no deshacer cambios posteriores), salvo en los de sistema, que
// siempre reciben todos. Lo llama la migración.
export async function syncCatalog() {
  const added = new Set() // permisos que no existían: se dan a los roles que los traen por omisión
  for (const p of PERMISSIONS) {
    const found = await Permission.findByCode(p.code)
    if (found) await Permission.setDescription(found.id, p.description)
    else {
      await Permission.create(p)
      added.add(p.code)
    }
  }
  const ids = new Map((await Permission.list()).map((p) => [p.code, p.id]))
  for (const r of DEFAULT_ROLES) {
    let role = await Role.findByName(r.name)
    const isNew = !role
    if (isNew) role = { id: await Role.create({ name: r.name, description: r.description, isSystem: r.system }) }
    const codes = isNew || r.system ? r.permissions : r.permissions.filter((c) => added.has(c))
    for (const code of codes) await Permission.grant(role.id, ids.get(code))
  }
}
