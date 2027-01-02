// Configuración central del servidor. Todo valor ajustable vive aquí (o en .env), no regado
// por el código. Los datos de conexión a la base (MSSQL_*, MYSQL_*) los lee db/connection.js.

import './env.js'

const MINUTE = 60_000

export const config = {
  db: {
    client: (process.env.DB_CLIENT ?? 'mssql').toLowerCase(), // "mssql" | "mysql"
    name: process.env.DB_NAME ?? 'tendencias',
  },
  session: {
    hours: Number(process.env.SESSION_HOURS ?? 8), // cuánto dura antes de pedir la contraseña de nuevo
    cookie: 'tendencias_sid',
    secure: process.env.COOKIE_SECURE === 'true', // true con HTTPS
    // Ruta de la cookie. En el servidor, /tendencias/: así el navegador no se la manda a los otros
    // proyectos que comparten la misma dirección (el mismo Apache). En desarrollo la API vive en /api.
    path: process.env.COOKIE_PATH || '/',
    cacheMs: 30_000, // las rutas de datos no consultan la base en cada petición; un cambio de rol tarda esto en aplicarse
  },
  security: {
    maxFails: 5, // contraseñas equivocadas seguidas antes de bloquear la cuenta
    lockMs: 15 * MINUTE, // cuánto dura el bloqueo
    ipWindowMs: 15 * MINUTE, // ventana del límite por IP
    ipMaxAttempts: 20, // intentos de inicio de sesión por IP en esa ventana
  },
  accounts: {
    // Registro desde la página: "approval" (manda una solicitud y un admin la aprueba en el panel),
    // "open" (entra sin aprobación) o "closed" (solo el admin crea cuentas). Con correo encendido
    // (mail.transport ≠ "none"), antes debe confirmar su correo.
    registration: (process.env.REGISTRATION_MODE ?? 'approval').toLowerCase(),
    // Solicitudes pendientes como máximo: al llegar, el registro se pausa hasta que se revisen
    // (frena a quien llene la lista con solicitudes falsas).
    maxPendingRequests: Number(process.env.MAX_PENDING_REQUESTS ?? 50),
    maxSavedQueries: Number(process.env.MAX_SAVED_QUERIES ?? 100), // consultas guardadas por usuario
    // Cómo se recupera una contraseña olvidada: "code" (código de recuperación que el usuario
    // guarda; no necesita correo) o "email" (enlace al correo confirmado de la cuenta).
    recovery: (process.env.PASSWORD_RECOVERY ?? 'code').toLowerCase(),
    // Lo que el formulario "Nuevo usuario" propone (el admin lo puede cambiar o dejar vacío).
    defaultLicenseDays: Number(process.env.DEFAULT_LICENSE_DAYS ?? 365), // vigencia de la licencia
    defaultDailyLimit: Number(process.env.DEFAULT_DAILY_LIMIT ?? 100), // consultas por día
    verifyTtlMs: 24 * 60 * MINUTE, // vigencia del enlace para confirmar el correo
    resetTtlMs: 30 * MINUTE, // vigencia del enlace para restablecer la contraseña
    maxEmailsPerHour: 3, // correos de un mismo tipo a una misma cuenta por hora
  },
  // Historial por estado (services/trendHistoryService.js): el servidor guarda cada hora las
  // tendencias de los 32 estados y del país. Solo debe hacerlo un proceso por base de datos.
  history: {
    enabled: (process.env.TRENDS_HISTORY ?? 'on').toLowerCase() !== 'off',
    retentionDays: Number(process.env.TRENDS_RETENTION_DAYS ?? 365), // lo más viejo se borra
  },
  mail: {
    // "none": sin correo; nada depende de él (registro con aprobación en el panel, recuperación con
    // código). "console": los correos se imprimen en la terminal (para probar esos flujos).
    // Un proveedor real se agrega en services/mailService.js.
    transport: (process.env.MAIL_TRANSPORT ?? 'none').toLowerCase(),
    from: process.env.MAIL_FROM ?? 'Radar de tendencias <no-responder@localhost>',
    // Dirección pública de la página, para armar los enlaces de los correos. Nunca se toma de
    // la petición (cabecera Host): un atacante podría hacer que el enlace apunte a su sitio.
    appUrl: (process.env.APP_URL ?? 'http://localhost:5173/').replace(/\/?$/, '/'),
  },
  server: {
    port: Number(process.env.PORT ?? 3000),
    // Solo desde el mismo equipo (Apache o IIS le pasan las peticiones). 0.0.0.0 = cualquier red.
    host: process.env.HOST ?? '127.0.0.1',
    // La página y la API salen del mismo origen (el proxy): sin CORS. Defínelo solo si otra
    // dirección necesita llamar a la API desde el navegador.
    corsOrigin: process.env.CORS_ORIGIN ?? '',
  },
  dataforseo: {
    login: (process.env.DATAFORSEO_LOGIN ?? '').trim(),
    password: (process.env.DATAFORSEO_PASSWORD ?? '').trim(),
    basicAuth: (process.env.DATAFORSEO_BASIC_AUTH ?? '').trim(),
    sandbox: (process.env.DATAFORSEO_SANDBOX ?? 'false').toLowerCase() === 'true',
    trendsFallback: (process.env.DATAFORSEO_TRENDS_FALLBACK ?? 'on').toLowerCase() !== 'off',
    trendsPrimaryMx: (process.env.DATAFORSEO_TRENDS_PRIMARY_MX ?? 'on').toLowerCase() !== 'off',
  },
  meta: {
    accessToken: (process.env.META_ACCESS_TOKEN ?? '').trim(),
    apiVersion: (process.env.META_API_VERSION ?? 'v21.0').trim() || 'v21.0',
  },
  apify: {
    token: (process.env.APIFY_TOKEN ?? '').trim(),
    cacheMs: Number(process.env.APIFY_CACHE_HOURS ?? 24) * 60 * MINUTE,
    actors: {
      tiktok: (process.env.APIFY_ACTOR_TIKTOK ?? 'clockworks~tiktok-scraper').trim(),
      instagram: (process.env.APIFY_ACTOR_INSTAGRAM ?? 'apify~instagram-search-scraper').trim(),
      facebook: (process.env.APIFY_ACTOR_FACEBOOK ?? 'apify~facebook-posts-scraper').trim(),
      x: (process.env.APIFY_ACTOR_X ?? 'apidojo~tweet-scraper').trim(),
      places: (process.env.APIFY_ACTOR_PLACES ?? 'compass~crawler-google-places').trim(),
    },
  },
}
