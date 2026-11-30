import { useEffect, useState } from 'react'

// Enrutador mínimo por hash para las pantallas de cuenta (#/registro, #/recuperar,
// #/restablecer?token=…, #/confirmar?token=…) y las pestañas de Administración
// (#/admin/usuarios, #/admin/roles).
//
// Se usa el hash porque la app vive en una carpeta estática de IIS (sin reescritura de rutas)
// y porque lo que va después de "#" no viaja al servidor: los tokens de los correos no quedan
// en bitácoras ni se filtran a otros sitios.

function parse() {
  const raw = window.location.hash.replace(/^#/, '')
  const [path, query = ''] = raw.split('?')
  return { path: path || '/', params: Object.fromEntries(new URLSearchParams(query)) }
}

export default function useHashRoute() {
  const [route, setRoute] = useState(parse)
  useEffect(() => {
    const update = () => setRoute(parse())
    window.addEventListener('hashchange', update)
    return () => window.removeEventListener('hashchange', update)
  }, [])
  return route
}

// Cambia de pantalla. Con replace no deja la URL anterior en el historial (útil para sacar un
// token de la barra de direcciones cuando ya se usó).
export function navigate(path, { replace = false } = {}) {
  const url = window.location.pathname + window.location.search + (path && path !== '/' ? `#${path}` : '')
  window.history[replace ? 'replaceState' : 'pushState'](null, '', url)
  window.dispatchEvent(new HashChangeEvent('hashchange'))
}
