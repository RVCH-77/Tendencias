# Arquitectura y Registro de Cambios — Tendencias

Documento técnico que explica la refactorización realizada para preparar **Tendencias** hacia una estructura escalable, mantenible y alineada con la evolución del producto (**PULSO + BUSCAR**, alertas por influencia de categoría, reportes personalizables, expansión geográfica hasta nivel **Colonia** y futuras integraciones con **Google, Meta y TikTok**).

---

## 1. Resumen ejecutivo: Antes vs. Después

| Área | Antes | Después | Por qué se cambió |
|---|---|---|---|
| **Organización de `src/lib/`** | 46 archivos mezclados (HTTP, APIs, mapas, geografía, exportadores, utilidades y analítica en una sola carpeta plana) | Solo analítica pura + `sources/` (17 módulos); el resto migrado a `src/api/`, `src/utils/`, `src/utils/geo/` y `src/features/reports/` | Evitar el patrón "cajón de sastre", reducir acoplamiento y facilitar encontrar dónde vive cada responsabilidad. |
| **Carpetas vacías duplicadas** | Existían `src/context/`, `src/pages/` y `src/routers/` vacías | Eliminadas | Evitar confusión entre `routers/` vs `routes/` y `pages/` vs `views/`. |
| **Enrutamiento (Router)** | Hook manual `src/hooks/useHashRoute.js` + estado local `view` en `App.jsx` (solo `/consultas` y `/admin` tenían URL) | **`react-router-dom` v7** (`HashRouter`, `<Routes>`, `<Route>`, `useNavigate`, `useLocation`, `useSearchParams`) | Todas las vistas tienen URL real, funcionan botones Atrás/Adelante y recarga (F5), y se reduce código artesanal en `App.jsx`. |
| **Estado de filtros compartidos** | Estados sueltos (`topic`, `period`, `country`) en `App.jsx` pasados manualmente por props | Store centralizado en `src/stores/filtersStore.js` (patrón tipo Zustand con `useSyncExternalStore`) | Compartir filtros (`País → Estado → Ciudad → Colonia`, fechas, plataforma, demografía, modo de búsqueda) entre `PULSO`, `BUSCAR`, reportes y alertas sin *prop drilling*. |
| **Estructura por dominio** | Solo carpeta plana `src/views/` | Nueva capa `src/features/` (`pulse`, `search`, `reports`, `alerts`, `legacy`, `admin`) | Permitir crecer cada módulo de negocio de forma independiente sin romper las vistas actuales. |
| **Gestor de paquetes** | `npm` (`package-lock.json`) | **`pnpm` v11** (`pnpm-lock.yaml` + `pnpm-workspace.yaml`) | Instalaciones más rápidas, manejo estricto de dependencias y menor consumo de disco. |
| **Cobertura de pruebas** | 71 pruebas (`src/lib/*.test.js` y `server/tests/*.test.js`) | **77 pruebas** cubriendo también `src/stores/`, `src/utils/**/` y `src/features/**/` | Garantizar que las nuevas capas (store, geografía jerárquica y motor de alertas) nazcan probadas desde el inicio. |

---

## 2. Estructura de carpetas resultante y el "por qué" de cada una

```text
tendencias/
├── package.json              # Scripts, dependencias y packageManager: pnpm@11.22.0
├── pnpm-workspace.yaml       # Overrides (@azure/msal-node) y allowBuilds (msnodesqlv8)
├── pnpm-lock.yaml            # Lockfile oficial de pnpm (reemplaza package-lock.json)
├── web.config                # Configuración IIS (proxy /api y servicio de dist/)
├── server/                   # Backend Node.js ESM (API, auth, BD MSSQL/MySQL, servicios)
└── src/
    ├── api/                  # Capa de comunicación HTTP y clientes de backend
    ├── components/           # Componentes UI compartidos entre múltiples vistas
    ├── features/             # Módulos organizados por dominio de negocio
    │   ├── pulse/            # Módulo PULSO (monitoreo general y categorías)
    │   ├── search/           # Módulo BUSCAR (zona/tema y catálogo Google/Meta/TikTok)
    │   ├── reports/          # Exportadores (CSV, XLSX, futuro PDF) y configuración
    │   ├── alerts/           # Motor de alertas por influencia de categoría
    │   ├── legacy/           # Vistas anteriores preservadas temporalmente
    │   └── admin/            # Administración de usuarios, roles y solicitudes
    ├── hooks/                # Hooks genéricos reutilizables
    ├── lib/                  # Analítica pura de tendencias, demografía y adaptadores legacy
    ├── routes/               # Definición centralizada de rutas, permisos y lazy-loading
    ├── stores/               # Estado global compartido (filtros)
    ├── utils/                # Utilidades puras (fechas, formato, tiempo, nombres, tema)
    │   └── geo/              # Catálogos geográficos, mapas SVG y jerarquía hasta Colonia
    └── views/                # Pantallas actuales (se migrarán progresivamente a features/)
```

### Detalle por carpeta

1. **`src/api/`**
   - **Qué contiene:** `httpClient.js`, `http.js`, `api.js`, `auth.js`, `admin.js`, `categoryApi.js`, `compare.js`, `dataforseo.js`, `savedQueries.js`, `trendHistory.js`, `usage.js`.
   - **Por qué existe:** Centraliza todas las peticiones al backend, el manejo de sesión expirada (`401`), permisos (`403`) y límites de cuota (`429`). Evita que las vistas hagan `fetch` directo o dupliquen lógica de red.

2. **`src/routes/navigation.js`**
   - **Qué contiene:** Mapa de pantallas con carga diferida (`React.lazy`), rutas (`/pulso`, `/estados`, `/tema`, `/busquedas`, `/comparar`, `/categorias`, `/consultas`, `/admin`), grupos de menú y filtro por permisos (`resolveAllowedNav`).
   - **Por qué existe:** Sacó ~60 líneas de configuración repetitiva fuera de `src/App.jsx`, dejando un único lugar de verdad para permisos y rutas.

3. **`src/stores/filtersStore.js`**
   - **Qué contiene:** Store reactivo implementado con `useSyncExternalStore` (API nativa de React 19, sin dependencias adicionales). Guarda:
     - Geografía: `country`, `state`, `city`, `neighborhood` (*colonia*).
     - Tiempo: `period`, `dateFrom`, `dateTo`.
     - Búsqueda: `searchMode` (`'zone' | 'topic'`), `topic`, `phraseMode`.
     - Fuente y demografía: `platform`, `ageGroup`, `sex`.
   - **Por qué se diseñó así:** Al cambiar un nivel geográfico superior (ej. cambiar de `Estado`), limpia automáticamente los niveles inferiores dependientes (`Ciudad` y `Colonia`) a menos que vengan explícitamente en el mismo `setState` (por ejemplo, al restaurar una consulta guardada).

4. **`src/utils/` y `src/utils/geo/`**
   - **Qué contiene `src/utils/`:** Funciones puras sin estado de negocio (`dates.js`, `format.js`, `names.js`, `periods.js`, `safeUrl.js`, `theme.js`, `time.js`).
   - **Qué contiene `src/utils/geo/`:** `countries.js`, `states.js`, `regions.js`, `mxLocations.js`, `mexicoGeo.js`, `mexicoMap.js`, `munGeo.js`, `worldMap.js` y el nuevo **`geoHierarchy.js`**.
   - **Por qué se creó `geoHierarchy.js`:** Define la jerarquía **`País → Estado → Ciudad / Municipio → Colonia`** desde hoy. Aunque las APIs públicas actuales llegan hasta ciudad/municipio, el contrato para `neighborhood` (Colonia) ya existe en el modelo para activarlo en el futuro sin reescribir pantallas ni filtros.

5. **`src/features/`**
   - **`pulse/`:** Punto de entrada para la vista de monitoreo general.
   - **`search/`:** Define los dos modos de búsqueda (`Qué buscan en una zona geográfica` y `Buscar tema`) y el catálogo priorizado de plataformas (**Google, YouTube, Instagram, Facebook y TikTok**, descartando Reddit como prioridad).
   - **`reports/`:** Agrupa `csv.js`, `xlsx.js` y el contrato de configuración acotada (`DEFAULT_REPORT_CONFIG`) para elegir bloques, formato (`Excel`/`PDF`) y orientación.
   - **`alerts/`:** Contiene `evaluateCategoryInfluenceAlerts()`, motor inicial que detecta **cambios de categoría líder** y **picos de aceleración por influencia** dentro de `PULSO`.
   - **`legacy/` y `admin/`:** Mantienen accesibles las vistas existentes (`CompareView`, `SavedView`, `LabView`, `AdminView`) para no interrumpir producción durante la transición.

6. **`src/lib/` (capa en transición)**
   - **Por qué se conservó con 17 módulos:** Contiene la lógica estadística y de análisis ya probada (`stats.js`, `lifecycle.js`, `momentum.js`, `categories.js`, `demographics.js`, `demographicsData.js`, etc.) y `sources/`. Moverlos de golpe no aportaba valor inmediato; se irán migrando conforme se intervenga cada dominio o cuando `sources/` pase al backend.

---

## 3. Decisiones técnicas clave

### A. Migración a `pnpm` v11
- Se eliminó `package-lock.json` (y se agregó a `.gitignore` para evitar conflictos futuros) y se generó `pnpm-lock.yaml`.
- Se creó `pnpm-workspace.yaml` porque en **pnpm v11** la configuración de `overrides` (`@azure/msal-node`) y permisos de scripts nativos (`allowBuilds: { msnodesqlv8: true }`) ya no se lee desde `package.json`.
- Se actualizaron los comandos de `npm` a `pnpm` en `README.md`, `DESPLIEGUE.md` y el mensaje de error en `src/api/http.js`.

### B. `react-router-dom` con `HashRouter` (y no `BrowserRouter` por ahora)
- Se eligió **`HashRouter`** por compatibilidad directa con dos requisitos actuales de producción:
  1. **`web.config` en IIS** hoy reescribe rutas directamente hacia `dist/{R:1}` sin fallback SPA a `dist/index.html`; usar `BrowserRouter` sin modificar IIS provocaría errores `404` al recargar subrutas.
  2. **`server/services/mailService.js`** genera enlaces de verificación y recuperación con `#` (`#/confirmar?token=…` y `#/restablecer?token=…`).
- Si en el futuro se desean URLs sin `#`, el cambio a `BrowserRouter` queda trivial (ajustando `src/main.jsx`, `web.config`, `apache-tendencias.conf` y `mailService.js`).

### C. Depuración sin romper producción
- No se borraron las vistas actuales ni se alteraron los cambios locales previos en `server/services/dataforseoService.js` y `src/views/StatesView.jsx`.
- Todos los movimientos de archivos (30 archivos en total en 3 bloques controlados) se realizaron actualizando automáticamente sus importaciones relativas y validando después de cada bloque con pruebas y compilación.

---

## 4. Verificación final

- **Pruebas unitarias (`pnpm test`):** **77 / 77 aprobadas** (71 existentes + 6 nuevas en `filtersStore.test.js`, `geoHierarchy.test.js` y `alerts.test.js`).
- **Compilación de producción (`pnpm run build`):** Exitosa (~550 ms, `vite v8.4.2`, code splitting intacto por pantalla).

---

## 5. Próximos pasos recomendados

1. **Hacer commit de esta base** antes de iniciar el desarrollo de nuevas pantallas.
2. **Backend escalable (`server/providers/` y `server/jobs/`):**
   - Capa de conectores normalizados para integrar **Meta (Facebook/Instagram)** y **TikTok** junto a **Google/DataForSEO**.
   - Jobs periódicos de ingesta + caché compartida + persistencia de alertas por influencia de categoría.
3. **Interfaz nueva (`PULSO` + `BUSCAR`):**
   - Encabezado superior (`Desconectar`, `Ayuda / FAQs`, redes sociales) y pestañas principales `PULSO` / `BUSCAR`, usando hojas CSS modulares por feature para no seguir creciendo `src/styles.css`.
   - Modal de generación de reportes (`Excel` + `PDF`) y dictado por voz en `BUSCAR`.
4. **Calidad y despliegue:**
   - Agregar suite `e2e/` (Playwright) y script `deploy.ps1` para despliegues reproducibles en Windows / IIS.
