// Catálogo de permisos y roles predeterminados. `npm run db:init` los da de alta en las tablas
// permissions, roles y role_permissions. Después se administran con `npm run role -- …`.
//
// Un permiso es un código "área.acción". El servidor los revisa en cada petición (middlewares/session.js)
// y la página los usa para mostrar u ocultar secciones (App.jsx). Agregar un permiso nuevo:
// añadirlo aquí, correr `npm run db:init` y usarlo en el código.

export const PERMISSIONS = [
  { code: 'datos.consultar', description: 'Consultar las fuentes de datos (rutas /api/…)' },
  { code: 'pulso.ver', description: 'Ver la pantalla "Pulso"' },
  { code: 'tema.ver', description: 'Ver la pantalla "Analizar tema"' },
  { code: 'busquedas.ver', description: 'Ver la pantalla "Qué busca la gente"' },
  { code: 'estados.ver', description: 'Ver la pantalla "Por estado" (tendencias de cada entidad y comparación)' },
  { code: 'comparar.ver', description: 'Ver la pantalla "Comparar términos" (interés de varios términos en el tiempo y por estado)' },
  { code: 'categorias.ver', description: 'Ver la pantalla "Categorías" (tendencias agrupadas y comparadas por categoría)' },
  { code: 'categorias.administrar', description: 'Corregir la categoría de un tema' },
  { code: 'lab.ver', description: 'Usar el Laboratorio (estadística a fondo)' },
  { code: 'consultas.guardar', description: 'Guardar consultas y verlas en "Mis consultas"' },
  { code: 'usuarios.ver', description: 'Ver la lista de usuarios' },
  { code: 'usuarios.administrar', description: 'Crear, editar, desactivar usuarios y cambiar su rol' },
  { code: 'roles.administrar', description: 'Crear roles y asignarles permisos' },
]

const ALL = PERMISSIONS.map((p) => p.code)

// Permisos iniciales de cada rol. Solo se aplican cuando el rol se crea por primera vez, para
// no deshacer cambios hechos después. Dos excepciones: admin (is_system) siempre tiene todos, y un
// permiso que se agrega al catálogo después se da a los roles que lo traen aquí (una sola vez,
// cuando aparece; si luego se lo quitas a un rol, no vuelve).
export const DEFAULT_ROLES = [
  { name: 'admin', description: 'Acceso total, incluida la administración de usuarios y roles', system: true, permissions: ALL },
  { name: 'analista', description: 'Todas las pantallas de análisis', permissions: ['datos.consultar', 'pulso.ver', 'tema.ver', 'busquedas.ver', 'estados.ver', 'comparar.ver', 'categorias.ver', 'lab.ver', 'consultas.guardar'] },
  { name: 'lector', description: 'Solo la pantalla "Pulso"', permissions: ['datos.consultar', 'pulso.ver', 'consultas.guardar'] },
]

// Rol que se asigna si no se indica otro.
export const DEFAULT_ROLE = 'lector'
