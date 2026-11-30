// Punto de entrada de producción: servidor Node que expone SOLO las rutas /api/….
//
// En desarrollo la misma aplicación (app.js) corre dentro de Vite (vitePlugin.js). Al compilar
// con `npm run build`, dist/ son archivos estáticos que sirve IIS, que no sabe nada de /api;
// por eso hace falta este proceso aparte. Como ambos usan app.js, rutas, sesión, permisos,
// caché y límites se comportan igual que en local.
//
//   node server/apiServer.js            → escucha en el puerto 3000
//   PORT=4000 node server/apiServer.js  → en otro puerto
//
// Aquí solo vive lo propio de producción: CORS y /health. CORS_ORIGIN limita quién puede
// consultar (por omisión, cualquiera). La cookie de sesión solo viaja si la página y la API
// comparten origen, que es lo que hace el proxy de IIS (/tendencias/api → localhost:3000); si
// se publicaran en orígenes distintos, CORS_ORIGIN debe ser la dirección exacta de la página.

import { createServer } from 'node:http'
import { app } from './app.js'
import { config } from './config/index.js'
import * as maintenance from './services/maintenanceService.js'
import * as trendHistory from './services/trendHistoryService.js'
import { sendJson } from './utils/http.js'

const { port, host, corsOrigin } = config.server

const server = createServer((req, res) => {
  // CORS solo si se configuró CORS_ORIGIN: la página y la API salen del mismo origen (el proxy).
  if (corsOrigin) {
    res.setHeader('Access-Control-Allow-Origin', corsOrigin)
    res.setHeader('Vary', 'Origin')
    if (corsOrigin !== '*') res.setHeader('Access-Control-Allow-Credentials', 'true')
    // Sin esto el navegador esconde estas dos cabeceras en respuestas de otro origen, y la
    // app no podría mostrar de cuándo es el dato (lib/http.js → fetchedAt).
    res.setHeader('Access-Control-Expose-Headers', 'X-Cache, X-Fetched-At')
  }

  if (corsOrigin && req.method === 'OPTIONS') {
    res.setHeader('Access-Control-Allow-Methods', 'GET, POST, OPTIONS')
    res.setHeader('Access-Control-Allow-Headers', 'Content-Type')
    res.setHeader('Access-Control-Max-Age', '86400')
    res.statusCode = 204
    return res.end()
  }

  // Para revisar desde el navegador que el servicio está vivo.
  if (req.url === '/health') return sendJson(res, 200, { ok: true, now: new Date().toISOString() })

  app(req, res, () => sendJson(res, 404, { error: 'Ruta desconocida' }))
})

server.listen(port, host, () => {
  console.log(`Intermediario de datos escuchando en http://${host}:${port} (prueba: /health)`)
  trendHistory.start() // historial por estado: guarda las tendencias cada hora (TRENDS_HISTORY=off lo apaga)
  maintenance.start() // limpieza diaria de sesiones vencidas y bitácoras viejas
})
