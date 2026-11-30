// Limpieza diaria de tablas que solo crecerían: sesiones vencidas, enlaces de correo vencidos,
// bitácora de inicios de sesión (180 días) y de consultas (90 días; el límite solo usa la de
// hoy). El historial por estado se limpia aparte (trendHistoryService.js).
// La arrancan apiServer.js y vitePlugin.js; corre al minuto y luego una vez al día.

import * as LoginLog from '../models/loginLogModel.js'
import * as Session from '../models/sessionModel.js'
import * as Usage from '../models/usageModel.js'
import { mxDay } from '../utils/mxTime.js'
import { cleanupTokens } from './accountService.js'

const DAY = 24 * 3_600_000
export const KEEP = { loginLogDays: 180, usageDays: 90 }

export async function cleanup(now = Date.now()) {
  await Session.removeExpired(now)
  await cleanupTokens()
  await LoginLog.removeBefore(now - KEEP.loginLogDays * DAY)
  await Usage.removeBefore(mxDay(now - KEEP.usageDays * DAY))
}

let started = false
export function start() {
  if (started) return
  started = true
  const run = () => cleanup().catch((e) => console.error('[limpieza]', e.message))
  setTimeout(run, 60_000).unref()
  setInterval(run, DAY).unref()
}
