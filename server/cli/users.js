// Administración de usuarios desde la terminal. No hay registro público en la página: las
// cuentas solo se crean aquí, con acceso al servidor. Las reglas viven en services/userService.js;
// este archivo solo lee argumentos, pide la contraseña y muestra resultados.
//
//   npm run user -- add <usuario> [--email <correo>] [--role <rol>] [--first "Nombres"] [--last "Apellidos"]
//                                            (o --name "Nombres Apellidos": la primera palabra va a nombres)
//                                            (rol por omisión: lector; el correo es opcional)
//   npm run user -- email <usuario> <correo> agrega o cambia el correo (con él también puede entrar)
//   npm run user -- email <usuario> --remove quita el correo
//   npm run user -- role <usuario> <rol>    cambia el rol (ver roles con npm run role -- list)
//   npm run user -- rename <usuario> <nuevo>   cambia el nombre con el que entra
//   npm run user -- passwd <usuario>        cambia la contraseña (y cierra sus sesiones)
//   npm run user -- recovery <usuario>      código de recuperación nuevo, para quien perdió el suyo
//   npm run user -- disable <usuario>       impide entrar (y cierra sus sesiones)
//   npm run user -- enable <usuario>
//   npm run user -- delete <usuario>        elimina la cuenta (no entra; conserva su historial)
//   npm run user -- restore <usuario>       restaura una cuenta eliminada
//   npm run user -- license <usuario> <AAAA-MM-DD|none>   vencimiento de la licencia
//   npm run user -- limit <usuario> <n|none>              consultas por día
//   npm run user -- unlock <usuario>        quita el bloqueo por intentos fallidos
//   npm run user -- approve <usuario> [--role <rol>] [--license <AAAA-MM-DD|none>] [--limit <n|none>]
//                                            aprueba una solicitud (sin opciones: lector, 1 año, 100/día)
//   npm run user -- reject <usuario>        rechaza una solicitud (no la borra; se puede aprobar después)
//   npm run user -- purge <usuario>         borra del todo una solicitud rechazada
//   npm run user -- list [--pending]        usuarios (sin los eliminados), o solo los registros por aprobar
//   npm run user -- list --deleted          solo los eliminados
//
// La contraseña se pide sin mostrarla en pantalla; nunca va en la línea de comandos (quedaría
// en el historial de la terminal).

import { DEFAULT_ROLE } from '../config/permissions.js'
import * as accountService from '../services/accountService.js'
import * as userService from '../services/userService.js'
import { askNewPassword, parseArgs, runCli } from './prompt.js'

const USAGE = 'Uso: npm run user -- add|passwd|recovery|disable|enable|unlock|delete|restore|approve|reject|purge <usuario>   ·   license <usuario> <AAAA-MM-DD|none>   ·   limit <usuario> <n|none>   ·   role <usuario> <rol>   ·   rename <usuario> <nuevo>   ·   email <usuario> <correo>   ·   list [--pending|--deleted]'
const fmt = (ms) => (ms ? new Date(ms).toLocaleString('es-MX') : '—')

runCli(async () => {
  const args = parseArgs()
  const { cmd, name } = args
  if (cmd !== 'list' && !name && cmd !== undefined) {
    console.log(USAGE)
    process.exitCode = 1
    return
  }

  switch (cmd) {
    case 'add': {
      // Primero se valida todo lo demás, para no pedir la contraseña en vano.
      const data = await userService.checkNewUser({ username: name, email: args.has('--email') ? (args.option('--email') ?? '') : null, role: args.option('--role') ?? DEFAULT_ROLE })
      const password = await askNewPassword((p) => userService.validPassword(p, data.username))
      await userService.createUser({ username: name, email: data.email, role: data.role.name, firstName: args.option('--first'), lastName: args.option('--last'), displayName: args.option('--name') ?? null, password })
      console.log(`✓ Usuario "${data.username}" creado con el rol ${data.role.name}${data.email ? ` · puede entrar también con ${data.email}` : ''}`)
      break
    }
    case 'email': {
      const remove = args.rest[0] === '--remove'
      const email = await userService.setEmail(name, remove ? null : (args.rest[0] ?? ''))
      console.log(remove ? `✓ "${name}" ya no tiene correo; entra solo con su nombre de usuario` : `✓ "${name}" puede entrar también con ${email}`)
      break
    }
    case 'role': {
      const role = await userService.setRole(name, args.rest[0] ?? '')
      console.log(`✓ "${name}" ahora tiene el rol ${role.name} (si tiene una sesión abierta, se aplica en menos de un minuto)`)
      break
    }
    case 'passwd': {
      const user = await userService.getByUsername(name)
      const password = await askNewPassword((p) => userService.validPassword(p, user.username))
      await userService.changePassword(name, password)
      console.log(`✓ Contraseña de "${user.username}" actualizada; sus sesiones abiertas se cerraron`)
      break
    }
    case 'recovery': {
      const user = await userService.getByUsername(name)
      const code = await accountService.issueRecoveryCode(user.id)
      console.log(`✓ Código de recuperación nuevo para "${user.username}" (el anterior ya no sirve):\n\n    ${code}\n`)
      console.log('  Dáselo en persona o por un medio privado. Con él restablece su contraseña en "¿Olvidaste tu contraseña?";')
      console.log('  sirve una sola vez. No se puede volver a mostrar: si se pierde, genera otro.')
      break
    }
    case 'disable':
      await userService.setActive(name, false)
      console.log(`✓ "${name}" deshabilitado`)
      break
    case 'delete':
      await userService.removeUser(name)
      console.log(`✓ "${name}" eliminado; se restaura con: npm run user -- restore ${name}`)
      break
    case 'rename': {
      const renamed = await userService.rename(name, args.rest[0] ?? '')
      console.log(renamed === name ? `"${name}" ya se llamaba así` : `✓ "${name}" ahora entra como "${renamed}"`)
      break
    }
    case 'restore':
      await userService.restoreUser(name)
      console.log(`✓ "${name}" restaurado`)
      break
    case 'license': {
      const date = args.rest[0] === 'none' ? null : (args.rest[0] ?? '')
      await userService.setLicense(name, date)
      console.log(date ? `✓ La licencia de "${name}" vence el ${date} (al final del día, hora de México)` : `✓ "${name}" sin vencimiento`)
      break
    }
    case 'limit': {
      const n = args.rest[0] === 'none' ? null : (args.rest[0] ?? '')
      await userService.setDailyLimit(name, n)
      console.log(n ? `✓ "${name}": ${n} consultas por día` : `✓ "${name}" sin límite de consultas`)
      break
    }
    case 'enable':
      await userService.setActive(name, true)
      console.log(`✓ "${name}" activado`)
      break
    case 'unlock':
      await userService.unlock(name)
      console.log(`✓ "${name}" desbloqueado`)
      break
    case 'approve': {
      // Rol, vigencia y consultas por día; lo que falte, los valores por omisión (como en el panel).
      const opt = (flag) => (args.option(flag) === 'none' ? '' : args.option(flag))
      const { user, role } = await accountService.approve(name, { role: args.option('--role'), licenseUntil: opt('--license'), dailyLimit: opt('--limit') })
      console.log(`✓ "${user.username}" aprobado como ${role.name}; ya puede iniciar sesión`)
      break
    }
    case 'reject': {
      const user = await accountService.reject(name)
      console.log(`✓ Solicitud de "${user.username}" rechazada (se puede aprobar después; para borrarla: npm run user -- purge ${user.username})`)
      break
    }
    case 'purge': {
      const user = await accountService.deleteRequest(name)
      console.log(`✓ Solicitud rechazada de "${user.username}" borrada`)
      break
    }
    case 'list': {
      // Como en el panel: las eliminadas solo se ven con --deleted. (list no lleva usuario: la
      // opción llega en el lugar del nombre.)
      const flag = (f) => name === f || args.has(f)
      const deleted = flag('--deleted')
      const users = (await userService.list()).filter((u) => u.isDeleted === deleted && (!flag('--pending') || !u.approvedAt))
      if (!users.length) {
        console.log(deleted ? 'No hay usuarios eliminados.' : flag('--pending') ? 'No hay registros por aprobar.' : 'No hay usuarios.')
        break
      }
      console.table(
        users.map((u) => ({
          usuario: u.username,
          correo: u.email ?? '',
          nombre: u.displayName ?? '',
          rol: u.role,
          estado: userService.accountStatus(u),
          'código rec.': u.recoveryHash ? 'sí' : 'no',
          'último acceso': fmt(u.lastLoginAt),
        })),
      )
      break
    }
    default:
      console.log(USAGE)
      process.exitCode = 1
  }
})
