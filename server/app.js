// La aplicación del servidor: rutas + manejo de errores en un solo lugar. La usan los dos
// servidores, así que desarrollo y producción se comportan igual:
//
//   desarrollo → vitePlugin.js (dentro del servidor de Vite)
//   producción → apiServer.js  (proceso Node aparte, detrás de IIS)
//
// Los errores conocidos (AppError, lanzados por servicios y middlewares) se responden con su
// código y mensaje. Cualquier otro se registra en la consola y se responde 500 sin detalles,
// para no filtrar información interna.

import { router } from './routes/index.js'
import { AppError } from './utils/errors.js'
import { securityHeaders, sendJson } from './utils/http.js'

function handleError(err, res) {
  if (err instanceof AppError) {
    if (res.headersSent) return res.end()
    return sendJson(res, err.status, { error: err.message, ...err.extra })
  }
  console.error('[api]', err)
  if (res.headersSent) return res.end()
  sendJson(res, 500, { error: 'Error interno del servidor.' })
}

// Middleware con la firma estándar (req, res, next). `next` se llama si la ruta no es de la API.
export function app(req, res, next) {
  if (req.url.startsWith('/api/')) securityHeaders(res)
  Promise.resolve()
    .then(() => router(req, res, next))
    .catch((err) => handleError(err, res))
}
