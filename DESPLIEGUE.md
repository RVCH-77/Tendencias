# Guía de despliegue — Radar de tendencias

Cómo dejar el proyecto funcionando en el servidor Windows (IIS) de `35.153.74.96`.

**Resumen en una línea:** IIS sirve los archivos estáticos (`dist/`) **y aparte** corre un
proceso de Node que atiende las rutas `/api/…`. Se necesitan los dos. IIS hace de *reverse
proxy*: recibe `/tendencias/api/…` por el puerto 80 y se lo pasa por dentro a Node
(`localhost:3000`), así que **no hay que abrir ningún puerto en AWS**.

---

## 1. Por qué hace falta un proceso de Node

La app consulta Google Trends, Google Noticias, el autocompletado de Google, Reddit y Apple.
**Ninguna de esas fuentes permite llamadas directas desde el navegador** (bloqueo por CORS), así
que el proyecto tiene un intermediario propio que hace las consultas del lado del servidor,
guarda las respuestas en caché y respeta el límite de Reddit de ~1 consulta por minuto.

Ese intermediario expone estas rutas:

| Ruta | Fuente |
|---|---|
| `/api/gtrends?geo=MX` | Google Trends — "Tendencias ahora" |
| `/api/suggest?…` | Autocompletado de Google |
| `/api/gnews`, `/api/gnews/search?q=…` | Google Noticias |
| `/api/apple/music/…`, `/api/apple/podcasts/…` | Apple Music y Podcasts |
| `/api/reddit/r/…` | Feeds RSS de Reddit |

**El punto importante:** esas rutas no son archivos. `pnpm run build` genera `dist/` con puro
HTML, JS y CSS. Si solo se copia `dist/` a IIS, el navegador pide `/api/gtrends`, IIS busca un
archivo físico llamado `api\gtrends`, no lo encuentra y responde **404**. La página carga, pero
todas las tarjetas de datos salen vacías.

> Este es exactamente el error que se vio en la primera subida: en la consola del navegador
> aparecían ~15 errores `404 (Not Found)`, todos de rutas `/api/…`.
>
> (El warning `DRM might not be available from unsecure contexts` viene del reproductor de
> Spotify insertado, por ir en HTTP. Es inofensivo y no hay que hacer nada con él.)

---

## 2. Qué se cambió en el código

Antes, el intermediario solo vivía dentro del servidor de Vite (`pnpm run dev`), o sea que
únicamente funcionaba en local. Se hicieron estos cambios para que también pueda correr en el
servidor:

| Archivo | Cambio |
|---|---|
| `server/apiServer.js` | **Nuevo.** Servidor Node independiente que expone solo las rutas `/api/…`. Reusa el mismo código del intermediario, así que caché, rutas permitidas y límite de Reddit se comportan igual que en local. Agrega cabeceras CORS porque la página (puerto 80) y la API (puerto 3000) quedan en orígenes distintos. |
| `server/app.js` | Rutas y manejo de errores compartidos: `apiServer.js` (producción) y `vitePlugin.js` (desarrollo) usan exactamente la misma lógica. La estructura completa del servidor (MVC con servicios) está en el README, sección *Estructura del código*. |
| `src/lib/api.js` | **Nuevo.** Antepone la variable `VITE_API_BASE` a todas las llamadas a `/api/…`. |
| `src/lib/sources/*.js`, `src/lib/suggest.js` | Las 7 llamadas a `/api/…` ahora pasan por ese helper. Antes pedían rutas absolutas (`/api/gtrends`), que apuntaban a la raíz del sitio y no a la carpeta donde vive la app. |
| `.env.production` | **Nuevo.** Define `VITE_API_BASE=/tendencias`: la página pide la API al mismo servidor y puerto desde donde se cargó. |
| `web.config` | **Nuevo.** Regla de IIS que reenvía `/tendencias/api/…` a `http://localhost:3000/api/…`, y oculta `server/`, `src/` y `node_modules/` para que no se puedan descargar por URL. |
| `package.json` | Script nuevo: `pnpm run api`. |

**En desarrollo nada cambia:** `VITE_API_BASE` queda vacía y las rutas `/api/…` las sigue
atendiendo el servidor de Vite con `pnpm run dev`, igual que siempre.

---

## 3. Requisitos en el servidor

- **Node.js 20 o superior** (se probó con 24.13.0). Verifícalo con `node -v`.
- IIS ya sirviendo el sitio (ya está: `http://35.153.74.96/tendencias/dist/`).
- Dos módulos gratuitos de Microsoft para IIS, instalados en el servidor:
  - **URL Rewrite** — https://www.iis.net/downloads/microsoft/url-rewrite
  - **Application Request Routing (ARR) 3.0** — https://www.iis.net/downloads/microsoft/application-request-routing
- No hace falta abrir puertos: todo sale por el 80, que ya está abierto.

---

## 4. Pasos

### Paso 1 — Compilar (se puede hacer en tu máquina)

```bash
pnpm install
pnpm run build
```

Esto deja el resultado en `dist/`.

> ⚠️ Vite **incrusta** el valor de `VITE_API_BASE` dentro del JavaScript al compilar; no se lee
> en tiempo de ejecución. Como es una ruta relativa (`/tendencias`), un cambio de IP del servidor
> no obliga a recompilar. Solo habría que hacerlo si la app se mueve a otra carpeta de IIS.

### Paso 2 — Copiar el proyecto al servidor

Al servidor hay que subir **el proyecto completo**, no solo `dist/`. El proceso de Node necesita
la carpeta `server/` y el `package.json`.

Sugerencia de ubicación: `C:\apps\tendencias`

Lo que sí se puede omitir al copiar: `node_modules/` (se reinstala en el servidor).

### Paso 3 — Instalar dependencias y levantar la API

En el servidor, dentro de `C:\apps\tendencias`:

```bash
ppnpm install --prod
copy .env.example .env      # y ajusta DB_CLIENT y la conexión a la base de datos
pnpm run db:init             # crea la base, las tablas de usuarios, roles y permisos
pnpm run user -- add admin --role admin
pnpm run api
```

> **Base de datos en el servidor.** LocalDB es solo para desarrollo (corre con tu usuario de
> Windows y se apaga sola). En el servidor usa una instancia real de SQL Server (Express sirve)
> o MySQL, con un usuario propio para la app que solo tenga permisos sobre la base `tendencias`,
> y pon sus datos en `.env` (opción B de SQL Server, o el bloque MySQL). El `.env` no debe
> subirse a ningún repositorio; `web.config` ya impide que IIS lo sirva.
>
> **Registro y correos.** En el `.env` del servidor define `APP_URL` con la dirección pública de
> la página (p. ej. `APP_URL=http://35.153.74.96/tendencias/dist/`); si no, los enlaces de los
> correos apuntarán a `localhost`. Sin proveedor de correo deja `MAIL_TRANSPORT=none`: las
> solicitudes de cuenta se aprueban en Administración → Solicitudes y la contraseña se recupera
> con el código de recuperación. (`console` imprime los correos en el log de nssm: solo para probar.)

> **Historial por estado.** El servicio de la API guarda solo, cada hora, las tendencias de los
> 32 estados (Por estado → Hoy / Semana / Mes). Por eso conviene dejarlo corriendo como servicio
> (paso 4): mientras está apagado, esas horas no se guardan y no se pueden recuperar. Si tu
> máquina de desarrollo apunta a la **misma** base que el servidor, pon `TRENDS_HISTORY=off` en
> tu `.env` local para que guarde solo uno.

Debe imprimir:

```
Intermediario de datos escuchando en http://0.0.0.0:3000 (prueba: /health)
```

Compruébalo desde el navegador del servidor: `http://localhost:3000/health` debe responder
`{"ok":true,"now":"…"}`.

### Paso 4 — Dejarlo corriendo como servicio de Windows

Si solo corres `pnpm run api` en una consola, **el proceso se muere al cerrar la sesión de
escritorio remoto**. Para que sobreviva, regístralo como servicio con [nssm](https://nssm.cc/download)
(descomprime `nssm.exe` en el servidor y corre esto en una consola **como administrador**):

```bash
nssm install TendenciasAPI "C:\Program Files\nodejs\node.exe" "C:\apps\tendencias\server\apiServer.js"
nssm set TendenciasAPI AppDirectory "C:\apps\tendencias"
nssm set TendenciasAPI Start SERVICE_AUTO_START
nssm start TendenciasAPI
```

Ajusta las rutas si instalaste el proyecto en otro lado o si Node está en otra carpeta
(`where node` te la dice).

Para revisarlo después: `nssm status TendenciasAPI` · reiniciar: `nssm restart TendenciasAPI` ·
quitarlo: `nssm remove TendenciasAPI confirm`.

### Paso 5 — Configurar IIS como *reverse proxy*

Node solo escucha dentro del servidor. IIS recibe `/tendencias/api/…` por el puerto 80 y se lo
reenvía a `localhost:3000`. Por eso no hay que abrir el 3000 ni en el firewall ni en AWS.

1. Instala en el servidor **URL Rewrite** y **ARR 3.0** (enlaces en la sección 3). Los dos son
   instaladores normales de "siguiente, siguiente".
2. Activa el proxy de ARR, en una consola **como administrador**:

   ```powershell
   & "$env:windir\system32\inetsrv\appcmd.exe" set config -section:system.webServer/proxy /enabled:"True" /commit:apphost
   ```

   Debe decir `Applied configuration changes to section "system.webServer/proxy"…`.
3. Copia el `web.config` del proyecto a la **raíz** de la carpeta de IIS, junto al
   `package.json` (no dentro de `dist/`):

   ```
   C:\inetpub\wwwroot\tendencias\web.config
   ```

   Si el proyecto completo ya vive ahí, el archivo ya está en su lugar.
4. Opcional pero recomendable: haz que Node solo acepte conexiones locales.

   ```powershell
   nssm set TendenciasAPI AppEnvironmentExtra HOST=127.0.0.1
   nssm restart TendenciasAPI
   ```

Compruébalo desde **tu** máquina, no desde el servidor:
`http://35.153.74.96/tendencias/api/gtrends?geo=MX` debe devolver un JSON con datos.

#### Opción con Apache / XAMPP (si otro proyecto ya usa el puerto 80)

Solo un programa puede escuchar en el puerto 80. Si el servidor tiene XAMPP para otro proyecto,
no se usa IIS: Apache sirve también `/tendencias` con `apache-tendencias.conf`, que hace lo
mismo que `web.config`. El otro proyecto no cambia, y el servicio de IIS (`W3SVC`) se queda
detenido.

1. Copia `apache-tendencias.conf` a `C:\xampp\apache\conf\extra\httpd-tendencias.conf`. Si el
   proyecto no está en `C:\inetpub\wwwroot\tendencias`, corrige ahí las dos rutas.
2. En `C:\xampp\apache\conf\httpd.conf`, quita el `#` inicial de estas líneas, si lo tienen:

   ```
   LoadModule proxy_module modules/mod_proxy.so
   LoadModule proxy_http_module modules/mod_proxy_http.so
   ```

   y agrega al final del archivo:

   ```
   Include conf/extra/httpd-tendencias.conf
   ```
3. Revisa la sintaxis: `C:\xampp\apache\bin\httpd.exe -t` debe decir `Syntax OK`. Si dice
   otra cosa, Apache no arrancaría y **también se caería el otro proyecto**, así que no
   reinicies hasta que salga bien.
4. Reinicia Apache desde el XAMPP Control Panel (Stop y luego Start).

Apache manda la IP real del visitante en `X-Forwarded-For`, igual que IIS, así que la bitácora de
accesos funciona igual.

### Paso 6 — Subir los archivos estáticos

Copia el contenido de `dist/` (la carpeta `assets/` y el `index.html`) a la carpeta de IIS:

```
C:\inetpub\wwwroot\tendencias\dist\
```

Abre `http://35.153.74.96/tendencias/dist/` y recarga con **Ctrl+F5** (sin eso el navegador
puede seguir usando el JavaScript viejo en caché).

---

## 5. Cómo verificar que quedó bien

1. Abre `http://35.153.74.96/tendencias/dist/`.
2. Abre la consola del navegador con **F12** → pestaña **Console**.
3. **No debe haber errores 404 de `/api/…`.** El único mensaje esperado es el warning de DRM de
   Spotify, en amarillo.
4. En la pestaña **Network**, filtra por `api`: las peticiones deben ir a
   `http://35.153.74.96/tendencias/api/…` (puerto 80, sin `:3000`) y responder **200**.
5. Las tarjetas de tendencias, noticias, Reddit y Apple deben mostrar datos.

---

## 6. Si algo falla

| Síntoma | Causa probable | Qué hacer |
|---|---|---|
| **Página en blanco** y 404 en `/assets/index-….js` (sin `/tendencias/dist/`) | `dist/` compilado sin `base: './'` en `vite.config.js`: las rutas de `assets/` salen absolutas desde la raíz | Confirmar que `vite.config.js` tiene `base: './'`, recompilar con `pnpm run build` y recargar con Ctrl+F5. |
| Errores **404** en rutas `/api/…` que van a `/api/gtrends` (sin `/tendencias`) | Se subió un `dist/` viejo, compilado antes del cambio | Recompilar con `pnpm run build` y volver a subir `dist/`. Recargar con Ctrl+F5. |
| Las peticiones van a `http://35.153.74.96:3000/…` y dan `ERR_CONNECTION_TIMED_OUT` | `dist/` compilado con la IP y puerto en `.env.production` | Dejar `VITE_API_BASE=/tendencias`, recompilar y volver a subir `dist/`. |
| **"No se pudo conectar · El servidor respondió 404"** al abrir la página | El build salió sin `/tendencias`: la app pide `/api/auth/me` en la raíz. Pasaba cuando `server/config/env.js` copiaba el `VITE_API_BASE=` vacío del `.env` local (ya corregido) | Compilar con la versión actual de `env.js` y confirmar que en `dist/assets/index-….js` aparece `` `/tendencias`.replace ``. |
| **404** en `/tendencias/api/…` | La regla de reescritura no se está aplicando: falta URL Rewrite o el `web.config` no está en la raíz de `tendencias` | Instalar URL Rewrite y confirmar que `C:\inetpub\wwwroot\tendencias\web.config` existe. |
| **500.19** al abrir cualquier página de `/tendencias/` | IIS no entiende la sección `<rewrite>` porque URL Rewrite no está instalado | Instalar URL Rewrite y reiniciar IIS (`iisreset`). |
| **502.3** o **502** en `/tendencias/api/…` | ARR no tiene el proxy habilitado, o Node no está corriendo | Correr el comando `appcmd` del paso 5 y revisar `nssm status TendenciasAPI`. |
| **404** solo en la tarjeta de Reddit "Dónde se habla" (rutas `r/mexico+AskMexico+…`) | IIS rechaza las URL con `+` en la ruta (error 404.11, "doble escape") antes de pasarlas al proxy | Confirmar que el `web.config` tiene `<requestFiltering allowDoubleEscaping="true">`. El cambio aplica al instante, sin reiniciar nada. |
| Error de **CORS** en consola | La API no está respondiendo (un 404 o 502 no lleva cabeceras CORS) | Es un síntoma, no la causa: revisa primero que `/tendencias/api/gtrends?geo=MX` responda. |
| Funcionaba y dejó de funcionar tras reiniciar el servidor | El servicio no arranca solo | `nssm set TendenciasAPI Start SERVICE_AUTO_START` |
| Tarjeta de Reddit con "Reintento en N s" (error **429** en consola) | Reddit sin cuenta permite **1 consulta por ventana** (~20–60 s), compartida por todas las tarjetas de Reddit. Cada tema nuevo, cambio de periodo, recarga o pestaña extra pide un turno y reinicia la espera | Es normal si N es menor de ~60 y carga sola al llegar a 0. Para probar: **una sola pestaña**, buscar y no tocar nada 2 minutos. El intermediario usa el `x-ratelimit-reset` de Reddit para esperar solo lo necesario. |
| Tarjeta de Reddit con "Reintento en N s" y N muy grande (200–600) | Reddit puso un castigo temporal a la IP del servidor por exceso de consultas | Esperar a que termine; no recargar (cada recarga lo alarga). |
| Todo carga menos **Videos populares** (YouTube) | Falta la llave de YouTube, que es opcional | Ver `.env.example`. No es un error del despliegue. |

---

## 7. Notas para el futuro

- **Si el sitio pasa a HTTPS** no hay que cambiar nada: como la API sale por el mismo origen que
  la página, seguirá funcionando por el puerto 443.
- **Si cambia la IP del servidor** tampoco hay que recompilar; la ruta `/tendencias` es relativa.
- El puerto interno 3000 se puede cambiar con la variable de entorno `PORT`; en ese caso hay que
  cambiar también el `localhost:3000` del `web.config`.
- La variable `CORS_ORIGIN` ya no hace falta: página y API están en el mismo origen.

## 8. Actualizar a una versión nueva (servidor con Apache/XAMPP y MySQL)

Así se actualizó el 29 oct 2026 (entonces 107.22.23.167; hoy 52.90.70.7). PowerShell **como administrador** en el servidor;
el paquete `tendencias-AAAA-MM-DD.zip` copiado al escritorio.

1. **Respaldo** (archivos sin `node_modules`, base de datos y configuración de Apache):

   ```powershell
   $fecha = Get-Date -Format 'yyyyMMdd-HHmm'
   New-Item -ItemType Directory -Force C:\respaldos | Out-Null
   robocopy C:\inetpub\wwwroot\tendencias "C:\respaldos\tendencias-$fecha" /E /XD node_modules /NFL /NDL /NJH /NJS
   & "C:\Program Files\MySQL\MySQL Server 8.0\bin\mysqldump.exe" -u root -p --single-transaction --result-file="C:\respaldos\tendencias-$fecha.sql" tendencias
   Copy-Item C:\xampp\apache\conf\extra\httpd-tendencias.conf "C:\respaldos\httpd-tendencias-$fecha.conf"
   ```

2. **Detener la API y copiar la versión nueva:**

   ```powershell
   Stop-Service TendenciasAPI
   cd C:\inetpub\wwwroot\tendencias
   Remove-Item .\dist -Recurse -Force
   Expand-Archive "$env:USERPROFILE\Desktop\tendencias-AAAA-MM-DD.zip" -DestinationPath . -Force
   ```

3. **Variables nuevas en `.env`** (solo las que falten; ver `.env.example`). Desde esta versión:
   `COOKIE_PATH=/tendencias/` y `APP_URL=http://52.90.70.7/tendencias/`.

4. **Dependencias y base de datos:** `ppnpm install --frozen-lockfile --prod` y `pnpm run db:init` (agrega tablas,
   columnas, índices y permisos que falten; no borra datos).

5. **Arrancar la API:** `Start-Service TendenciasAPI` y `Get-Service TendenciasAPI` → `Running`.

6. **Apache** (si cambió `apache-tendencias.conf`): copiarlo a
   `C:\xampp\apache\conf\extra\httpd-tendencias.conf`, revisar con
   `C:\xampp\apache\bin\httpd.exe -t` → `Syntax OK` y **solo entonces** reiniciar Apache
   (XAMPP Control Panel: Stop y Start). Si no dice `Syntax OK`, no reiniciar: se caería también
   el otro proyecto.

**Regresar a la versión anterior:** `Stop-Service TendenciasAPI`, copiar de vuelta la carpeta del
respaldo (`robocopy "C:\respaldos\tendencias-<fecha>" C:\inetpub\wwwroot\tendencias /E`),
`ppnpm install --frozen-lockfile --prod`, `Start-Service TendenciasAPI`, y la configuración de Apache del respaldo
(revisar con `httpd.exe -t` y reiniciar). Los cambios de `db:init` solo agregan cosas: la versión
anterior funciona con la base ya actualizada, no hace falta restaurarla.

---

## 9. Versión 0.2.0 (12 nov 2026) — alcances completos

Paquete: `tendencias-2026-11-12.zip` (en el escritorio). Se instala con los pasos de la **sección 8**
(respaldo → detener la API → copiar → `ppnpm install --frozen-lockfile --prod` → `pnpm run db:init` → arrancar).

**Qué trae** (detalle en el README):

- Movimiento de tendencias en Pulso (crecimiento, nuevas, pico, estables, en disminución,
  perdiendo relevancia), ciclo de vida en Analizar tema y botón **Descargar** (Excel y PDF) en
  Pulso, Analizar tema, Por estado, Comparar términos y Categorías.
- Pantalla **Categorías**, categoría de cada tema (corregible por admin), hashtags y filtro por
  categoría de Google en Comparar.
- **Por ciudad** en Comparar términos al elegir un estado.
- **Perfil estimado** por edad y sexo (ENDUTIH 2025 de INEGI, marcado «Estimado»).
- Revisión de UX: menos texto, encabezados compactos, arreglos de diseño en celular.

**Lo específico de esta versión:**

| Paso | ¿Hace falta? | Por qué |
| --- | --- | --- |
| `pnpm run db:init` | **Sí** | Crea la tabla `topic_categories` y los permisos `categorias.ver` (se da a admin y analista) y `categorias.administrar` (admin). No borra datos. |
| `ppnpm install --frozen-lockfile --prod` | Sí (rutina) | No hay dependencias nuevas, pero asegura que `node_modules` coincida con el `package-lock.json`. |
| Variables nuevas en `.env` | No | Ninguna nueva. Si el paquete del 29 oct no se aplicó, revisa que existan `COOKIE_PATH=/tendencias/` y `APP_URL=http://52.90.70.7/tendencias/`. |
| Apache | No | `apache-tendencias.conf` no cambió. |

**Verificar después de instalar** (con un usuario admin):

1. `Get-Service TendenciasAPI` → `Running`, y en el servidor `http://localhost:3000/health` → `{"ok":true,…}`.
2. **Pulso**: carga «Las 5 tendencias» y «Cómo se mueven las tendencias» (usa el historial que la API
   guarda cada hora; si el servicio estuvo apagado, avisa «Historial incompleto»).
3. El menú muestra **Categorías** y abre con su ranking y mapa.
4. **Comparar términos** con «Todo México» y luego con un estado (aparece «Por ciudad»; en algunos
   estados Google no da ciudades y la pantalla lo avisa).
5. **Descargar → Excel** baja un `.xlsx` que abre en Excel; **Descargar → PDF** abre el diálogo de impresión.
6. En el celular: la barra de abajo y **Más** abren todas las pantallas.

**Regresar a la versión anterior:** igual que en la sección 8. La tabla y los permisos nuevos no
estorban a la versión anterior.
