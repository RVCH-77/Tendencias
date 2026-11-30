# Radar de tendencias (México)

Demo en React para aprender cómo se mueven las tendencias **en México**: qué se está buscando, leyendo, comentando y escuchando ahora, qué busca la gente sobre un tema y cómo sube y baja el interés. Usa fuentes gratuitas; solo YouTube necesita llave (opcional).

## Cómo correrlo

```bash
npm install
npm run dev      # abre http://localhost:5173
npm test         # pruebas de la lógica (estadística, lectores, coincidencias)
```

> **Probar en el celular o tablet:** corre `npm run dev:movil` (en lugar de `npm run dev`) y abre en
> el dispositivo la dirección "Network" que muestra Vite (tipo `http://192.168.x.x:5173`); ambos en
> la misma red WiFi. Si no carga, permite Node.js en el Firewall de Windows (redes privadas).
> La app funciona en celular, tablet e iPad (Android e iOS): en pantallas táctiles los campos usan
> letra de 16px (sin el zoom de Safari) y los botones crecen para el dedo (`@media (pointer: coarse)`).
>
> Usa siempre `npm run dev` (o `npm run build` + `npm run preview`). Google, Reddit y Apple pasan por un intermediario que vive en el servidor de Vite.
>
> - Si el puerto 5173 está ocupado por otro proyecto, Vite usa el siguiente libre (5174, 5175…): abre la dirección que imprime en la terminal.
> - Si una tarjeta dice **"El servidor no tiene activo el intermediario de datos"**, el servidor que está corriendo es uno viejo o no es el de Vite: detenlo con `Ctrl+C` y vuelve a correr `npm run dev`. Esto también puede pasar si cambias `vite.config.js` o algo en `server/` y el reinicio automático de Vite falla.

## Inicio de sesión (usuarios en base de datos)

La app pide usuario y contraseña. La protección vive en el servidor: sin sesión, todas las
rutas `/api/…` responden **401**, así que los datos no se pueden consultar saltándose la pantalla.

Funciona con **SQL Server** o **MySQL**; se elige con `DB_CLIENT` en `.env` (copia `.env.example`).
Por omisión usa SQL Server LocalDB (`(localdb)\MSSQLLocalDB`), que viene con Visual Studio / SQL Server Express.

```bash
npm run db:init                                         # crea la base, las tablas, permisos y roles (no borra nada)
npm run user -- add admin --role admin --first "Ana" --last "López"   # crea un usuario (pide la contraseña sin mostrarla)
npm run user -- add ana --email ana@empresa.mx          # con correo (opcional)
npm run user -- email <usuario> <correo>                # agrega o cambia el correo (--remove lo quita)
npm run user -- list                                    # usuarios, correo, rol, estado y último acceso
npm run user -- role <usuario> <rol>                    # cambia el rol
npm run user -- passwd <usuario>                        # cambia la contraseña y cierra sus sesiones
npm run user -- disable|enable|unlock <usuario>
npm run user -- list --pending                          # solicitudes de cuenta (pendientes y rechazadas)
npm run user -- approve <usuario> --role analista       # aprueba una solicitud (también en el panel)
npm run user -- reject <usuario>                        # la rechaza (no la borra; purge la borra)
```

Las cuentas creadas desde la terminal quedan aprobadas al instante (y su correo, verificado).

### Registro y recuperación de contraseña

Desde la pantalla de inicio de sesión hay dos enlaces: **"Solicita una"** (registro) y
**"¿Olvidaste tu contraseña?"**.

**Solicitudes de cuenta** (`REGISTRATION_MODE=approval`, el modo por omisión). Sin correo
(`MAIL_TRANSPORT=none`, el modo actual):

```
llena el formulario (nombres, apellidos, usuario, contraseña; correo opcional)
   → "Tu solicitud fue enviada" → queda pendiente
   → Administración → Solicitudes (con el número de pendientes, también junto a "Administración"
     en el menú) → el admin elige rol, vigencia y consultas por día → Aprobar → entra
                                                                     → Rechazar → no entra
```

- Aprobar exige `usuarios.administrar`. El panel propone rol `lector`, 1 año y 100 consultas/día.
- **Rechazar no borra:** la solicitud pasa a *Rechazadas* (con quién y cuándo); al intentar entrar
  ve "Tu solicitud de cuenta no fue aprobada". Desde ahí se puede aprobar después o borrar del
  todo (libera el usuario). Columnas `users.rejected_at` y `users.reviewed_by`.
- Si intenta entrar antes, con su contraseña correcta: "Tu solicitud está en revisión".
- Las solicitudes no aparecen en la pestaña Usuarios. Tope de `MAX_PENDING_REQUESTS` (50)
  pendientes: al llegar, el registro se pausa. Sin correo, un correo repetido se rechaza.
- Terminal: `npm run user -- approve <usuario> [--role analista] [--license 2027-12-31] [--limit 50]`,
  `reject <usuario>`, `purge <usuario>` (borra una rechazada), `list --pending`.

**Con correo** (cualquier `MAIL_TRANSPORT` distinto de `none`; `console` los imprime en la
terminal para probar): el correo se vuelve obligatorio y se confirma con un enlace antes de la
revisión ("sin confirmar correo"), se avisa a los admins de cada solicitud y al usuario cuando se
aprueba o rechaza, y se puede usar `PASSWORD_RECOVERY=email`. Para un proveedor real (SMTP,
Amazon SES…) basta agregar su transporte en `server/services/mailService.js`.

Con `open` entra sin aprobación (rol y licencia por omisión); con `closed` el enlace de registro
desaparece y solo el admin crea cuentas.

**Recuperar contraseña con código** (`PASSWORD_RECOVERY=code`, el modo por omisión; no usa correo):

```
al entrar sin código → la página le muestra uno (K7QM-3XRP-9DWA-T2HF) y no sigue hasta que
   confirma que lo guardó (puede copiarlo o descargarlo en .txt)
olvidó su contraseña → "¿Olvidaste tu contraseña?" → usuario + código + contraseña nueva
   → se cierran sus sesiones y se quita el bloqueo → al volver a entrar recibe un código nuevo
```

- El código sirve **una sola vez** y en la base solo se guarda su SHA-256 (`users.recovery_hash`);
  ni el servidor lo puede volver a mostrar. Son 80 bits aleatorios: no se puede adivinar.
- Mismo mensaje si el usuario no existe o el código no corresponde, y límite de 10 intentos
  por IP cada 15 min. Cada intento queda en `login_log` (`recovery` / `recovery-bad-code`).
- Desde la app, el botón de la llave (junto a "Salir") genera un código nuevo; pide la
  contraseña actual y el anterior deja de servir.
- **Si perdió el código:** `npm run user -- recovery <usuario>` imprime uno nuevo para dárselo
  en persona o por un medio privado. `npm run user -- list` muestra quién ya tiene código.

**Recuperar contraseña por correo** (`PASSWORD_RECOVERY=email`): pide el enlace con su correo →
enlace válido 30 min y de un solo uso → contraseña nueva → se cierran todas sus sesiones, se
quita el bloqueo y se le avisa por correo. Solo funciona con correos **confirmados**.

En cualquier modo, la cuenta del admin siempre se puede recuperar desde la terminal con `passwd`.

**Correos en modo consola** (`MAIL_TRANSPORT=console`): no se envían, se imprimen en la terminal
donde corre `npm run dev` (o `npm run api`), con el enlace listo para copiar al navegador.
Los enlaces se arman con `APP_URL` (nunca con la dirección que manda el navegador). Para enviar
correos de verdad hay que agregar un transporte en `server/services/mailService.js`
(Amazon SES, SMTP…) — el resto del código no cambia.

Protecciones: límite de registros y solicitudes por IP, máximo 3 correos por hora a una misma
cuenta, campo trampa contra bots, tokens guardados como SHA-256, y respuestas idénticas exista
o no un correo (si alguien se registra con un correo ya usado, se le avisa al dueño real).

> **Antes de publicarlo en internet hace falta HTTPS** (y para HTTPS, un dominio): por HTTP, los
> enlaces de los correos y las contraseñas se pueden interceptar en la red.

**Entrar con usuario o correo.** El campo de la pantalla acepta cualquiera de los dos: si lo
escrito tiene `@` se busca por correo y si no, por usuario (los nombres de usuario no pueden
llevar `@`, así que no hay ambigüedad). Ambos se comparan en minúsculas y sin espacios. El correo
es opcional y único; en SQL Server su índice es filtrado (`WHERE email IS NOT NULL`) para que
varios usuarios puedan no tener correo. El bloqueo por intentos fallidos va por cuenta, así que
alternar entre usuario y correo no da intentos extra.

> Por ese índice filtrado, SQL Server exige `QUOTED_IDENTIFIER ON` para modificar `users`. La app
> y SSMS lo traen activado; `sqlcmd` no: úsalo con `-I` (p. ej. `sqlcmd -S "(localdb)\MSSQLLocalDB" -d tendencias -I`)
> o fallará con el error 1934.

### Roles y permisos

Cada usuario tiene **un rol** y cada rol, **una lista de permisos** (tablas `roles`, `permissions`
y `role_permissions`).

**Regla para todas las tablas:** cada registro lleva `id` (GUID: `UNIQUEIDENTIFIER` en SQL Server,
`CHAR(36)` en MySQL; lo genera la app) e `int_id` (entero consecutivo que pone la base: `IDENTITY` /
`AUTO_INCREMENT`). Donde la tabla ya tenía otra llave natural (el token de una sesión, rol + permiso,
estado + hora + tema en el historial), esa sigue siendo la llave y `id` / `int_id` son únicos. Al
borrar registros el `int_id` no se reutiliza (quedan huecos en la numeración, como es normal).

| Rol | Permisos iniciales |
| --- | --- |
| `admin` (sistema: no se borra ni pierde permisos) | todos |
| `analista` | `datos.consultar`, `pulso.ver`, `tema.ver`, `busquedas.ver`, `estados.ver`, `comparar.ver`, `categorias.ver`, `lab.ver`, `consultas.guardar` |
| `lector` (por omisión) | `datos.consultar`, `pulso.ver`, `consultas.guardar` |

- `datos.consultar` lo exige **el servidor** en cada ruta `/api/…` (sin él responde 403).
- `*.ver` deciden qué secciones aparecen en el menú.
- `usuarios.ver`, `usuarios.administrar` y `roles.administrar` abren el **panel de administración** (abajo).

```bash
npm run role -- list                                 # roles con sus permisos y usuarios
npm run role -- permissions                          # catálogo de permisos
npm run role -- add soporte --desc "Mesa de ayuda"   # rol nuevo (sin permisos)
npm run role -- grant soporte datos.consultar pulso.ver
npm run role -- revoke soporte pulso.ver
npm run role -- delete soporte                       # solo si nadie lo tiene
```

Los cambios de rol o de permisos se aplican a las sesiones abiertas en menos de un minuto.
Para agregar un permiso nuevo: se declara en `server/config/permissions.js` y se corre `npm run db:init`.

| Qué | Cómo |
| --- | --- |
| Contraseñas | Hash **scrypt** con sal aleatoria (`server/utils/password.js`); nunca se guardan en texto. Mínimo 8 caracteres (`MIN_LENGTH`), sin el nombre de usuario y con al menos 5 caracteres distintos. |
| Sesión | Token aleatorio en cookie `HttpOnly` + `SameSite=Strict`; en la base solo va su SHA-256. Dura `SESSION_HOURS` (8 h). |
| Fuerza bruta | 5 contraseñas equivocadas → cuenta bloqueada 15 min; máximo 20 intentos por IP cada 15 min. |
| Mensajes de error | Contraseña equivocada o usuario inexistente → siempre "Usuario, correo o contraseña incorrectos" (no revela quién tiene cuenta). Con la contraseña **correcta** se dice el motivo real: deshabilitada, eliminada, en revisión, licencia vencida (`server/services/accountState.js`). Igual en la recuperación con código. |
| Inyección SQL | Todas las consultas usan parámetros (`server/models/`). |
| Bitácora | Tabla `login_log` con cada intento (usuario, IP, resultado: `bad-password`, `locked`, `pending`, `unverified`…). |
| Enlaces por correo | Tabla `auth_tokens`: token aleatorio de un solo uso, guardado como SHA-256, con vencimiento. |

Con HTTPS en el servidor, pon `COOKIE_SECURE=true` en `.env`.

### Panel de administración

Sección **Administración** del menú (aparece con `usuarios.ver` o `roles.administrar`). Hace lo
mismo que `npm run user` y `npm run role`, con las mismas reglas (`userService` / `roleService`).

| Pestaña | Permiso | Qué se puede hacer |
| --- | --- | --- |
| Usuarios | `usuarios.ver` (ver) · `usuarios.administrar` (cambiar) | Filtrar por estado y buscar; crear; editar nombre, correo y rol; habilitar/deshabilitar; cambiar contraseña; desbloquear; generar código de recuperación; aprobar o rechazar registros; eliminar y restaurar |
| Roles y permisos | `roles.administrar` | Crear roles, marcar sus permisos, cambiar la descripción y borrarlos (solo sin usuarios) |

**Nombres:** cada cuenta tiene *Nombres* (obligatorio) y *Apellidos* (ambos en un campo,
opcional); `display_name` ("Nombres Apellidos") lo calcula la app. `normalized_name` guarda
**solo nombres y apellidos** sin acentos y en minúsculas ("María José Núñez" → `maria jose
nunez`); se recalcula cuando cambian los nombres y nadie lo edita. El buscador del panel lo
combina con usuario, correo y rol ("jose" encuentra a "José", "lopez maria" a "María López"). Al crear un usuario, el panel sugiere el usuario a partir del nombre (`maria.lopez`, sin
"de/la/del", ñ → n, con número si ya existe) mientras no se escriba a mano. La lista se ordena por apellido.

Estados de una cuenta (filtros del panel): **activo**, **licencia vencida**,
**bloqueado** (intentos fallidos; se libera solo), **deshabilitado** (no entra hasta habilitarla)
y **eliminado**. Eliminar es lógico (`users.is_deleted` = 1, con la fecha en `deleted_at`; ambos se escriben juntos): no entra, se cierran sus sesiones y sale
de la lista normal, pero conserva su historial, su nombre no se reutiliza y se puede restaurar
(también con `npm run user -- delete|restore <usuario>`).

Protecciones: nadie puede cambiar su propio rol, deshabilitarse ni eliminarse; siempre queda al menos un
administrador activo; el rol `admin` siempre tiene todos los permisos. Rutas en
`server/controllers/adminController.js`; un cambio de permisos de un rol aplica al instante.

### Consultas guardadas ("Mis consultas")

Botón **☆ Guardar** en Analizar tema (tema + periodo), Qué busca la gente (la búsqueda), Por
estado (el estado y con cuál se compara) y Comparar términos (términos, periodo y estado). Propone un nombre ("Bad Bunny · Esta semana") que se
puede cambiar; si ya está guardada se ve **★ Guardada** (al tocarlo, se quita).

- **Mis consultas** (`#/consultas`, en el menú): buscador, filtro por tipo, renombrar y borrar. Al
  tocar una se abre en su pantalla con todo ya elegido y **datos frescos** (se guardan los
  parámetros, no el resultado). Abrir un tema o una búsqueda cuenta para el límite diario como
  cualquier consulta (el mismo tema el mismo día, una vez); guardar no cuenta.
- Son **privadas** (cada quien las suyas) y la misma no se guarda dos veces (el tema se compara
  sin acentos ni mayúsculas). Tope de `MAX_SAVED_QUERIES` (100) por usuario.
- Permiso `consultas.guardar` (admin, analista y lector lo traen). Tabla `saved_queries`; se
  borran con la cuenta. Rutas en `server/controllers/savedQueryController.js`.

### Licencias y límite de consultas

Cada usuario tiene su **licencia** (`users.license_until`: vence al final de ese día, hora del
centro de México, UTC−6) y su **límite de consultas por día** (`users.daily_limit`). Vacío = sin
vencimiento / sin límite. Se editan en el panel o con `npm run user -- license|limit`. El
formulario "Nuevo usuario" propone `DEFAULT_LICENSE_DAYS` (365) y `DEFAULT_DAILY_LIMIT` (100).

- **Licencia vencida:** no puede entrar ("Tu licencia venció el 31 oct…", solo si la contraseña
  es correcta) y su sesión abierta se cierra en la siguiente consulta. En el panel: filtro *Vencidas*.
- **Consulta** = analizar un tema, una búsqueda en "Qué busca la gente" o una comparación de
  términos (esta la registra el servidor, solo si Google respondió; cambiar periodo o estado no
  cuenta otra). Las otras dos las registra la página
  (`POST /api/usage`) antes de pedir los datos; el mismo tema el mismo día cuenta una vez
  (tabla `usage_log`). Pulso y Por estado no cuentan. Al llegar al límite: "Llegaste a tus 100
  consultas de hoy"; se reinicia a medianoche (México). La barra lateral muestra "12 de 100 hoy".
- **Respaldo en el servidor:** las rutas de búsqueda (`/api/suggest`, `/api/gnews/search`,
  búsquedas de Reddit) tienen un tope diario de peticiones por usuario (45 × límite + 500), para
  que llamar a la API directo no dé consultas ilimitadas.
- Los **administradores** (rol de sistema) no tienen vencimiento ni límite.

## Publicarlo en un servidor (IIS + Node)

`dist/` son archivos estáticos: **no incluye las rutas `/api/…`**. La API (inicio de sesión e
intermediario) vive en `server/` y solo existe mientras corre un servidor Node, así que en el servidor hay
que levantarlo aparte con `npm run api` (server/apiServer.js) y compilar con `VITE_API_BASE`
apuntando a él. Si solo copias `dist/` a IIS, todas las tarjetas fallan con **404**.

👉 **Pasos completos, verificación y solución de problemas: [DESPLIEGUE.md](DESPLIEGUE.md).**

## Pantallas

| Pantalla | Qué muestra |
|---|---|
| **Pulso** | Arriba, **"Las 5 tendencias"** del periodo: cada tema con su estado (Subiendo, Nuevo, Pico, Popular, Constante), en cuántas fuentes aparece y el titular que explica qué pasó. Debajo, tres secciones con tarjetas del mismo tamaño: **Lo que se busca** (Google con el "por qué" de cada búsqueda, top 10 de compras general / por tienda, lo más leído en Wikipedia), **Redes sociales y noticias** (lo viral en redes con filtro por red, Reddit, noticias) y **Música, podcasts y video** (Spotify, Apple, YouTube). El botón ◎ o el nombre del tema lo analiza a fondo. |
| **Analizar tema** | Escribe un tema (ej. *GTA 6*) y lo busca en todas las fuentes: si está en tendencia hoy, visitas en Wikipedia con picos, qué busca la gente en Google, cuánto lo cubren los medios mexicanos y en qué comunidades mexicanas de Reddit se habla. |
| **Qué busca la gente** | Análisis completo del autocompletado de Google México: lo más buscado, palabras que acompañan al tema y búsquedas por tipo. |
| **Por estado** | Lo más buscado en cada una de las 32 entidades (Google "Tendencias ahora", últimas horas), de lo general a lo particular: **indicadores clave** (tema #1 del país, temas distintos, temas locales, estado con más temas propios) → **lo que se busca en más estados** junto a un **mapa real de México** que se pinta donde es tendencia el tema elegido (con globo al pasar el mouse y versión en texto) → **explorar un estado** (lo #1 y por qué, temas solo de ese estado, los que comparte con el país, lista completa y comparación con otro estado). Permiso `estados.ver`. |
| **Comparar términos** | De 1 a 5 términos (ej. *Bad Bunny vs Peso Pluma*) con datos de Google Trends: **interés en el tiempo** (0–100; 7 días por hora, 30 y 90 días por día, 12 meses y 5 años por semana), **promedio** de cada uno y, en todo México, **por estado**: con varios términos, cómo se reparten las búsquedas y cuál gana en cada estado (mapa y lista); con uno, dónde se busca más. Tocar un estado muestra su evolución en el tiempo. Descarga CSV y enlace a Google Trends. Permiso `comparar.ver` (admin y analista). |

### Movimiento, ciclo de vida y reportes (Fase 1 de los alcances)

- **Cómo se mueven las tendencias** (Pulso, debajo de "Las 5 tendencias"; alcances 2.5 y 2.8). Con el
  historial por estado (`trend_samples`) compara el periodo elegido con el anterior del mismo largo
  (24 h vs. 24 h, 7 vs. 7 días, 30 vs. 30 días) midiendo **estados-hora** (cuántos estados lo tenían en
  tendencia, sumado hora por hora). Pestañas: **En crecimiento**, **Nuevas**, **En su punto máximo**,
  **Estables**, **En disminución** y **Perdiendo relevancia** (reglas en `src/lib/momentum.js`). Al
  elegir un tema: su evolución (periodo anterior y actual), el mapa de los estados donde fue tendencia
  y la nota que lo explica. `GET /api/history/movers?period=dia|semana|mes` (permiso `pulso.ver`).
  Las ventanas terminan en la última hora guardada; si el periodo anterior tiene menos de la mitad
  de sus horas (servidor apagado), no se marcan "nuevas" ni "en disminución" y la tarjeta lo avisa.
- **Ciclo de vida del interés** (Analizar tema; alcance 2.6), sobre las visitas diarias a Wikipedia
  (90 días): etapa actual, aparición, inicio del crecimiento, velocidad (×N en D días, % por día y
  aviso de **crecimiento acelerado**: ×3 o más en 3 días o menos), punto máximo, tiempo de permanencia,
  periodo de disminución (con vida media) y repuntes. Reglas en `src/lib/lifecycle.js`.
- **Excel y PDF** (alcance 2.9): botones en Pulso, Analizar tema, Por estado y Comparar términos.
  - **Excel:** un .xlsx con una hoja por tabla (resumen, series, listas, por estado). Se arma en
    el navegador con `src/lib/xlsx.js`, sin dependencias (ZIP sin compresión + SpreadsheetML): los
    textos nunca se evalúan como fórmula.
  - **PDF:** imprime la pantalla con un encabezado de reporte (título, filtros, fecha) y sin menú ni
    botones (`@media print` en `styles.css`, siempre en tema claro). En el diálogo se elige
    **"Guardar como PDF"**; gráficas y mapas salen nítidos porque son SVG.

### Categorías y hashtags (Fase 2 de los alcances)

- **Catálogo y reglas** (`src/lib/categories.js`, compartido por la página y el servidor): 16 categorías + "Otros"
  (Deportes, Cine/series/famosos, Música, Política, Economía, Compras, Tecnología, Videojuegos, Salud, Clima y
  desastres, Seguridad, Educación y ciencia, Autos, Viajes, Comida, Sociedad y festividades). Cada una tiene
  palabras clave; gana la que más coincide con el nombre del tema (vale 2) y con la nota que lo explica (vale 1).
  "Equipo - equipo", "X vs Y" o "X contra Y" cuentan como partido (Deportes); "13 de noviembre", como Sociedad.
  Para mejorar la clasificación basta agregar palabras a `KEYWORDS`.
- **Correcciones manuales:** con `categorias.administrar` (admin) la etiqueta de categoría se toca y se elige otra;
  "Automática" vuelve a la regla. Se guardan en la tabla `topic_categories` (`npm run db:init` la crea) y
  aplican a todos: `POST /api/categories/set`, `GET /api/categories/overrides`.
- **Pantalla Categorías** (`categorias.ver`: admin y analista; `GET /api/history/categories?period=`): con el
  historial por estado, la **participación** de cada categoría (su parte de los estados-hora del periodo), su
  cambio contra el periodo anterior, una **gráfica para comparar hasta 5 categorías** en el tiempo (participación
  % o estados-hora), el ranking, y al explorar una: sus temas con su movimiento y un mapa de dónde pesa más que
  el promedio del país. Excel y PDF.
- **En las demás pantallas:** etiqueta de categoría en "Las 5 tendencias", en "Cómo se mueven" (con filtro por
  categoría), en Analizar tema y en Por estado (con filtro en "Lo que se busca en más estados"). Los Excel
  llevan la columna.
- **Comparar términos por categoría:** selector "Categoría" que usa las categorías de Google Trends
  (`cat`; p. ej. "jaguar" en Autos). Se guarda con la consulta y entra en la llave de caché.
- **Hashtags** (`src/lib/hashtags.js`): las redes no publican sus tendencias de forma abierta, así que la
  tarjeta **Hashtags** del Pulso muestra (1) los hashtags que usan las fuentes mexicanas en sus textos (YouTube,
  Reddit, lo viral, noticias) y (2) las tendencias del momento escritas como hashtag (#DiaDeMuertos) con
  enlaces para buscarlas en X, TikTok, Instagram y YouTube. Analizar tema muestra el hashtag del tema con los
  mismos enlaces.

### Por ciudad (Fase 3 de los alcances)

- **Comparar términos → elegir un estado** (en «Dónde» o tocándolo en el mapa): además de la gráfica, aparece
  **Por ciudad**: el mapa se acerca al estado y pinta un punto por ciudad o localidad (tamaño = interés o cuánto
  gana; color = el término que gana), con la lista y una hoja «Por ciudad» en el Excel (con latitud y longitud).
  Desde Analizar tema, **Ver por estado y ciudad** abre la comparación de ese tema.
- **Fuente:** el mapa de Google Trends dentro de un estado ya viene por ciudad (`resolution: CITY`); es una
  llamada más a Google por comparación. En todo México Google solo da estados: **cambiar la resolución con el
  mismo token ya no funciona** (Google responde 429), así que las ciudades se consultan estado por estado.
- **Límites (probados el 12 nov 2026):** Google agrupa por ciudad o localidad (zona urbana), no por municipio
  exacto, y solo incluye lugares con búsquedas suficientes (en Jalisco, 12 de 200 con «tacos vs pizza» en 90 días).
  En algunos estados **no entrega** el mapa por ciudad (Nuevo León respondió siempre 429); entonces la
  comparación sale igual y la pantalla lo avisa. Esa llamada es «suave»: su 429 no activa la pausa general de 10
  minutos ni frena las demás comparaciones (el captcha sí).
- **Colonias:** ninguna fuente gratuita las da; quedan fuera.
- Las ciudades se ubican con `src/lib/mexicoGeo.js` (la misma proyección del mapa; probada con 18 ciudades).

### Perfil demográfico estimado (Fase 4 de los alcances)

Ninguna fuente dice la edad o el sexo de quien busca. La app lo **estima** con la **ENDUTIH 2025 de INEGI** y
siempre lo marca como **"Estimado"**, explicando cómo se calculó (alcance 4: "identificarse claramente como estimaciones").

- **Datos:** `src/lib/demographicsData.js`, generado de los microdatos oficiales con
  `node scripts/build-endutih.mjs <tr_endutih_usuarios_anual_2025.csv> 2025` (datos abiertos de
  https://www.inegi.org.mx/programas/endutih/2025/). Trae, para personas de 12+ y con el factor de expansión:
  usuarios de internet por estado × 7 grupos de edad × sexo, y qué proporción de cada grupo hizo 14 actividades en
  internet (buscar salud, viajes, clima o tareas; comprar; banca en línea; leer noticias; ver series; escuchar
  música; jugar en línea; descargar apps; comprar comida o refacciones; redes sociales).
  **Validado contra lo publicado por INEGI:** 86.1 % de la población de 6+ usa internet (hombres 86.6 %, mujeres
  85.6 %) y 104.8 millones de usuarios (INEGI: 104.9 por redondeo).
- **Cálculo** (`src/lib/demographics.js`): perfil(edad, sexo) ∝ Σ estados peso × usuarios de internet del
  estado × proporción del grupo que hace la actividad ligada a la categoría del tema (Videojuegos → "jugó en
  línea", Salud → "buscó información de salud", Política/Seguridad/Sociedad → "leyó periódicos"…). El peso es el
  interés de Google Trends por estado (Comparar), los estados-hora en que fue tendencia (Categorías, Pulso) o
  todo el país (Analizar tema). Deportes y Otros no tienen actividad parecida en la ENDUTIH: se usa el perfil de
  los usuarios de internet de esos estados.
- **Afinidad:** índice 100 = igual que el promedio de los usuarios de internet del país; se muestran los grupos
  con más afinidad (mínimo 3 % del perfil e índice 105).
- **Dónde se ve:** Comparar (por término), Categorías (la categoría explorada; Excel con el perfil de todas),
  Analizar tema y, en corto, en "Cómo se mueven" del Pulso. Todos los Excel llevan la hoja del perfil.
- **Límite:** supone que, dentro de un estado, busca el tema gente con el perfil de quienes hacen esa
  actividad en internet. Sirve para orientar, no es una medición. Para actualizarlo cuando salga una ENDUTIH
  nueva, basta volver a correr el script.

### Tendencias por estado

- **Fuente:** el RSS de "Tendencias ahora" de Google con `geo=MX-XXX` (código ISO de cada estado,
  en `src/lib/states.js`). La **Ciudad de México usa `MX-DIF`**: Google responde 400 a `MX-CMX`.
- Google publica hasta 10 temas por estado; en los de menos búsquedas, menos (Tlaxcala o Campeche, 4–6).
- Se piden los 32 estados de 4 en 4 a través del intermediario (caché de 10 min); si uno falla,
  los demás se muestran igual y se avisa cuál no respondió.
- El mismo tema escrito distinto ("monterrey - pachuca", "Pachuca vs. Monterrey") cuenta como uno
  (`topicKey` en `src/lib/trendKeys.js`, que comparten la página y el servidor).
- **Mapa:** contornos de Natural Earth (dominio público) en `src/lib/mexicoMap.js`, generado con
  `node scripts/build-mexico-map.mjs <ne_10m_admin_1_states_provinces.geojson>`. Un solo color con dos
  intensidades (top 3 / top 10) y gris; la escala está validada para daltonismo y contraste en claro y oscuro.
- **Periodo: Ahora · Hoy · Semana · Mes.** "Ahora" es la consulta en vivo. Los demás usan el
  **historial** que el servidor guarda solo: cada hora (revisa cada 10 min si a la hora le falta
  algún estado) consulta los 32 estados y el país y guarda qué temas eran tendencia, en qué lugar
  y con cuánto tráfico (tabla `trend_samples`; nombre y última nota de cada tema en `trend_topics`).
  Con un periodo, toda la pantalla funciona igual (indicadores, mapa, estado, comparación) con
  lo acumulado, ordenado por **horas en tendencia**; al elegir un tema aparece su **evolución**
  (en cuántos estados fue tendencia cada hora o cada día). Los días cortan a medianoche de México.
- **La historia existe desde que se empezó a guardar**: Google no da días pasados. La pantalla
  avisa desde cuándo hay datos. `TRENDS_HISTORY=off` apaga la recolección y `TRENDS_RETENTION_DAYS`
  (365) decide cuánto se conserva (~15 000 filas al día). Lo hace el servidor de la API (y `npm run dev`);
  la recolección no cuenta para el límite de consultas de nadie.

### Filtro de tiempo: Hoy · Esta semana · Último mes

"Pulso" y "Analizar tema" comparten un filtro de periodo. Cada fuente lo aplica como puede:

| Fuente | Hoy | Esta semana | Último mes |
|---|---|---|---|
| Google Noticias | Portada del día | Notas más relevantes de 7 días | Notas más relevantes de 30 días |
| Reddit | Lo más votado del día | … de la semana | … del mes |
| Wikipedia (lo más leído) | Ayer, con cambio vs. el día anterior | Suma de los últimos 7 días (y cuántos días estuvo en el top) | Suma de los últimos 30 días |
| Lo viral en TikTok, Instagram, X y Facebook | Notas de hoy | … de 7 días | … de 30 días |
| Spotify (canciones) | Top 50 (diario) | Top Songs (semanal) | Top Songs (semanal, la más reciente) |
| Google Tendencias, compras, podcasts de Spotify, Apple, YouTube | Lo actual | Etiqueta **"Solo actual"** | Etiqueta **"Solo actual"** |

En "Analizar tema", las cifras comparan el periodo con el anterior (por ejemplo, este mes vs. el mes pasado) y la gráfica de Wikipedia sombrea el periodo elegido.

### Cómo se eligen "Las 5 tendencias"

Sin historial propio, el estado de cada tema sale de lo que las fuentes sí dicen:

| Estado | Cuándo |
|---|---|
| **Subiendo** | Está en Google Tendencias (búsquedas que se dispararon) o su artículo de Wikipedia creció ≥ 50 % contra el día anterior |
| **Nuevo** | Su artículo de Wikipedia entró hoy al top (no estaba ayer) |
| **Pico** | En semana/mes: estuvo pocos días en el top de Wikipedia (subió de golpe) |
| **Constante** | En semana/mes: estuvo todos los días en el top (es popular, no tendencia) |
| **Popular** | Aparece en varias fuentes, pero sin señal de crecimiento |

Se ordenan por número de fuentes + estado + tráfico de Google, y se fusionan los repetidos ("Sheinbaum" y "Claudia Sheinbaum" son un solo tema). El titular es la nota más relevante de Google Noticias sobre el tema en el periodo. Las palabras sueltas que solo coinciden en 2 fuentes no cuentan (suelen ser ruido como "casa" o "mensaje").

**Laboratorio (oculto por ahora).** Hay una cuarta pantalla con estadística a fondo (comparar temas en Wikipedia, top en México, CSV de Google Trends). Para mostrarla, cambia `SHOW_LAB` a `true` en `src/App.jsx`.

## Fuentes (todas filtradas a México)

| Fuente | Qué aporta | Acceso |
|---|---|---|
| **Google Tendencias** | Búsquedas que se dispararon en las últimas horas en México, con tráfico aproximado | RSS público, vía intermediario |
| **Google Noticias** | Portada de noticias de México y notas de medios mexicanos sobre un tema (7 días) | RSS público, vía intermediario |
| **Autocompletado de Google** | Qué escribe la gente en México sobre un tema, y el **top de compras**: **General** ("cuánto cuesta el…", "dónde comprar…"), **Tiendas** (las más buscadas para comprar en línea) y una pestaña por **Mercado Libre, Amazon, Shein, Temu y TikTok Shop** con sus categorías más buscadas ("shein v…" → vestidos) y lo que la gente pregunta ("¿es seguro?", "sin impuestos") | No oficial, vía intermediario |
| **Spotify** | Canciones: Top 50 México (diario) y Top Songs México (semanal). Podcasts: Top y En tendencia de México | Reproductor y sitio oficial de listas de podcasts, insertados (sin cuenta) |
| **TikTok, Instagram, X, Facebook** | Una sola tarjeta, "Lo viral en redes", con filtro por red: lo que los medios mexicanos reportan como viral o tendencia en cada una | Vía Google Noticias México (señal indirecta, ver abajo) |
| **Reddit** | Popular en México (hoy) o lo más votado de comunidades mexicanas (semana/mes), comunidades como r/mexico o r/LigaMX, y búsqueda dentro de comunidades mexicanas | RSS público; **1 consulta por minuto** sin cuenta, con caché de 10 min |
| **Wikipedia** | Lo más leído **desde México** (en español e inglés) y visitas diarias de un artículo desde 2015 | API de Wikimedia |
| **Apple Music y Podcasts** | Canciones y podcasts más populares en México (comparten color e ícono) | Listas públicas, vía intermediario |
| **YouTube** *(opcional)* | Videos más populares en México | Requiere llave gratuita: copia `.env.example` a `.env` |

**Desactivadas por ser globales:** Bluesky, Mastodon y Hacker News funcionan, pero sus tendencias no se pueden filtrar por México. Su código quedó en `src/lib/sources/global/` para reactivarlas si algún día interesa.

**¿Por qué TikTok, Instagram, X y Facebook van "vía medios"?** Ninguna publica sus tendencias de forma abierta: sus APIs son de pago, solo para académicos o no existen, y extraer datos de sus sitios viola sus términos. Por eso sus tarjetas muestran lo que los medios mexicanos reportan como viral en cada red (Google Noticias), con la etiqueta **"Vía medios"**. Es una señal indirecta: refleja lo que se volvió noticia, no todo lo que es tendencia dentro de la red. Estas notas tampoco cuentan en "Se repite en varias fuentes", porque duplicarían a Noticias.

## Estructura del código

El servidor sigue el patrón **MVC con capa de servicios**. Cada capa solo habla con la de abajo:

```
petición → routes/ → middlewares/ → controllers/ → services/ → models/ → db/ → base de datos
                                                     ▲
                                        cli/ (terminal) usa los mismos servicios
```

```
server/
  apiServer.js          ← entrada de producción (CORS, /health) → app.js
  vitePlugin.js         ← monta app.js dentro de Vite en desarrollo
  app.js                ← rutas + manejo de errores, igual en desarrollo y producción
  config/               ← configuración: env.js (.env), index.js (constantes), permissions.js (catálogo)
  routes/index.js       ← tabla de rutas: método + URL → middlewares → controlador
  middlewares/          ← session.js: carga la sesión y exige permisos (401/403)
  controllers/          ← HTTP ↔ servicio: leen la petición y responden (auth, account, feeds)
  services/             ← lógica de negocio, sin HTTP: authService (login, sesiones), accountService
                          (registro, aprobación, recuperación), userService, roleService, mailService,
                          sessionCache, feedsService
  models/               ← una por tabla, SOLO SQL: userModel, roleModel, permissionModel, sessionModel, loginLogModel
  db/                   ← connection.js, schema.mssql.sql / schema.mysql.sql, migrate.js (npm run db:init)
  utils/                ← utilidades puras: http, errors (AppError), password, identity
  cli/                  ← npm run user / npm run role (usan services/)
  tests/                ← pruebas del servidor (npm test)
src/                    ← VISTAS (React)
  lib/                  ← lógica pura, sin React
    sources/            ← un archivo por fuente (googleTrends, googleNews, socialNews, reddit, apple, youtube)
      global/           ← fuentes globales desactivadas
    shopping.js         ← top de compras a partir del autocompletado
    summary.js          ← "Las 5 tendencias": junta las fuentes, asigna estado y fusiona repetidos
    regions.js          ← la configuración de México (país, idioma, Wikipedia)
    crossref.js         ← coincidencias entre fuentes y "¿este título menciona el tema?"
    stats.js            ← media, mediana, desviación, MAD, z-score, picos, vida media, correlación
    lifecycle.js        ← ciclo de vida de un tema (aparición, crecimiento, pico, permanencia, repuntes)
    momentum.js         ← clasifica temas: crecimiento, nuevos, pico, estables, disminución, perdiendo relevancia
    xlsx.js             ← archivos de Excel sin dependencias (exportar)
    categories.js       ← catálogo de categorías y clasificador por palabras clave
    hashtags.js         ← hashtags: extraerlos de textos y escribir un tema como hashtag
    mexicoGeo.js        ← latitud/longitud → mapa, estado de un punto y recuadro para acercar un estado
    demographics.js     ← perfil estimado por edad y sexo (ENDUTIH de INEGI); demographicsData.js lo genera scripts/build-endutih.mjs
    analysis.js, dates.js, wikipedia.js, suggest.js, csv.js
    lib.test.js         ← pruebas (npm test)
    auth.js             ← llamadas a /api/auth/* (login, logout, sesión actual)
  Root.jsx              ← decide entre la pantalla de inicio de sesión y la app
  App.jsx               ← menú y pantallas, filtrados por los permisos del usuario
  components/           ← tarjeta de fuente, lista con barras, gráficas, íconos, fondo de partículas
  hooks/useHashRoute.js ← rutas de las pantallas de cuenta (#/registro, #/recuperar, #/restablecer, #/confirmar)
  views/                ← las pantallas: Login, Register, Recover, RecoveryCode, Admin (Users, Roles), ForgotPassword, ResetPassword, VerifyEmail
                          y las de análisis (LabView está oculta por ahora)
```

### Cómo agregar algo nuevo (ejemplo: un endpoint)

1. **Tabla nueva:** en `db/schema.*.sql` (y la migración en `db/migrate.js` si la base ya existe).
2. **Modelo:** `models/xModel.js` con las consultas SQL de esa tabla, y nada más.
3. **Servicio:** `services/xService.js` con las reglas (validar, permisos de negocio); lanza `AppError`.
4. **Controlador:** `controllers/xController.js` lee la petición, llama al servicio y responde.
5. **Ruta:** una línea en `routes/index.js`, con `requirePermission('x.ver')` si hace falta.
6. **Permiso:** si es nuevo, agrégalo en `config/permissions.js` y corre `npm run db:init`.
7. **Prueba:** en `server/tests/`.

## Diseño

- **Tarjetas del mismo tamaño**: todas miden lo mismo y muestran un top 10; si el contenido no cabe, se desplaza dentro de la tarjeta. La altura se cambia con `--card-h` en `src/styles.css`.
- Cada fuente tiene **un color y un ícono fijos** en toda la app. La paleta está validada para daltonismo y siempre va acompañada del nombre o ícono.
- La interfaz es neutra (grises); el color se reserva para los datos.
- Modo oscuro automático según el sistema, y diseño adaptable a celular.

## La estadística detrás

**Popular ≠ tendencia.** Algo popular siempre tiene mucho volumen. Algo en tendencia se sale de **su propia normalidad**. Por eso casi todo se mide contra una *línea base*.

- **Línea base:** el nivel normal de una serie, que es la mediana de los 28 días anteriores.
- **z-score:** cuánto se alejó un punto de su línea base. Hay dos versiones: la clásica (media y desviación estándar) y la robusta (mediana y MAD).
- **Pico:** z ≥ 3 **y** al menos ×1.5 la línea base. El primer criterio es significancia estadística y el segundo, práctica.
- **Vida media:** cuánto tarda el interés en bajar a la mitad después de un pico.
- **Coincidencia entre fuentes:** un tema que aparece en varias fuentes al mismo tiempo es una señal más confiable que uno que solo aparece en una.
- **Correlación y desfase:** si dos series se mueven juntas y cuál va primero.

### Ejercicios sugeridos

1. En **Pulso de hoy**, compara lo que se busca en Google con lo que publican los medios. ¿Qué temas aparecen primero en uno y luego en el otro?
2. Analiza **GTA 6**: ¿qué días fueron los picos en Wikipedia? ¿En cuánto tiempo se "enfrió" el interés? ¿Qué medios lo cubren más?
3. Analiza un tema de Google Tendencias recién salido y vuelve al día siguiente: ¿siguió subiendo o se apagó?
4. Compara el Top 50 de **Spotify** con las canciones de **Apple Music**: ¿qué artistas están en ambas? ¿Cuáles solo en una?
5. Revisa el **top de compras** varios días seguidos (por ejemplo, antes y durante una quincena o el Buen Fin): ¿qué productos entran y salen?

## Límites

- Wikipedia publica los datos con ~1 día de retraso. La historia diaria de un artículo es mundial, no solo de México (solo "lo más leído del día" se puede filtrar por país).
- Google Noticias devuelve como máximo 100 notas por búsqueda; si ves "100+", hay más.
- Reddit sin cuenta es lento (1 consulta/min). Si ves "Reintento en X s", solo espera.
- Apple Music y Podcasts dan el orden del ranking, no las reproducciones.
- **Spotify** (canciones y podcasts) se muestra insertado: su API ya no da acceso a sus listas oficiales para apps nuevas, así que no entra en "Se repite en varias fuentes". La página de podcasts está en inglés.
- El **top de compras** viene del autocompletado: la barra indica qué tan arriba y qué tan seguido aparece cada producto en las sugerencias, no cuántas ventas o búsquedas tiene. Google también ajusta las sugerencias según la ciudad desde la que consultas. En las pestañas por tienda se filtran servicios, eventos y lugares, pero puede colarse algo que no es producto. La primera vez que abres una tienda tarda unos segundos (27 consultas); después queda guardada 1 hora. Para datos reales de compras, la opción sería la API de tendencias de **Mercado Libre**, que pide una cuenta de desarrollador (gratuita).
- El autocompletado de Google no da volúmenes y es un servicio no oficial.
- **Correlación no implica causa.**

### Comparar términos

- **Fuente:** las mismas consultas que usa la página trends.google.com/trends/explore (`explore`
  → `widgetdata/multiline` y `widgetdata/comparedgeo`). **No es una API oficial:** Google puede
  cambiarla o limitarla sin aviso. Lo hace `server/services/compareService.js`, en el servidor
  (`GET /api/compare?t=…&t=…&period=90d&geo=MX`), con la cookie de la página principal de Google.
- **Para no gastar el cupo de Google:** cada resultado se usa **6 horas** y las llamadas van de una
  en una con 1 s de pausa. Si Google responde 429 se renueva la cookie y se reintenta una vez; si
  sigue, se deja de preguntar **10 minutos**.
- **Bloqueos:** con muchas consultas Google bloquea la dirección del servidor por horas (redirige a
  su captcha, `google.com/sorry`; en servidores de AWS es más probable). Entonces se deja de
  preguntar **1 hora** (insistir alarga el bloqueo) y: si esa comparación se consultó en los últimos
  **7 días**, se muestra lo guardado con el aviso "Google Trends no respondió…"; si no, la pantalla
  dice que Google bloqueó las consultas y ofrece verlo directo en Google Trends. No cuenta para el
  límite diario. Se decidió seguir así (gratis); si se vuelve un problema, la alternativa es un
  proveedor de pago (DataForSEO o SerpApi) cambiando solo la parte que consulta a Google.
- **Dentro de un estado** Google da pocos datos (muchos días en 0); la pantalla lo avisa y sugiere
  12 meses o 5 años (datos por semana). El mapa por estado solo existe para todo México.
- Periodos y límites (5 términos, 60 letras) en `src/lib/comparePeriods.js`, compartido con el servidor.

### Tema y uso en celular o tablet

- **Tema claro, oscuro o del sistema:** el selector está en la tarjeta de cuenta al pie del menú lateral, en "Más" en el
  celular y arriba a la derecha en las pantallas de cuenta. Se guarda en ese navegador
  (`localStorage`, `radar:tema`); `index.html` lo aplica antes de pintar para que no parpadee
  (`src/lib/theme.js`, `:root[data-theme]` en `styles.css`).
- **Celular y tablet vertical (≤ 860 px):** las secciones van en una barra fija abajo (las 4
  primeras que permita el rol) y **Más** abre el resto, el tema, las fuentes y la cuenta. Se
  respetan las zonas seguras del iPhone (muesca y barra de inicio, `viewport-fit=cover`). Tablet
  horizontal y computadora usan el menú lateral.
- **YouTube:** sin `VITE_YOUTUBE_API_KEY` la tarjeta "Videos populares" no se muestra.

### Seguridad (revisión del 28 oct 2026)

- **Inicio de sesión:** la IP real es el **último** valor de `X-Forwarded-For` (el que agrega el
  proxy; los primeros los puede inventar el cliente). El contador de intentos fallidos se suma en
  la base (los intentos simultáneos cuentan todos) y además se cuentan los fallos por lo escrito,
  exista o no la cuenta: al llegar al tope el aviso es el mismo para todos ("Demasiados intentos
  fallidos…", 429), así un bloqueo no revela qué cuentas existen. scrypt: máximo 2 a la vez.
- **Código de recuperación:** el primero llega en la respuesta del inicio de sesión (la contraseña
  se acaba de comprobar); pedir otro desde la app **siempre** pide la contraseña actual.
- **Permisos:** quien no tiene el rol de sistema (admin) no puede dar ese rol, ni tocar cuentas de
  administradores, ni editar su propio rol, ni dar permisos que no tiene.
- **Intermediario de fuentes:** caché con tope (1500 respuestas / 80 MB) y barrido; peticiones
  iguales simultáneas = una consulta; 15 s y 3 MB máximo por consulta; solo tipos XML/JSON/texto
  (nunca HTML) con `Content-Security-Policy: sandbox`.
- **Comparar:** una comparación a la vez por usuario y máximo 20 esperando a Google.
- **API:** `nosniff`, `X-Frame-Options: DENY` y `Referrer-Policy` en todas las respuestas; sin
  CORS por omisión; escucha en `127.0.0.1`; cuerpos JSON que no son objeto → 400.
- **Limpieza diaria** (`maintenanceService.js`): sesiones y enlaces vencidos, `login_log` (180
  días) y `usage_log` (90 días). Índices: `usage_log(day, user_id)`, `trend_topics(last_seen)` y
  `trend_samples(sampled_at, position, traffic)`.
- **Dependencias:** `overrides` en `package.json` fuerza `@azure/msal-node` 7 (la 6 que trae
  `mssql` tiene una alerta alta; solo se usa con SQL Server en Azure). `npm audit` en 0.

### Rendimiento (revisión del 28 oct 2026)

- **Carga por pantalla:** la app se descarga solo con sesión y cada pantalla al abrirla
  (`lazy` en `Root.jsx` y `App.jsx`); luego las demás del rol se bajan en segundo plano. La
  pantalla de inicio de sesión baja ~260 KB en lugar de ~820 KB; la librería de gráficas (~340 KB)
  solo la bajan las pantallas que tienen gráficas.
- **Pulso:** los titulares del resumen se piden cuando el resumen deja de cambiar
  (`hooks/useSettled.js`), no cada vez que llega una fuente; las sondas de compras van de 3 en 3.
- **Por estado (Ahora):** una sola petición, `GET /api/gtrends/all`, en lugar de 32: el servidor
  junta los 32 RSS desde su caché.
- **Fondo de partículas:** ~30 cuadros por segundo, líneas agrupadas por color (una docena de
  trazos por cuadro) y menos partículas y resolución en pantallas táctiles.
#   T e n d e n c i a s  
 