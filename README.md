# 📡 Radar de Tendencias — Plataforma de Inteligencia Digital

> Plataforma web de monitoreo, analítica estadística y exploración geográfica de tendencias digitales con enfoque prioritario en **México** (32 entidades, +240 municipios/ciudades y arquitectura preparada hasta nivel **Colonia**) y cobertura **Mundial** (174 países en mapamundi y cartografía regional de 239 territorios).

![Versión](https://img.shields.io/badge/versión-0.2.0-2563EB)
![Node.js](https://img.shields.io/badge/Node.js-%3E%3D20.x-339933?logo=node.js&logoColor=white)
![React](https://img.shields.io/badge/React-19.3-61DAFB?logo=react&logoColor=black)
![Vite](https://img.shields.io/badge/Vite-8.4-646CFF?logo=vite&logoColor=white)
![React Router](https://img.shields.io/badge/React_Router-7.x-CA4245?logo=reactrouter&logoColor=white)
![pnpm](https://img.shields.io/badge/pnpm-11.x-F69220?logo=pnpm&logoColor=white)
![Base de datos](https://img.shields.io/badge/DB-SQL%20Server%20%7C%20MySQL-CC2927)
![Pruebas](https://img.shields.io/badge/tests-77%20passing-16A34A)

[Problemática](#-la-problemática) • [Solución y Flujo](#-solución-y-flujo-de-inteligencia) • [Motores de Inteligencia](#-motores-de-inteligencia-y-analítica) • [Stack](#-stack-tecnológico) • [Estructura](#-estructura-del-código) • [Base de Datos](#-base-de-datos-sql-server--mysql) • [Instalación](#-instalación-y-uso) • [Variables de Entorno](#-variables-de-entorno) • [Endpoints](#-endpoints-de-la-api) • [Pruebas](#-pruebas-automatizadas)

---

## 🎯 La Problemática

En equipos de comunicación, marketing, investigación y análisis territorial, monitorear qué está buscando y conversando la audiencia en tiempo real suele ser lento, fragmentado y manual:

| Desafío Tradicional | Impacto en Analistas | Impacto en Toma de Decisiones |
| :--- | :--- | :--- |
| **Datos fragmentados en múltiples plataformas** | Horas perdidas revisando por separado Google Trends, noticias, buscadores y redes sin un formato unificado. | Visión parcial o tardía de los temas que realmente dominan la conversación. |
| **Falta de granularidad geográfica** | Tendencias nacionales que ocultan diferencias críticas entre estados, municipios o ciudades clave. | Estrategias genéricas que no reflejan las prioridades locales de cada región. |
| **Reportes manuales y subjetivos** | Capturas de pantalla y hojas de cálculo armadas a mano sin métricas comparables de crecimiento o ciclo de vida. | Decisiones basadas en intuición en lugar de velocidad de crecimiento, participación por categoría y datos históricos. |
| **Sin control de acceso ni gobierno** | Herramientas públicas abiertas sin trazabilidad de consultas, cuotas ni roles por equipo. | Riesgo operativo y costos descontrolados al consultar APIs comerciales externas. |

---

## 🛡️ Solución y Flujo de Inteligencia

**Radar de Tendencias** centraliza la captura, normalización, análisis y exportación de señales digitales bajo una arquitectura cliente-servidor con control de acceso basado en roles (**RBAC**), licencias por vigencia y cuotas diarias:

```mermaid
flowchart LR
    EXT["Fuentes Externas\n(Google Trends, DataForSEO,\nNoticias, YouTube, Apple)"] -->|"Caché + Cola FIFO + Rate-limit"| API["API Node.js (MVC)\nAuth RBAC · Cuotas · Historial"]
    API <--> DB[("SQL Server / MySQL\nUsuarios, Roles, Snapshots,\nCategorías, Consultas")]
    API -->|"Desarrollo: Vite Plugin\nProducción: IIS / Apache Proxy"| UI["Frontend React 19\nPULSO · BUSCAR · Mapas SVG · Reportes"]
```

1. **Captura y Respaldo Inteligente:** Consulta tendencias en vivo y volumen real de búsqueda (DataForSEO + Google Trends + Google Noticias + YouTube + Apple), con caché acotada en memoria, deduplicación de peticiones concurrentes y respaldo automático ante límites temporales (`429`).
2. **Clasificación y Muestreo Histórico:** Clasifica automáticamente cada tema en **16 categorías + Otros** (con corrección manual persistente para administradores) y almacena snapshots horarios por estado (`estados-hora`).
3. **Exploración Territorial y Demográfica:** Permite navegar desde ámbito **Mundial** hasta **País → Estado → Ciudad / Municipio** (y arquitectura preparada hasta **Colonia**), junto con perfiles demográficos estimados por edad y sexo.
4. **Acción y Reporteo:** Exportación nativa a **Excel (`.xlsx`)** multipágina y **CSV** sanitizado, consultas guardadas reutilizables y motor de alertas por influencia de categoría.

---

## 🧠 Motores de Inteligencia y Analítica

```text
                ┌──────────────────────────────────────────┐
                │   Motores de Inteligencia de Tendencias  │
                └────────────────────┬─────────────────────┘
        ┌────────────────────────────┼────────────────────────────┐
        ▼                            ▼                            ▼
┌────────────────────┐    ┌────────────────────┐    ┌────────────────────────┐
│  Ciclo de Vida y   │    │ Perfil Demográfico │    │  Alertas por Influencia│
│   Estados-Hora     │    │  Estimado (INEGI)  │    │      de Categoría      │
└────────────────────┘    └────────────────────┘    └────────────────────────┘
```

### 1. 📈 Ciclo de Vida, Picos y Movimiento (`estados-hora`)
Analiza series temporales y presencia horaria por entidad para detectar picos respecto a la línea base, velocidad de crecimiento, vida media del interés (90 días) y estado actual de cada tema (*Nuevas*, *En crecimiento*, *En su punto máximo*, *Estables*, *En disminución*, *Perdiendo relevancia*).

### 2. 👥 Perfil Demográfico Estimado (`ENDUTIH — INEGI`)
Dado que los buscadores públicos no exponen edad ni sexo directo, el sistema estima el perfil demográfico cruzando la distribución geográfica del tema con microdatos oficiales de usuarios de internet de la **ENDUTIH (INEGI)**:

$$\text{Perfil}(\text{edad}, \text{sexo}) \propto \sum_{e \in \text{estados}} w_e \cdot U(e, \text{edad}, \text{sexo}) \cdot A_{\text{cat}}(\text{edad}, \text{sexo})$$

Donde $w_e$ es el peso del tema en el estado $e$, $U$ son los usuarios de internet por edad/sexo en ese estado y $A_{\text{cat}}$ es la afinidad de actividad en línea asociada a la categoría.

### 3. 🔔 Motor de Alertas por Influencia de Categoría (`src/features/alerts/`)
Evalúa cambios estructurales en el **Pulso** comparando la ventana actual contra la previa para detectar:
- **Cambio de categoría líder** en una región.
- **Picos de aceleración** cuando una categoría supera umbrales de crecimiento porcentual y participación mínima.

### 4. 🗺️ Jerarquía Geográfica Extensible (`src/utils/geo/geoHierarchy.js`)
Modelo en cascada **`País → Estado → Ciudad / Municipio → Colonia`** con cartografía SVG vectorial propia (32 estados de México, +240 municipios/ciudades y 239 mapas regionales en `public/geo/*.json`). El nivel `Colonia` ya cuenta con contrato en el store y modelo geográfico para futuras integraciones hiperlocales.

---

## 💻 Stack Tecnológico

| Capa | Tecnologías |
| :--- | :--- |
| **Frontend** | [React 19](https://react.dev/), [Vite 8](https://vite.dev/), [React Router 7](https://reactrouter.com/), [Recharts 3](https://recharts.org/), CSS con temas (claro/oscuro/sistema), SVG vectorial |
| **Estado y Arquitectura** | Store reactivo nativo (`useSyncExternalStore`), módulos por dominio (`src/features/`), `React.lazy` + precarga en segundo plano (`requestIdleCallback`) |
| **Backend / API** | [Node.js 20+ LTS](https://nodejs.org/) (ESM nativo `http`), arquitectura MVC + capa de servicios, caché acotada en memoria y cola FIFO |
| **Base de Datos** | Microsoft SQL Server (`mssql` / `msnodesqlv8` para LocalDB o TCP) y MySQL / MariaDB (`mysql2`) |
| **Gestor de Paquetes** | [pnpm 11](https://pnpm.io/) (`pnpm-lock.yaml` + `pnpm-workspace.yaml`) |
| **Seguridad** | Sesiones en cookie `HttpOnly`, hashing `scrypt`, códigos de recuperación `SHA-256`, RBAC granular, rate-limit y sanitización anti-fórmulas en CSV/XLSX |
| **Pruebas** | Ejecutor nativo `node:test` (**77 pruebas** unitarias y de integración) |
| **Producción** | Windows Server + **IIS** (`web.config` con URL Rewrite + ARR) o **Apache / XAMPP** (`mod_proxy`) + **NSSM** |

---

## 📂 Estructura del Código

> Para el detalle completo del antes/después y el porqué de cada carpeta y decisión arquitectónica, consulta **[ARQUITECTURA.md](ARQUITECTURA.md)**.

```text
tendencias/
├── public/
│   └── geo/                  # Cartografía regional SVG JSON (239 países + índice global)
├── scripts/                  # Generadores offline de mapas y microdatos ENDUTIH
├── server/
│   ├── apiServer.js          # Punto de entrada HTTP autónomo para producción
│   ├── app.js                # Enrutador central, cabeceras de seguridad y manejo de errores
│   ├── vitePlugin.js         # Integración del backend dentro de Vite en desarrollo
│   ├── cli/                  # CLIs de terminal para administración de usuarios y roles
│   ├── config/               # Carga de .env, constantes operativas y catálogo RBAC
│   ├── controllers/          # Controladores HTTP por dominio
│   ├── db/                   # Adaptador unificado MSSQL/MySQL, esquemas SQL y migrador
│   ├── middlewares/          # Validación de sesión, cookies y permisos
│   ├── models/               # Consultas parametrizadas a base de datos
│   ├── routes/               # Definición declarativa de rutas y permisos
│   ├── services/             # Lógica de negocio, caché de feeds, DataForSEO, cola Trends y correo
│   ├── tests/                # Pruebas de integración del servidor, seguridad y API
│   └── utils/                # Criptografía scrypt, rate-limit, normalización, fechas MX y errores
├── src/
│   ├── api/                  # Clientes HTTP centralizados (auth, admin, dataforseo, compare, etc.)
│   ├── components/           # UI compartida (mapas SVG, gráficas Recharts, tarjetas y diálogos)
│   ├── features/             # Módulos por dominio de negocio
│   │   ├── pulse/            # Monitoreo general y categorías
│   │   ├── search/           # Modos zona/tema y catálogo priorizado (Google, Meta, TikTok)
│   │   ├── reports/          # Exportadores CSV/XLSX y configuración de reportes
│   │   ├── alerts/           # Motor de alertas por influencia de categoría
│   │   ├── legacy/           # Vistas preservadas durante la transición
│   │   └── admin/            # Administración de usuarios, roles y solicitudes
│   ├── hooks/                # Hooks reutilizables (carga asíncrona, solicitudes pendientes)
│   ├── lib/                  # Analítica pura (estadística, ciclo de vida, demografía) y sources/
│   ├── routes/               # Configuración centralizada de rutas, permisos y lazy-loading
│   ├── stores/               # Store global reactivo de filtros (filtersStore)
│   ├── utils/                # Utilidades puras (fechas, formato, tiempo, nombres, tema)
│   │   └── geo/              # Catálogos geográficos, mapas SVG y jerarquía hasta Colonia
│   ├── views/                # Pantallas actuales de la aplicación y autenticación
│   ├── App.jsx / Root.jsx    # Shell principal, React Router y ciclo de sesión
│   └── styles.css            # Hoja de estilos responsiva (escritorio, tablet y móvil)
├── pnpm-workspace.yaml       # Overrides y allowBuilds para pnpm v11
├── web.config                # Reglas de IIS (reverse proxy /api y protección de carpetas)
├── apache-tendencias.conf    # Configuración equivalente para Apache / XAMPP
├── ARQUITECTURA.md           # Registro de decisiones arquitectónicas (antes y después)
└── DESPLIEGUE.md             # Manual operativo de despliegue y mantenimiento en producción
```

---

## 🗄️ Base de Datos (SQL Server & MySQL)

El sistema incluye un adaptador dual en `server/db/` compatible con **Microsoft SQL Server** y **MySQL / MariaDB** con el mismo migrador idempotente (`pnpm run db:init`).

### Opción A — SQL Server (LocalDB en Windows o Servidor TCP)
```powershell
# Si usas LocalDB en desarrollo:
sqllocaldb start MSSQLLocalDB

# Crear base de datos, tablas, índices, roles y permisos:
pnpm run db:init
```

### Opción B — MySQL 8.0+ / MariaDB 10.6+
Configura `DB_CLIENT=mysql` y tus credenciales `MYSQL_*` en `.env`, luego ejecuta:
```bash
pnpm run db:init
```

---

## 🚀 Instalación y Uso

### Prerrequisitos
- **Node.js** `>= 20.0.0` (probado en Node 20 LTS y 24.x)
- **pnpm** `>= 10.0.0` (el proyecto declara `pnpm@11.22.0`)
- **SQL Server** (LocalDB / Express / Standard) o **MySQL 8+ / MariaDB 10.6+**

### 1. Clonar e instalar dependencias
```bash
git clone https://github.com/RVCH-77/Tendencias.git
cd Tendencias
pnpm install
```

### 2. Configurar variables de entorno
```powershell
# Windows PowerShell
Copy-Item .env.example .env

# Linux / macOS
cp .env.example .env
```

### 3. Inicializar base de datos y crear administrador
```bash
pnpm run db:init
pnpm run user -- add admin --role admin --first "Administrador" --last "Sistema"
```

### 4. Ejecutar en desarrollo
```bash
# Servidor local (Vite + API integrada en http://localhost:5173/)
pnpm run dev

# Exponer en red local para probar en celular/tablet
pnpm run dev:movil
```

### 5. Compilación y producción
```bash
pnpm test          # Ejecuta las 77 pruebas automatizadas
pnpm run build     # Genera el bundle optimizado en ./dist
pnpm run api       # Levanta la API autónoma en 127.0.0.1:3000
```

### 🛠️ Scripts y CLI de Administración

| Comando | Descripción |
| :--- | :--- |
| `pnpm run dev` | Inicia Vite con el intermediario de la API integrado en desarrollo. |
| `pnpm run dev:movil` | Expone el entorno de desarrollo en la red local (`--host`). |
| `pnpm run build` | Compila activos estáticos optimizados en `dist/`. |
| `pnpm run preview` | Previsualiza localmente la compilación de `dist/`. |
| `pnpm run api` | Ejecuta el servidor API independiente (`server/apiServer.js`). |
| `pnpm run db:init` | Crea/actualiza esquema, tablas, roles y permisos base (idempotente). |
| `pnpm test` | Ejecuta la suite completa de 77 pruebas unitarias y de integración. |

```bash
# Gestión de usuarios
pnpm run user -- list                                      # Lista cuentas activas y último acceso
pnpm run user -- list --pending                            # Lista solicitudes pendientes y rechazadas
pnpm run user -- add <usuario> --role <rol>                # Crea cuenta aprobada inmediatamente
pnpm run user -- approve <usuario> --role analista         # Aprueba solicitud pendiente
pnpm run user -- reject <usuario>                          # Rechaza solicitud
pnpm run user -- passwd <usuario>                          # Cambia contraseña e invalida sesiones
pnpm run user -- recovery <usuario>                        # Genera nuevo código de recuperación
pnpm run user -- role <usuario> <rol>                      # Asigna nuevo rol
pnpm run user -- license <usuario> 2027-12-31              # Define vigencia (o 'none')
pnpm run user -- limit <usuario> 150                       # Define cupo diario (o 'none')
pnpm run user -- disable|enable|unlock|delete|restore <u>  # Cambia estado de la cuenta

# Gestión de roles y permisos
pnpm run role -- list
pnpm run role -- create <nombre> --perms pulso.ver,tema.ver
```

---

## ⚙️ Variables de Entorno

Solo las variables con prefijo `VITE_` llegan al navegador; el resto permanece exclusivamente en Node.js.

| Variable | Por defecto | Req. | Descripción |
| :--- | :--- | :---: | :--- |
| `DB_CLIENT` | `mssql` | Sí | Motor de base de datos: `mssql` o `mysql`. |
| `DB_NAME` | `tendencias` | Sí | Nombre de la base de datos. |
| `MSSQL_CONNECTION_STRING` | LocalDB ODBC 17 | Cond. | Cadena ODBC para SQL Server con autenticación integrada o LocalDB. |
| `MSSQL_SERVER` / `MSSQL_PORT` | `localhost` / `1433` | Cond. | Host y puerto TCP de SQL Server (si no usas cadena ODBC). |
| `MSSQL_USER` / `MSSQL_PASSWORD` | — | Cond. | Credenciales SQL Server por autenticación SQL. |
| `MYSQL_HOST` / `MYSQL_PORT` | `localhost` / `3306` | Cond. | Host y puerto para `DB_CLIENT=mysql`. |
| `MYSQL_USER` / `MYSQL_PASSWORD` | — | Cond. | Credenciales de MySQL / MariaDB. |
| `REGISTRATION_MODE` | `approval` | No | Modo de registro: `approval`, `open` o `closed`. |
| `PASSWORD_RECOVERY` | `code` | No | Recuperación: `code` (código único SHA-256) o `email`. |
| `DEFAULT_LICENSE_DAYS` | `365` | No | Vigencia propuesta en días (`0` = sin vencimiento). |
| `DEFAULT_DAILY_LIMIT` | `100` | No | Cupo diario propuesto por usuario (`0` = ilimitado). |
| `SESSION_HOURS` | `8` | No | Duración de la sesión activa en horas. |
| `COOKIE_SECURE` | `false` | No | `true` cuando el sitio se sirve bajo HTTPS. |
| `COOKIE_PATH` | `/` | No | Ruta de la cookie de sesión (ej. `/tendencias/` en subcarpeta). |
| `TRENDS_HISTORY` | `on` | No | Muestreo horario automático de tendencias estatales (`on` / `off`). |
| `TRENDS_RETENTION_DAYS` | `365` | No | Días de retención del historial horario. |
| `MAIL_TRANSPORT` | `none` | No | Transporte de correo: `none`, `console` o proveedor configurado. |
| `APP_URL` | `http://localhost:5173/` | No | URL pública base para enlaces en correos. |
| `HOST` / `PORT` | `127.0.0.1` / `3000` | No | Interfaz y puerto de `server/apiServer.js`. |
| `DATAFORSEO_LOGIN` / `DATAFORSEO_PASSWORD` | *(vacío)* | No | Credenciales de DataForSEO para volumen real y municipios (opcional `DATAFORSEO_BASIC_AUTH`). |
| `DATAFORSEO_SANDBOX` | `false` | No | `true` usa `sandbox.dataforseo.com` sin costo; `false` usa datos en vivo. |
| `DATAFORSEO_TRENDS_FALLBACK` | `on` | No | Respaldo automático cuando Google Trends devuelve `429`/captcha. |
| `DATAFORSEO_TRENDS_PRIMARY_MX` | `on` | No | Usa DataForSEO como fuente principal para mapas municipales en México. |
| `VITE_API_BASE` | *(vacío)* | No | Prefijo de rutas `/api` en producción (ej. `/tendencias`). |
| `VITE_YOUTUBE_API_KEY` | *(vacío)* | No | Llave opcional de YouTube Data API v3. |

---

## 📡 Endpoints de la API

Todas las rutas (excepto `/health` y los flujos públicos de `/api/auth/*`) exigen cookie de sesión válida y permisos RBAC.

| Método | Endpoint | Acceso | Descripción |
| :--- | :--- | :--- | :--- |
| `GET` | `/health` | Público | Estado de salud del servidor API. |
| `POST` | `/api/auth/login` | Público | Inicio de sesión y emisión de cookie `HttpOnly`. |
| `POST` | `/api/auth/logout` | Sesión | Cierre de sesión y revocación en base de datos. |
| `GET` | `/api/auth/me` | Sesión | Perfil, rol, permisos y licencia del usuario actual. |
| `POST` | `/api/auth/register` | Público | Registro o solicitud de nueva cuenta según `REGISTRATION_MODE`. |
| `POST` | `/api/auth/recover-code` | Público | Recuperación de contraseña con código de un solo uso. |
| `GET` | `/api/gtrends`, `/api/gtrends/all` | `datos.consultar` | Tendencias de Google por país o entidad federativa. |
| `GET` | `/api/gnews`, `/api/gnews/search` | `datos.consultar` | Titulares y búsqueda en Google Noticias. |
| `GET` | `/api/suggest` | `datos.consultar` | Minería de autocompletado por país e idioma. |
| `GET` | `/api/compare` | `datos.consultar` | Comparativa de 1 a 5 términos por periodo, categoría, país/estado/ciudad. |
| `GET` | `/api/dataforseo/*` | `datos.consultar` | Volumen de búsqueda, localidades y tendencias municipales vía DataForSEO. |
| `GET` | `/api/history/state`, `/movers`, `/categories` | `datos.consultar` | Historial estatal, movimiento horario (*estados-hora*) y participación por categoría. |
| `GET` / `POST` | `/api/categories/overrides`, `/set` | `categorias.administrar` | Correcciones manuales persistentes de clasificación temática. |
| `GET` / `POST` / `DELETE` | `/api/saved-queries` | `consultas.guardar` | Gestión de consultas guardadas del usuario. |
| `GET` / `POST` | `/api/usage` | Sesión | Consulta y registro del consumo diario contra cuota. |
| `GET` / `POST` / `PATCH` | `/api/admin/users`, `/requests`, `/roles` | `usuarios.*` / `roles.*` | Administración integral de cuentas, solicitudes, licencias y RBAC. |

---

## 🔐 Seguridad y Rendimiento

- **Credenciales y sesiones:** Hashing `scrypt` con sal aleatoria; códigos de recuperación de 80 bits guardados solo como hash `SHA-256`; bloqueo progresivo ante intentos fallidos por usuario e IP.
- **Aislamiento del intermediario:** Lista blanca de destinos externos, límite de 3 MB y timeout de 15 s por petición, cabeceras `X-Content-Type-Options: nosniff`, `X-Frame-Options: DENY` y `Content-Security-Policy: sandbox`.
- **Resiliencia y velocidad:** Caché acotada en memoria (1,500 entradas / 80 MB), deduplicación de peticiones simultáneas idénticas, cola FIFO por usuario en comparaciones y *code splitting* por pantalla con `React.lazy`.

---

## 🧪 Pruebas Automatizadas

La suite ejecuta **77 pruebas** con el runner nativo `node:test` cubriendo criptografía, sesiones, RBAC, cuotas, sanitización CSV/XLSX, estadística, ciclo de vida, demografía ENDUTIH, mapas municipales, `filtersStore`, `geoHierarchy` y alertas por influencia de categoría:

```bash
pnpm test
```

---

## 🚢 Despliegue y Documentación Adicional

- **[ARQUITECTURA.md](ARQUITECTURA.md):** Explicación detallada del diseño modular, cambios antes/después y decisiones técnicas.
- **[DESPLIEGUE.md](DESPLIEGUE.md):** Guía paso a paso para publicar en Windows Server con **IIS** (`web.config`) o **Apache/XAMPP** (`apache-tendencias.conf`) y servicio **NSSM**.
