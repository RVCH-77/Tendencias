// Monta la aplicación del servidor (app.js) dentro de Vite, para que en desarrollo
// (npm run dev / npm run preview) las rutas /api/… funcionen en el mismo origen que la página.

import { app } from './app.js'
import * as maintenance from './services/maintenanceService.js'
import * as trendHistory from './services/trendHistoryService.js'

export default function apiPlugin() {
  return {
    name: 'tendencias-api',
    // Cuerpo con llaves a propósito: si el hook devuelve una función, Vite la toma como
    // "post hook" y la ejecuta después.
    configureServer(server) {
      server.middlewares.use(app)
      trendHistory.start() // historial por estado (también en desarrollo; TRENDS_HISTORY=off lo apaga)
      maintenance.start()
    },
    configurePreviewServer(server) {
      server.middlewares.use(app)
      trendHistory.start()
      maintenance.start()
    },
  }
}
