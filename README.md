# Radar de Tendencias

![Versión](https://img.shields.io/badge/versión-0.2.0-blue)
![Node.js](https://img.shields.io/badge/Node.js-%3E%3D20.x-339933?logo=node.js&logoColor=white)
![React](https://img.shields.io/badge/React-19.3-61DAFB?logo=react&logoColor=black)
![Vite](https://img.shields.io/badge/Vite-8.3-646CFF?logo=vite&logoColor=white)
![Base de datos](https://img.shields.io/badge/DB-SQL%20Server%20%7C%20MySQL-CC2927)

Plataforma web de monitoreo, inteligencia y análisis de tendencias digitales con enfoque prioritario en **México** (32 entidades federativas y desglose por ciudad/localidad) y soporte **Mundial** (174 países en mapamundi y cartografía regional de primer nivel administrativo para 239 territorios).

Integra tendencias de búsqueda, cobertura periodística, comercio electrónico, redes sociales, música, podcasts y video bajo una arquitectura cliente-servidor con control de acceso basado en roles (RBAC), licencias por vigencia, cuotas diarias de consulta y exportación nativa de reportes.

---

## Tabla de contenidos

1. [Características principales](#1-características-principales)
2. [Arquitectura y stack tecnológico](#2-arquitectura-y-stack-tecnológico)
3. [Requisitos previos](#3-requisitos-previos)
4. [Instalación y ejecución local](#4-instalación-y-ejecución-local)
5. [Variables de entorno](#5-variables-de-entorno)
6. [Scripts y CLI de administración](#6-scripts-y-cli-de-administración)
7. [Módulos funcionales y permisos](#7-módulos-funcionales-y-permisos)
8. [Estructura del proyecto](#8-estructura-del-proyecto)
9. [Endpoints principales de la API](#9-endpoints-principales-de-la-api)
10. [Seguridad y rendimiento](#10-seguridad-y-rendimiento)
11. [Pruebas automatizadas](#11-pruebas-automatizadas)
12. [Despliegue en producción](#12-despliegue-en-producción)

---

## 1. Características principales

- **Cobertura dual (México y Mundial):**
  - Modo **México** por defecto (nivel nacional, 32 estados y ciudades/localidades por estado).
  - Modo **Mundial** con filtro por país (`Todos los países` o cualquiera de los territorios soportados), adaptando automáticamente el idioma, mercado y edición de todas las tarjetas de contenido.
- **Cartografía SVG interactiva sin dependencias externas de mapas:**
  - Mapa de las 32 entidades de México con encuadre dinámico por estado y puntos de interés urbano.
  - Mapamundi vectorial con escala perceptual ($\sqrt{\text{valor}/100}$) y mapas regionales internos para 239 países/territorios (`public/geo/*.json`).
- **Ecosistema multimedios (Top 30 tendencias):**
  - Agregación y cruce de **Google Trends**, **Google Noticias**, **Autocompletado de Google** (búsquedas generales y de compras por tienda), **Apple Music**, **Apple Podcasts**, **Spotify Charts** y **YouTube Data API v3**.
- **Analítica temporal y estadística:**
  - Detección de picos, velocidad de crecimiento, vida media, ciclo de vida del interés (90 días) y clasificación de movimiento horario en **estados-hora** (*En crecimiento*, *Nuevas*, *En su punto máximo*, *Estables*, *En disminución*, *Perdiendo relevancia*).
- **Clasificación temática e indicadores demográficos:**
  - Clasificador automático en **16 categorías + Otros** con soporte de corrección manual persistente para administradores.
  - Estimación de perfil demográfico por sexo y rangos de edad basada en microdatos de la **ENDUTIH (INEGI)**.
- **Seguridad empresarial y gobierno de acceso:**
  - Autenticación por sesión (`HttpOnly`), contraseñas con `scrypt`, flujo de solicitudes de cuenta con aprobación administrativa, recuperación por código de un solo uso (SHA-256) o correo, vigencia de licencias y límite diario de consultas por usuario.
- **Exportación de reportes:**
  - Generación nativa de libros **Excel (`.xlsx`)** multipágina en el navegador (SpreadsheetML + ZIP sin evaluación de fórmulas) y exportación limpia a **PDF** mediante hoja de impresión dedicada.

---

## 2. Arquitectura y stack tecnológico

```mermaid
flowchart LR
    U["Navegador (React 19 + Recharts)"] -->|"Desarrollo: /api/*"| V["Vite Dev Server + Plugin API"]
    U -->|"Producción: /tendencias/api/*"| P["IIS (web.config) / Apache"]
    P -->|"Reverse Proxy 127.0.0.1:3000"| A["Servidor API Node.js (MVC)"]
    V --> A
    A --> DB[("SQL Server / MySQL")]
    A -->|"Caché + Cola FIFO + Rate-limit"| EXT["Fuentes Externas (Google, Apple, YouTube)"]
```

| Capa | Tecnologías |
| :--- | :--- |
| **Frontend** | React 19, Vite 8, Recharts 3, CSS moderno con variables de tema (claro/oscuro/sistema), SVG vectorial |
| **Backend / Intermediario** | Node.js (módulos ES nativos `http`), arquitectura MVC + capa de servicios, caché en memoria con deduplicación de vuelos |
| **Base de datos** | Microsoft SQL Server (`mssql` / `msnodesqlv8` para LocalDB o instancia TCP) y MySQL / MariaDB (`mysql2`) |
| **Pruebas** | Ejecutor nativo `node:test` (68 pruebas unitarias y de integración) |
| **Servidor web (Producción)** | Windows Server + IIS (URL Rewrite + ARR) o Apache (XAMPP `mod_proxy`) + NSSM |

---

## 3. Requisitos previos

- **Node.js** `>= 20.0.0` (probado en Node.js 20 LTS y 24.x) y **npm**.
- **Motor de base de datos** (uno de los dos):
  - **SQL Server**: SQL Server LocalDB (`(localdb)\MSSQLLocalDB` con *ODBC Driver 17/18 for SQL Server* en desarrollo) o SQL Server Express / Standard.
  - **MySQL 8.0+** o **MariaDB 10.6+**.
- *(Opcional)* Clave de **YouTube Data API v3** para habilitar la tarjeta *Videos populares*.

---

## 4. Instalación y ejecución local

1. **Clonar el repositorio e instalar dependencias:**

   ```bash
   git clone https://github.com/RVCH-77/Tendencias.git
   cd Tendencias
   npm install
   ```

2. **Configurar variables de entorno:**

   ```bash
   cp .env.example .env
   ```
   > En Windows PowerShell: `Copy-Item .env.example .env`. Revisa la conexión a SQL Server o MySQL en `.env`.

3. **Inicializar la base de datos y crear la cuenta administradora:**

   ```bash
   # Si usas SQL Server LocalDB en Windows, asegúrate de que la instancia esté activa:
   sqllocaldb start MSSQLLocalDB

   # Crea la base de datos, tablas, índices, roles y permisos (idempotente, no borra datos):
   npm run db:init

   # Crea el primer usuario administrador (solicitará la contraseña de forma interactiva):
   npm run user -- add admin --role admin --first "Administrador" --last "Sistema"
   ```

4. **Iniciar el entorno de desarrollo:**

   ```bash
   npm run dev
   ```
   Abre la URL indicada en consola (por defecto `http://localhost:5173/`, o el siguiente puerto disponible). Para probar desde celulares o tablets en la misma red Wi-Fi utiliza `npm run dev:movil`.

---

## 5. Variables de entorno

Las variables se leen desde `.env`. Únicamente aquellas con prefijo `VITE_` se exponen al navegador; el resto permanece exclusivamente en el servidor Node.js.

| Variable | Por defecto | Req. | Descripción |
| :--- | :--- | :---: | :--- |
| `DB_CLIENT` | `mssql` | Sí | Motor de base de datos: `mssql` o `mysql`. |
| `DB_NAME` | `tendencias` | Sí | Nombre de la base de datos. |
| `MSSQL_CONNECTION_STRING` | LocalDB ODBC 17 | Cond. | Cadena ODBC para SQL Server con autenticación integrada o LocalDB. |
| `MSSQL_SERVER` / `MSSQL_PORT` | `localhost` / `1433` | Cond. | Host y puerto TCP de SQL Server cuando no se usa cadena ODBC. |
| `MSSQL_USER` / `MSSQL_PASSWORD` | — | Cond. | Credenciales SQL Server por autenticación SQL. |
| `MYSQL_HOST` / `MYSQL_PORT` | `localhost` / `3306` | Cond. | Host y puerto cuando `DB_CLIENT=mysql`. |
| `MYSQL_USER` / `MYSQL_PASSWORD` | — | Cond. | Credenciales de MySQL / MariaDB. |
| `REGISTRATION_MODE` | `approval` | No | Modo de registro: `approval` (requiere aprobación), `open` o `closed`. |
| `PASSWORD_RECOVERY` | `code` | No | Recuperación de contraseña: `code` (código único SHA-256) o `email`. |
| `DEFAULT_LICENSE_DAYS` | `365` | No | Vigencia propuesta en días para nuevas cuentas (`0` = sin vencimiento). |
| `DEFAULT_DAILY_LIMIT` | `100` | No | Cupo diario de consultas propuesto por usuario (`0` = ilimitado). |
| `SESSION_HOURS` | `8` | No | Duración de la sesión activa en horas. |
| `COOKIE_SECURE` | `false` | No | `true` cuando el sitio se sirve bajo HTTPS. |
| `COOKIE_PATH` | `/` | No | Ruta de la cookie de sesión (ej. `/tendencias/` en subcarpeta). |
| `TRENDS_HISTORY` | `on` | No | Muestreo horario automático de tendencias estatales (`on` / `off`). |
| `TRENDS_RETENTION_DAYS` | `365` | No | Días de retención del historial horario antes de depuración. |
| `MAIL_TRANSPORT` | `none` | No | Transporte de correo: `none`, `console` o proveedor configurado. |
| `APP_URL` | `http://localhost:5173/` | No | URL pública base para enlaces generados en notificaciones. |
| `HOST` / `PORT` | `127.0.0.1` / `3000` | No | Interfaz y puerto donde escucha `server/apiServer.js` en producción. |
| `VITE_API_BASE` | *(vacío)* | No | Prefijo de las rutas `/api` al compilar producción (ej. `/tendencias`). |
| `VITE_YOUTUBE_API_KEY` | *(vacío)* | No | Clave opcional de YouTube Data API v3 para videos populares. |

---

## 6. Scripts y CLI de administración

### Scripts de npm

| Comando | Descripción |
| :--- | :--- |
| `npm run dev` | Inicia Vite con el middleware de la API integrado en local. |
| `npm run dev:movil` | Expone el servidor de desarrollo en la red local (`--host`). |
| `npm run build` | Genera el empaquetado estático optimizado en `dist/`. |
| `npm run preview` | Sirve localmente la compilación de `dist/`. |
| `npm run api` | Inicia únicamente el servidor API independiente (`server/apiServer.js`). |
| `npm run db:init` | Ejecuta migraciones de esquema, tablas, roles y permisos base. |
| `npm test` | Ejecuta las 68 pruebas automatizadas de cliente y servidor. |

### CLI de usuarios y roles

```bash
# Usuarios
npm run user -- list                                      # Lista cuentas activas, rol, estado y último acceso
npm run user -- list --pending                            # Lista solicitudes pendientes y rechazadas
npm run user -- add <usuario> --role <rol>                # Crea una cuenta aprobada inmediatamente
npm run user -- approve <usuario> --role analista         # Aprueba una solicitud pendiente
npm run user -- reject <usuario>                          # Rechaza una solicitud sin eliminar el registro
npm run user -- passwd <usuario>                          # Cambia contraseña e invalida sesiones activas
npm run user -- recovery <usuario>                        # Genera un nuevo código de recuperación único
npm run user -- role <usuario> <rol>                      # Asigna un nuevo rol
npm run user -- license <usuario> 2027-12-31              # Define fecha de vencimiento (o 'none')
npm run user -- limit <usuario> 150                       # Define cupo diario de consultas (o 'none')
npm run user -- disable|enable|unlock|delete|restore <u>  # Gestión del estado de la cuenta

# Roles y permisos
npm run role -- list                                      # Lista roles y sus permisos asignados
npm run role -- create <nombre> --perms pulso.ver,tema.ver
```

---

## 7. Módulos funcionales y permisos

El acceso se valida en el servidor en cada petición `/api/*` de acuerdo con los permisos asociados al rol del usuario (`admin`, `analista`, `lector` o roles personalizados).

| Módulo | Alcance funcional | Permiso requerido |
| :--- | :--- | :--- |
| **Pulso** | Resumen Top 10 / Top 30 tendencias multimedios, tarjeta de movimiento horario (*estados-hora*), búsquedas en vivo, compras por tienda, cobertura viral, noticias, música, podcasts y hashtags. | `pulso.ver` |
| **Por estado / País** | Explorador geográfico de México (32 estados) y Mundial (mapamundi + regiones internas por país), temas exclusivos locales vs. compartidos y comparador entre entidades. | `estados.ver` |
| **Analizar tema** | Radiografía integral de un término: serie de interés de 90 días, detección del ciclo de vida, búsquedas relacionadas, cobertura en prensa, viralidad en redes y perfil demográfico estimado. | `tema.ver` |
| **Qué busca la gente** | Minería de autocompletado de Google adaptada al país seleccionado: preguntas frecuentes, modificadores semánticos y búsquedas agrupadas. | `busquedas.ver` |
| **Comparar términos** | Comparativa simultánea de 1 a 5 términos en Google Trends por periodo, categoría, país, estado y desglose urbano por ciudad/localidad. | `comparar.ver` |
| **Categorías** | Evolución histórica de participación porcentual y *estados-hora* en 16 categorías temáticas, mapa de concentración estatal y edición manual (`categorias.administrar`). | `categorias.ver` |
| **Mis consultas** | Almacenamiento privado de parámetros de búsqueda, temas, estados y comparaciones frecuentes para reejecución con datos frescos. | `consultas.guardar` |
| **Administración** | Gestión de usuarios, solicitudes de acceso, licencias, cuotas diarias, auditoría de accesos y configuración granular de roles y permisos. | `usuarios.ver` / `roles.administrar` |

---

## 8. Estructura del proyecto

```text
tendencias/
├── public/
│   └── geo/                  # Cartografía regional SVG JSON para 239 países + índice global
├── scripts/                  # Generadores offline de mapas (México, regiones mundiales, ENDUTIH)
├── server/
│   ├── apiServer.js          # Punto de entrada HTTP autónomo para producción
│   ├── app.js                # Enrutador central, cabeceras de seguridad y manejo de errores
│   ├── vitePlugin.js         # Integración del backend dentro del servidor de desarrollo Vite
│   ├── cli/                  # Utilidades de terminal para administración de usuarios y roles
│   ├── config/               # Carga de .env, constantes operativas y catálogo RBAC
│   ├── controllers/          # Controladores HTTP por dominio funcional
│   ├── db/                   # Adaptador unificado MSSQL/MySQL, esquemas SQL y migrador
│   ├── middlewares/          # Validación de sesión, cookies y permisos
│   ├── models/               # Consultas parametrizadas a base de datos
│   ├── routes/               # Definición declarativa de rutas y permisos exigidos
│   ├── services/             # Lógica de negocio, caché de feeds, cola de Google Trends y correo
│   ├── tests/                # Pruebas de integración del servidor, seguridad y API
│   └── utils/                # Criptografía scrypt, rate-limit, normalización, fechas MX y errores
├── src/
│   ├── App.jsx / Root.jsx    # Shell principal, navegación adaptativa, rutas hash y sesión
│   ├── components/           # Mapas SVG, gráficas Recharts, tarjetas de fuentes y diálogos UI
│   ├── hooks/                # Hooks de carga asíncrona, estabilización y rutas
│   ├── lib/                  # Estadística, ciclo de vida, clasificador, países, exportador XLSX
│   │   └── sources/          # Clientes normalizados de Google Trends, Noticias, Apple, YouTube
│   ├── views/                # Pantallas principales y vistas de autenticación/administración
│   └── styles.css            # Sistema de diseño responsivo (escritorio, tablet y móvil)
├── .env.example              # Plantilla documentada de variables de entorno
├── .env.production           # Configuración de prefijo de API para compilación productiva
├── apache-tendencias.conf    # Configuración de proxy inverso para Apache / XAMPP
├── web.config                # Reglas de URL Rewrite, ARR y bloqueo de carpetas para IIS
└── DESPLIEGUE.md             # Manual detallado de instalación y actualización en servidor Windows
```

---

## 9. Endpoints principales de la API

Todas las rutas (excepto `/health` y los flujos públicos de `/api/auth/*`) requieren cookie de sesión válida.

- **Salud y sesión:** `GET /health`, `POST /api/auth/login`, `POST /api/auth/logout`, `GET /api/auth/me`, `POST /api/auth/register`, `POST /api/auth/recover-code`.
- **Intermediario de fuentes:** `GET /api/gtrends?geo=<ISO>`, `GET /api/gtrends/all`, `GET /api/gnews`, `GET /api/gnews/search`, `GET /api/suggest`, `GET /api/apple/music/*`, `GET /api/apple/podcasts/*`.
- **Comparador de términos:** `GET /api/compare?t=...&period=...&geo=...&cat=...` (con cola FIFO por usuario y caché de respaldo).
- **Historial y categorías:** `GET /api/history/state`, `GET /api/history/movers`, `GET /api/history/categories`, `GET /api/categories/overrides`, `POST /api/categories/set`.
- **Espacio del usuario:** `GET|POST|PATCH|DELETE /api/saved-queries`, `GET|POST /api/usage`, `POST /api/account/password`, `POST /api/account/recovery-code`.
- **Administración:** `/api/admin/users`, `/api/admin/requests`, `/api/admin/roles`, `/api/admin/permissions`.

---

## 10. Seguridad y rendimiento

- **Protección de credenciales y sesiones:** Hash `scrypt` con sal aleatoria y límite de concurrencia; códigos de recuperación de 80 bits almacenados únicamente como hash SHA-256; bloqueo progresivo por cuenta e IP ante intentos fallidos usando el último salto confiable de `X-Forwarded-For`.
- **Aislamiento del intermediario:** Validación estricta de rutas externas permitidas, límite de tamaño (3 MB) y tiempo (15 s) por respuesta, rechazo de payloads HTML inesperados, cabeceras `X-Content-Type-Options: nosniff`, `X-Frame-Options: DENY` y `Content-Security-Policy: sandbox`.
- **Control de tasa y resiliencia:** Caché acotada en memoria (1,500 entradas / 80 MB), deduplicación de peticiones concurrentes idénticas, cola FIFO por usuario en comparaciones y respaldo automático en caso de límites temporales (`429`) de Google Trends.
- **Carga diferida (*Code Splitting*):** División automática de bundles por vista (`React.lazy`) con precarga en segundo plano (`requestIdleCallback`) según los permisos del usuario autenticado.

---

## 11. Pruebas automatizadas

El proyecto incluye **68 pruebas automatizadas** que validan criptografía, sesiones, permisos RBAC, licencias, cuotas diarias, sanitización de URLs/CSV/XLSX, estadística de series temporales, ciclo de vida, catálogos geográficos y adaptadores de fuentes por país:

```bash
npm test
```

Para verificar simultáneamente la compilación de producción:

```bash
npm run build
```

---

## 12. Despliegue en producción

En producción, `npm run build` genera los activos estáticos en `dist/`, mientras que `npm run api` (`server/apiServer.js`) ejecuta el servicio Node.js en `127.0.0.1:3000` administrado como servicio de Windows mediante **NSSM**, detrás de **IIS** (`web.config`) o **Apache/XAMPP** (`apache-tendencias.conf`) como *reverse proxy*.

Consulta el procedimiento paso a paso, respaldos, actualizaciones sin pérdida de datos y tabla de diagnóstico en **[DESPLIEGUE.md](DESPLIEGUE.md)**.
