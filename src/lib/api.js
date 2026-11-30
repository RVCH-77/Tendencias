// Dirección del intermediario de datos (las rutas /api/…).
//
// En desarrollo queda vacía: las atiende el propio servidor de Vite (server/vitePlugin.js → server/app.js),
// así que `/api/gtrends` sale del mismo origen que la página.
//
// En el servidor los archivos estáticos los sirve IIS, que no sabe nada de /api. Ahí se
// define VITE_API_BASE al compilar (.env.production) apuntando al servidor Node que corre
// aparte, por ejemplo: VITE_API_BASE=http://35.153.74.96:3000
// El `?.` es para las pruebas: fuera de Vite (node --test) no existe import.meta.env.
const BASE = (import.meta.env?.VITE_API_BASE ?? '').replace(/\/+$/, '')

export const api = (path) => BASE + path
