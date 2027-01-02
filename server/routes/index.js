// Tabla de rutas de la API: método + URL → middlewares → controlador. Para agregar un endpoint:
// escribe su controlador en controllers/ y añade una línea aquí.
//
//   route(método, ruta exacta, ...pasos)     prefix(método, inicio de ruta, ...pasos)
//
// Cada paso es (req, res, next). Los middlewares van primero (sesión, permisos) y el último
// es el controlador. Las rutas exactas tienen prioridad sobre los prefijos. HEAD se trata
// como GET. Lo que no empiece con /api/ pasa de largo (en desarrollo lo sirve Vite).

import * as accountController from '../controllers/accountController.js'
import * as adminController from '../controllers/adminController.js'
import * as apifyController from '../controllers/apifyController.js'
import * as authController from '../controllers/authController.js'
import * as categoryController from '../controllers/categoryController.js'
import * as compareController from '../controllers/compareController.js'
import * as dataforseoController from '../controllers/dataforseoController.js'
import * as feedsController from '../controllers/feedsController.js'
import * as historyController from '../controllers/historyController.js'
import * as metaController from '../controllers/metaController.js'
import * as savedQueryController from '../controllers/savedQueryController.js'
import * as usageController from '../controllers/usageController.js'
import { loadSession, requirePermission } from '../middlewares/session.js'
import { AppError } from '../utils/errors.js'
import { pathOf } from '../utils/http.js'

const route = (method, path, ...steps) => ({ method, path, exact: true, steps })
const prefix = (method, path, ...steps) => ({ method, path, exact: false, steps })

const readData = requirePermission('datos.consultar')
const saveQueries = requirePermission('consultas.guardar', 'guardar consultas')
const seeStates = requirePermission('estados.ver', 'ver el historial por estado')
const seePulse = requirePermission('pulso.ver', 'ver el pulso')
const seeCategories = requirePermission('categorias.ver', 'ver las categorías')
const editCategories = requirePermission('categorias.administrar', 'corregir categorías')
const compareTerms = requirePermission('comparar.ver', 'comparar términos')

// Permisos del panel de administración.
const seeUsers = requirePermission('usuarios.ver', 'ver los usuarios')
const editUsers = requirePermission('usuarios.administrar', 'administrar usuarios')
const editRoles = requirePermission('roles.administrar', 'administrar roles')

const ROUTES = [
  // Inicio de sesión (públicas)
  route('POST', '/api/auth/login', authController.login),
  route('POST', '/api/auth/logout', authController.logout),
  route('GET', '/api/auth/me', loadSession, authController.me),

  // Cuentas desde la página (públicas; con límites por IP y por cuenta en el servicio)
  route('GET', '/api/auth/config', accountController.authConfig),
  route('POST', '/api/auth/register', accountController.register),
  route('POST', '/api/auth/verify', accountController.verify),
  route('POST', '/api/auth/forgot', accountController.forgot),
  route('POST', '/api/auth/reset', accountController.reset),
  route('POST', '/api/auth/recover', accountController.recover),
  route('POST', '/api/auth/recovery-code', loadSession, accountController.recoveryCode),

  // Panel de administración (con sesión y el permiso de cada sección)
  route('GET', '/api/admin/users', seeUsers, adminController.listUsers),
  route('POST', '/api/admin/users/create', editUsers, adminController.createUser),
  route('POST', '/api/admin/users/update', editUsers, adminController.updateUser),
  route('POST', '/api/admin/users/password', editUsers, adminController.setPassword),
  route('POST', '/api/admin/users/unlock', editUsers, adminController.unlockUser),
  route('POST', '/api/admin/users/recovery-code', editUsers, adminController.recoveryCode),
  route('POST', '/api/admin/users/delete', editUsers, adminController.deleteUser),
  route('POST', '/api/admin/users/restore', editUsers, adminController.restoreUser),
  route('GET', '/api/admin/requests', seeUsers, adminController.listRequests),
  route('GET', '/api/admin/requests/count', seeUsers, adminController.countRequests),
  route('POST', '/api/admin/requests/approve', editUsers, adminController.approveRequest),
  route('POST', '/api/admin/requests/reject', editUsers, adminController.rejectRequest),
  route('POST', '/api/admin/requests/delete', editUsers, adminController.deleteRequest),
  route('GET', '/api/admin/roles', editRoles, adminController.listRoles),
  route('POST', '/api/admin/roles/create', editRoles, adminController.createRole),
  route('POST', '/api/admin/roles/update', editRoles, adminController.updateRole),
  route('POST', '/api/admin/roles/delete', editRoles, adminController.deleteRole),

  // Mis consultas (cada quien las suyas)
  route('GET', '/api/saved', saveQueries, savedQueryController.list),
  route('POST', '/api/saved', saveQueries, savedQueryController.save),
  route('POST', '/api/saved/rename', saveQueries, savedQueryController.rename),
  route('POST', '/api/saved/delete', saveQueries, savedQueryController.remove),
  route('POST', '/api/saved/open', saveQueries, savedQueryController.open),

  // Historial por estado (lo guarda el servidor cada hora)
  route('GET', '/api/history/states', readData, seeStates, historyController.states),
  route('GET', '/api/history/topic', readData, seeStates, historyController.topic),
  route('GET', '/api/history/movers', readData, seePulse, historyController.movers),
  route('GET', '/api/history/categories', readData, seeCategories, categoryController.history),

  // Categorías: correcciones manuales (la regla automática vive en src/lib/categories.js)
  route('GET', '/api/categories/overrides', readData, categoryController.overrides),
  route('POST', '/api/categories/set', readData, editCategories, categoryController.set),

  // Por estado → Ahora: los 32 estados en una sola respuesta
  route('GET', '/api/gtrends/all', readData, seeStates, feedsController.allStates),

  // Comparar términos (Google Trends: interés en el tiempo y por estado)
  route('GET', '/api/compare', readData, compareTerms, compareController.compare),

  // Inteligencia municipal y volumen real de búsqueda (DataForSEO)
  route('GET', '/api/dataforseo/status', readData, dataforseoController.status),
  route('GET', '/api/dataforseo/locations', readData, dataforseoController.locations),
  route('GET', '/api/dataforseo/state-trends', readData, seeStates, dataforseoController.stateTrends),
  route('POST', '/api/dataforseo/state-municipalities-volume', readData, seeStates, dataforseoController.stateMunicipalitiesVolume),
  route('POST', '/api/dataforseo/municipality-zones', readData, seeStates, dataforseoController.municipalityZones),
  route('POST', '/api/dataforseo/volume', readData, dataforseoController.volume),
  route('POST', '/api/dataforseo/discover', readData, dataforseoController.discover),
  route('POST', '/api/dataforseo/demography', readData, dataforseoController.demography),
  route('POST', '/api/dataforseo/serp', readData, dataforseoController.serp),
  route('POST', '/api/dataforseo/autocomplete', readData, dataforseoController.autocomplete),
  route('POST', '/api/dataforseo/sentiment', readData, dataforseoController.sentiment),

  // Meta Ad Library API (anuncios activos opcionales por tema)
  route('GET', '/api/meta/status', readData, metaController.status),
  route('GET', '/api/meta/ads', readData, metaController.ads),

  // Escucha social pública en redes (Apify: TikTok, Instagram, Facebook y X) y lugares (Google Places)
  route('GET', '/api/apify/status', readData, apifyController.status),
  route('POST', '/api/apify/search', readData, apifyController.search),
  route('POST', '/api/apify/places', readData, apifyController.places),

  // Límite de consultas por día
  route('GET', '/api/usage', readData, usageController.status),
  route('POST', '/api/usage', readData, usageController.register),

  // Datos de las fuentes: exigen sesión y el permiso datos.consultar (y las búsquedas, cupo diario)
  prefix('GET', '/api/', readData, usageController.guard, feedsController.proxy),
]

export async function router(req, res, next) {
  const path = pathOf(req)
  if (!path.startsWith('/api/')) return next()

  const exact = ROUTES.filter((r) => r.exact && r.path === path)
  const candidates = exact.length ? exact : ROUTES.filter((r) => !r.exact && path.startsWith(r.path))
  if (!candidates.length) return next()

  const method = req.method === 'HEAD' ? 'GET' : req.method
  const match = candidates.find((r) => r.method === method)
  if (!match) throw new AppError(405, `Método no permitido (usa ${candidates.map((r) => r.method).join(' o ')})`)

  // Ejecuta los pasos en orden; cada uno decide si llama a next() para seguir.
  const run = (i) => (i < match.steps.length ? match.steps[i](req, res, () => run(i + 1)) : next())
  return run(0)
}
