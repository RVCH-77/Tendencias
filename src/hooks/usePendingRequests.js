import { useEffect, useState } from 'react'
import { REQUESTS_CHANGED, countRequests } from '../lib/admin.js'

// Cuántas solicitudes de cuenta esperan revisión (el número junto a "Administración" y en la
// pestaña Solicitudes). Se actualiza al revisar una y cada 2 minutos. `enabled`: solo si el rol
// puede ver usuarios.
const EVERY_MS = 2 * 60_000

export default function usePendingRequests(enabled) {
  const [pending, setPending] = useState(0)
  useEffect(() => {
    if (!enabled) return
    const update = () =>
      countRequests()
        .then((d) => setPending(d.pending))
        .catch(() => {})
    update()
    const timer = setInterval(update, EVERY_MS)
    window.addEventListener(REQUESTS_CHANGED, update)
    return () => {
      clearInterval(timer)
      window.removeEventListener(REQUESTS_CHANGED, update)
    }
  }, [enabled])
  return pending
}
