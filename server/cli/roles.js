// Administración de roles y permisos desde la terminal. Las reglas viven en
// services/roleService.js; este archivo solo lee argumentos y muestra resultados.
//
//   npm run role -- list                          roles, cuántos usuarios y qué permisos tienen
//   npm run role -- permissions                   catálogo de permisos disponibles
//   npm run role -- add <rol> [--desc "Descripción"]
//   npm run role -- grant <rol> <permiso> […]     da uno o varios permisos al rol
//   npm run role -- revoke <rol> <permiso> […]    se los quita
//   npm run role -- delete <rol>                  solo si ningún usuario lo tiene
//
// El rol admin es de sistema: no se puede borrar ni quitarle permisos.
// Los usuarios con sesión abierta ven el cambio en menos de un minuto.

import * as roleService from '../services/roleService.js'
import { parseArgs, runCli } from './prompt.js'

runCli(async () => {
  const args = parseArgs()
  const { cmd, name, rest } = args

  switch (cmd) {
    case 'list':
      for (const r of await roleService.listRoles()) {
        console.log(`\n${r.name}${r.isSystem ? ' (sistema)' : ''} · ${r.users} usuario${r.users === 1 ? '' : 's'} · ${r.description ?? ''}`)
        console.log(`  ${r.permissions.join(', ') || '(sin permisos)'}`)
      }
      break
    case 'permissions':
      console.table((await roleService.listPermissions()).map((p) => ({ permiso: p.code, 'qué permite': p.description })))
      break
    case 'add': {
      const role = await roleService.createRole(name, args.option('--desc') ?? null)
      console.log(`✓ Rol "${role}" creado sin permisos. Agrégale con: npm run role -- grant ${role} <permiso> …`)
      break
    }
    case 'grant':
      await roleService.grant(name, rest)
      console.log(`✓ "${name}" ahora tiene: ${rest.join(', ')}`)
      break
    case 'revoke':
      await roleService.revoke(name, rest)
      console.log(`✓ A "${name}" se le quitó: ${rest.join(', ')}`)
      break
    case 'delete':
      await roleService.deleteRole(name)
      console.log(`✓ Rol "${name}" borrado`)
      break
    default:
      console.log('Uso: npm run role -- list | permissions | add <rol> | grant|revoke <rol> <permiso> … | delete <rol>')
      process.exitCode = 1
  }
})
