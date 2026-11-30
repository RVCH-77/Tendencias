// Por qué una cuenta no puede entrar, con el mensaje para la persona. Lo usan el inicio de
// sesión y la recuperación con código.
//
// Solo se llama DESPUÉS de comprobar la contraseña (o el código de recuperación): quien la
// escribió bien es el dueño de la cuenta, así que decirle el motivo real no le revela nada a un
// extraño. Con la contraseña equivocada la respuesta es siempre la genérica.

import { mxDateLabel } from '../utils/mxTime.js'
import { mailEnabled } from './mailService.js'

// ¿La licencia ya venció? (los administradores nunca). Sirve con un usuario de la base
// (roleIsSystem) o con la cuenta de una sesión (exempt).
export const licenseExpired = (u, now = Date.now()) => !u.roleIsSystem && !u.exempt && u.licenseUntil != null && u.licenseUntil < now

// { reason, message } o null si puede entrar. `reason` va a la bitácora (login_log.reason).
export function accountBlock(user, now = Date.now()) {
  if (user.isDeleted) return { reason: 'deleted', message: 'Esta cuenta fue eliminada. Si crees que es un error, contacta al administrador.' }
  if (!user.isActive) return { reason: 'inactive', message: 'Tu cuenta está deshabilitada. Contacta al administrador para que la habilite.' }
  if (!user.approvedAt) {
    if (user.rejectedAt) return { reason: 'rejected', message: 'Tu solicitud de cuenta no fue aprobada. Si crees que es un error, contacta al administrador.' }
    // Con correo encendido, antes de la revisión debe confirmar su correo.
    if (mailEnabled() && !user.emailVerifiedAt) return { reason: 'unverified', message: 'Primero confirma tu correo con el enlace que te enviamos.' }
    return { reason: 'pending', message: 'Tu solicitud está en revisión. Podrás entrar cuando un administrador la apruebe.' }
  }
  if (licenseExpired(user, now)) return { reason: 'expired', message: `Tu licencia venció el ${mxDateLabel(user.licenseUntil)}. Contacta al administrador para renovarla.` }
  return null
}
