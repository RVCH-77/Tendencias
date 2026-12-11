import { lazy } from 'react'

// El Laboratorio (estadística a fondo) está oculto por ahora. Para mostrarlo: true.
export const SHOW_LAB = false

// Cada pantalla se descarga bajo demanda (code splitting) y se precarga en segundo plano
// según los permisos del usuario.
export const VIEWS = {
  pulso: () => import('../features/pulse/PulseWorkspace.jsx'),
  buscar: () => import('../features/search/SearchWorkspace.jsx'),
  estados: () => import('../views/StatesView.jsx'),
  tema: () => import('../views/TopicView.jsx'),
  busquedas: () => import('../views/SearchesView.jsx'),
  comparar: () => import('../views/CompareView.jsx'),
  categorias: () => import('../views/CategoriesView.jsx'),
  lab: () => import('../views/LabView.jsx'),
  consultas: () => import('../views/SavedView.jsx'),
  admin: () => import('../views/AdminView.jsx'),
}

export const LAZY_VIEWS = Object.fromEntries(
  Object.entries(VIEWS).map(([key, loader]) => [key, lazy(loader)]),
)

// Cada sección define su ruta en React Router y los permisos exigidos por el rol.
export const NAV = [
  { id: 'pulso', path: '/pulso', group: 'principal', label: 'Pulso', short: 'Pulso', icon: 'pulse', permission: 'pulso.ver' },
  {
    id: 'buscar',
    path: '/buscar',
    group: 'principal',
    label: 'Buscar',
    short: 'Buscar',
    icon: 'search',
    permission: ['tema.ver', 'busquedas.ver', 'estados.ver'],
  },
  { id: 'estados', path: '/estados', group: 'explorar', label: 'Por estado', short: 'Estados', icon: 'pin', permission: 'estados.ver' },
  { id: 'tema', path: '/tema', group: 'explorar', label: 'Analizar tema', short: 'Tema', icon: 'target', permission: 'tema.ver' },
  { id: 'busquedas', path: '/busquedas', group: 'explorar', label: 'Qué busca la gente', short: 'Búsquedas', icon: 'search', permission: 'busquedas.ver' },
  { id: 'comparar', path: '/comparar', group: 'explorar', label: 'Comparar términos', short: 'Comparar', icon: 'compare', permission: 'comparar.ver' },
  { id: 'categorias', path: '/categorias', group: 'explorar', label: 'Categorías', short: 'Categorías', icon: 'layers', permission: 'categorias.ver' },
  SHOW_LAB && { id: 'lab', path: '/lab', group: 'explorar', label: 'Laboratorio', short: 'Lab', icon: 'flask', permission: 'lab.ver' },
  {
    id: 'consultas',
    path: '/consultas',
    group: 'espacio',
    label: 'Mis consultas',
    short: 'Guardadas',
    icon: 'star',
    permission: 'consultas.guardar',
    also: ['tema.ver', 'busquedas.ver', 'estados.ver', 'comparar.ver'],
  },
  { id: 'admin', path: '/admin', group: 'espacio', label: 'Administración', short: 'Admin', icon: 'users', permission: ['usuarios.ver', 'roles.administrar'] },
].filter(Boolean)

export const NAV_GROUPS = [
  { id: 'principal', label: 'Principal' },
  { id: 'explorar', label: 'Vistas clásicas' },
  { id: 'espacio', label: 'Tu espacio' },
]

export const PATH_BY_VIEW = Object.fromEntries(NAV.map((n) => [n.id, n.path]))

export function resolveViewFromPath(pathname = '/') {
  return NAV.find((n) => pathname === n.path || pathname.startsWith(`${n.path}/`))?.id ?? null
}

export function resolveAllowedNav(permissions = []) {
  const has = (p) => permissions.includes(p)
  return NAV.filter((n) => [n.permission].flat().some(has) && (!n.also || n.also.some(has)))
}
