-- Tablas del inicio de sesión para SQL Server. Se puede correr varias veces sin borrar nada
-- (npm run db:init). Cada lote termina en GO.
--
-- Regla para todas las tablas: cada registro lleva `id` (GUID, UNIQUEIDENTIFIER) e `int_id`
-- (entero consecutivo que pone la base, IDENTITY). El GUID lo genera la app (crypto.randomUUID)
-- para que SQL Server y MySQL se comporten igual; NEWID() queda como respaldo si se inserta a
-- mano. Donde la tabla ya tenía otra llave natural (el token de una sesión, rol + permiso…), esa
-- sigue siendo la llave y id / int_id son únicos.
--
-- Fechas que usa la lógica (bloqueo, caducidad): BIGINT con milisegundos UTC, para que se
-- comporten igual en SQL Server y en MySQL. created_at es solo informativa.
--
-- Roles y permisos (RBAC): cada usuario tiene un rol; cada rol, una lista de permisos.
--   users ──role_id──▶ roles ◀──role_id── role_permissions ──permission_id──▶ permissions

-- Roles. is_system marca los que no se pueden borrar (admin).
IF OBJECT_ID(N'dbo.roles', N'U') IS NULL
CREATE TABLE dbo.roles (
  id           UNIQUEIDENTIFIER NOT NULL CONSTRAINT pk_roles PRIMARY KEY CONSTRAINT df_roles_id DEFAULT NEWID(),
  int_id      INT IDENTITY(1,1) NOT NULL CONSTRAINT uq_roles_int_id UNIQUE, -- id entero (consecutivo)
  name         VARCHAR(30)      NOT NULL CONSTRAINT uq_roles_name UNIQUE,
  description  NVARCHAR(200)    NULL,
  is_system    BIT              NOT NULL CONSTRAINT df_roles_system DEFAULT 0,
  created_at   DATETIME2(0)     NOT NULL CONSTRAINT df_roles_created DEFAULT SYSUTCDATETIME()
);
GO

-- Catálogo de permisos ("área.acción"). Lo llena npm run db:init desde server/config/permissions.js.
IF OBJECT_ID(N'dbo.permissions', N'U') IS NULL
CREATE TABLE dbo.permissions (
  id           UNIQUEIDENTIFIER NOT NULL CONSTRAINT pk_permissions PRIMARY KEY CONSTRAINT df_permissions_id DEFAULT NEWID(),
  int_id      INT IDENTITY(1,1) NOT NULL CONSTRAINT uq_permissions_int_id UNIQUE, -- id entero (consecutivo)
  code         VARCHAR(50)      NOT NULL CONSTRAINT uq_permissions_code UNIQUE,
  description  NVARCHAR(200)    NULL
);
GO

-- Qué permisos tiene cada rol. Al borrar un rol o un permiso se borran sus asignaciones.
IF OBJECT_ID(N'dbo.role_permissions', N'U') IS NULL
CREATE TABLE dbo.role_permissions (
  id          UNIQUEIDENTIFIER NOT NULL CONSTRAINT uq_role_permissions_id UNIQUE CONSTRAINT df_role_permissions_id DEFAULT NEWID(),
  int_id      INT IDENTITY(1,1) NOT NULL CONSTRAINT uq_role_permissions_int_id UNIQUE, -- id entero (consecutivo)
  role_id        UNIQUEIDENTIFIER NOT NULL CONSTRAINT fk_rp_role REFERENCES dbo.roles(id) ON DELETE CASCADE,
  permission_id  UNIQUEIDENTIFIER NOT NULL CONSTRAINT fk_rp_permission REFERENCES dbo.permissions(id) ON DELETE CASCADE,
  CONSTRAINT pk_role_permissions PRIMARY KEY (role_id, permission_id)
);
GO

-- Un rol con usuarios asignados no se puede borrar (la llave foránea lo impide).
IF OBJECT_ID(N'dbo.users', N'U') IS NULL
CREATE TABLE dbo.users (
  id              UNIQUEIDENTIFIER NOT NULL CONSTRAINT pk_users PRIMARY KEY CONSTRAINT df_users_id DEFAULT NEWID(),
  int_id      INT IDENTITY(1,1) NOT NULL CONSTRAINT uq_users_int_id UNIQUE, -- id entero (consecutivo)
  username        NVARCHAR(50)     NOT NULL CONSTRAINT uq_users_username UNIQUE,
  -- Opcional; se puede iniciar sesión con él. Único entre los que lo tienen: el índice
  -- uq_users_email (filtrado, WHERE email IS NOT NULL) lo crea npm run db:init, porque un
  -- UNIQUE normal en SQL Server solo admitiría un usuario sin correo.
  email           NVARCHAR(254)    NULL,
  display_name    NVARCHAR(100)    NULL, -- "Nombres Apellidos": lo calcula la app a partir de los dos de abajo
  first_name      NVARCHAR(100)    NULL, -- nombres
  last_name       NVARCHAR(100)    NULL, -- apellidos (ambos, en un solo campo)
  normalized_name NVARCHAR(600)    NULL, -- solo nombres y apellidos, sin acentos y en minúsculas (para buscar)
  password_hash   VARCHAR(255)     NOT NULL,
  role_id         UNIQUEIDENTIFIER NOT NULL CONSTRAINT fk_users_role REFERENCES dbo.roles(id),
  is_active       BIT              NOT NULL CONSTRAINT df_users_active DEFAULT 1,
  failed_attempts INT              NOT NULL CONSTRAINT df_users_failed DEFAULT 0,
  locked_until    BIGINT           NULL,
  last_login_at   BIGINT           NULL,
  email_verified_at BIGINT         NULL, -- cuándo confirmó su correo (o el admin lo dio por bueno)
  approved_at     BIGINT           NULL, -- NULL = solicitud pendiente (o rechazada); no puede entrar
  rejected_at     BIGINT           NULL, -- solicitud rechazada: cuándo (no entra; se puede aprobar después)
  reviewed_by     UNIQUEIDENTIFIER NULL, -- quién aprobó o rechazó la solicitud (id del administrador)
  recovery_hash   CHAR(64)         NULL, -- SHA-256 del código de recuperación; NULL = aún no tiene
  is_deleted      BIT              NOT NULL CONSTRAINT df_users_is_deleted DEFAULT 0, -- eliminación lógica: 1 = no entra y no aparece en las listas (se puede restaurar)
  deleted_at      BIGINT           NULL, -- cuándo se eliminó (NULL si is_deleted = 0)
  license_until   BIGINT           NULL, -- vence la licencia (fin del día, hora de México); NULL = sin vencimiento
  daily_limit     INT              NULL, -- consultas por día; NULL = sin límite
  created_at      DATETIME2(0)     NOT NULL CONSTRAINT df_users_created DEFAULT SYSUTCDATETIME()
);
GO

IF NOT EXISTS (SELECT 1 FROM sys.indexes WHERE name = N'ix_users_role')
CREATE INDEX ix_users_role ON dbo.users(role_id);
GO

IF NOT EXISTS (SELECT 1 FROM sys.indexes WHERE name = N'ix_users_normalized')
CREATE INDEX ix_users_normalized ON dbo.users(normalized_name);
GO

-- Sesiones abiertas. Se guarda el SHA-256 del token, no el token: quien lea la tabla no
-- puede usarla para hacerse pasar por nadie.
IF OBJECT_ID(N'dbo.sessions', N'U') IS NULL
CREATE TABLE dbo.sessions (
  id          UNIQUEIDENTIFIER NOT NULL CONSTRAINT uq_sessions_id UNIQUE CONSTRAINT df_sessions_id DEFAULT NEWID(),
  int_id      INT IDENTITY(1,1) NOT NULL CONSTRAINT uq_sessions_int_id UNIQUE, -- id entero (consecutivo)
  token_hash  CHAR(64)         NOT NULL CONSTRAINT pk_sessions PRIMARY KEY,
  user_id     UNIQUEIDENTIFIER NOT NULL CONSTRAINT fk_sessions_user REFERENCES dbo.users(id) ON DELETE CASCADE,
  created_at  BIGINT           NOT NULL,
  expires_at  BIGINT           NOT NULL,
  ip          VARCHAR(45)      NULL,
  user_agent  NVARCHAR(255)    NULL
);
GO

IF NOT EXISTS (SELECT 1 FROM sys.indexes WHERE name = N'ix_sessions_user')
CREATE INDEX ix_sessions_user ON dbo.sessions(user_id);
GO

IF NOT EXISTS (SELECT 1 FROM sys.indexes WHERE name = N'ix_sessions_expires')
CREATE INDEX ix_sessions_expires ON dbo.sessions(expires_at);
GO

-- Tokens de un solo uso que viajan por correo: confirmar el correo ('verify') y restablecer
-- la contraseña ('reset'). Como en sessions, se guarda el SHA-256, no el token.
IF OBJECT_ID(N'dbo.auth_tokens', N'U') IS NULL
CREATE TABLE dbo.auth_tokens (
  id          UNIQUEIDENTIFIER NOT NULL CONSTRAINT pk_auth_tokens PRIMARY KEY CONSTRAINT df_auth_tokens_id DEFAULT NEWID(),
  int_id      INT IDENTITY(1,1) NOT NULL CONSTRAINT uq_auth_tokens_int_id UNIQUE, -- id entero (consecutivo)
  user_id     UNIQUEIDENTIFIER NOT NULL CONSTRAINT fk_auth_tokens_user REFERENCES dbo.users(id) ON DELETE CASCADE,
  purpose     VARCHAR(20)      NOT NULL,
  token_hash  CHAR(64)         NOT NULL CONSTRAINT uq_auth_tokens_hash UNIQUE,
  created_at  BIGINT           NOT NULL,
  expires_at  BIGINT           NOT NULL,
  used_at     BIGINT           NULL,
  ip          VARCHAR(45)      NULL
);
GO

IF NOT EXISTS (SELECT 1 FROM sys.indexes WHERE name = N'ix_auth_tokens_user')
CREATE INDEX ix_auth_tokens_user ON dbo.auth_tokens(user_id, purpose, created_at);
GO

-- Bitácora de intentos de inicio de sesión (exitosos y fallidos).
IF OBJECT_ID(N'dbo.login_log', N'U') IS NULL
CREATE TABLE dbo.login_log (
  id        UNIQUEIDENTIFIER NOT NULL CONSTRAINT pk_login_log PRIMARY KEY CONSTRAINT df_login_log_id DEFAULT NEWID(),
  int_id      INT IDENTITY(1,1) NOT NULL CONSTRAINT uq_login_log_int_id UNIQUE, -- id entero (consecutivo)
  username  NVARCHAR(50)     NOT NULL,
  ip        VARCHAR(45)      NULL,
  success   BIT              NOT NULL,
  reason    VARCHAR(30)      NULL,
  at        BIGINT           NOT NULL
);
GO

IF NOT EXISTS (SELECT 1 FROM sys.indexes WHERE name = N'ix_login_log_at')
CREATE INDEX ix_login_log_at ON dbo.login_log(at);
GO

-- Consultas de cada usuario (límite diario). Una fila por tema distinto al día: repetir el
-- mismo tema ese día no cuenta otra vez (llave única). day = fecha en hora de México.
IF OBJECT_ID(N'dbo.usage_log', N'U') IS NULL
CREATE TABLE dbo.usage_log (
  id       UNIQUEIDENTIFIER NOT NULL CONSTRAINT pk_usage_log PRIMARY KEY,
  int_id      INT IDENTITY(1,1) NOT NULL CONSTRAINT uq_usage_log_int_id UNIQUE, -- id entero (consecutivo)
  user_id  UNIQUEIDENTIFIER NOT NULL CONSTRAINT fk_usage_log_user REFERENCES dbo.users(id) ON DELETE CASCADE,
  day      CHAR(10)         NOT NULL,
  kind     VARCHAR(20)      NOT NULL,
  subject  NVARCHAR(200)    NOT NULL,
  at       BIGINT           NOT NULL,
  CONSTRAINT uq_usage_log UNIQUE (user_id, day, kind, subject)
);
GO

-- Consultas guardadas de cada usuario ("Mis consultas"): accesos directos a un análisis. Se
-- guardan los parámetros (no el resultado); al abrirla se vuelve a consultar con datos frescos.
-- kind: 'tema' | 'busqueda' | 'estado' | 'comparacion'. params: JSON. params_key: SHA-256 de kind + params,
-- para no guardar la misma dos veces.
IF OBJECT_ID(N'dbo.saved_queries', N'U') IS NULL
CREATE TABLE dbo.saved_queries (
  id          UNIQUEIDENTIFIER NOT NULL CONSTRAINT pk_saved_queries PRIMARY KEY,
  int_id      INT IDENTITY(1,1) NOT NULL CONSTRAINT uq_saved_queries_int_id UNIQUE, -- id entero (consecutivo)
  user_id     UNIQUEIDENTIFIER NOT NULL CONSTRAINT fk_saved_queries_user REFERENCES dbo.users(id) ON DELETE CASCADE,
  name        NVARCHAR(100)    NOT NULL,
  kind        VARCHAR(20)      NOT NULL,
  params      NVARCHAR(500)    NOT NULL,
  params_key  CHAR(64)         NOT NULL,
  created_at  BIGINT           NOT NULL,
  opened_at   BIGINT           NULL,
  CONSTRAINT uq_saved_queries UNIQUE (user_id, params_key)
);
GO

-- Historial por estado: cada hora el servidor guarda qué temas eran tendencia en cada estado (y
-- en el país, geo = 'MX'), en qué lugar y con cuánto tráfico. Google solo da "las últimas
-- horas", así que la historia existe desde que se empezó a guardar.
--   sampled_at: inicio de la hora (ms UTC). position: 1 = el más buscado. traffic: "2000+" → 2000.
IF OBJECT_ID(N'dbo.trend_samples', N'U') IS NULL
CREATE TABLE dbo.trend_samples (
  id          UNIQUEIDENTIFIER NOT NULL CONSTRAINT uq_trend_samples_id UNIQUE CONSTRAINT df_trend_samples_id DEFAULT NEWID(),
  int_id      INT IDENTITY(1,1) NOT NULL CONSTRAINT uq_trend_samples_int_id UNIQUE, -- id entero (consecutivo)
  geo         VARCHAR(6)    NOT NULL,
  sampled_at  BIGINT        NOT NULL,
  topic_key   NVARCHAR(200) NOT NULL,
  position    SMALLINT      NOT NULL,
  traffic     INT           NOT NULL,
  CONSTRAINT pk_trend_samples PRIMARY KEY (geo, sampled_at, topic_key)
);
GO

IF NOT EXISTS (SELECT 1 FROM sys.indexes WHERE name = N'ix_trend_samples_topic')
CREATE INDEX ix_trend_samples_topic ON dbo.trend_samples(topic_key, sampled_at);
GO

-- Por periodo (Hoy / Semana / Mes) y limpieza; con position y traffic para leer solo del índice.
IF NOT EXISTS (SELECT 1 FROM sys.indexes WHERE name = N'ix_trend_samples_cov')
CREATE INDEX ix_trend_samples_cov ON dbo.trend_samples(sampled_at) INCLUDE (position, traffic);
GO

-- Nombre con que se muestra cada tema (topic_key) y la última nota de medios que lo explica.
IF OBJECT_ID(N'dbo.trend_topics', N'U') IS NULL
CREATE TABLE dbo.trend_topics (
  id          UNIQUEIDENTIFIER NOT NULL CONSTRAINT uq_trend_topics_id UNIQUE CONSTRAINT df_trend_topics_id DEFAULT NEWID(),
  int_id      INT IDENTITY(1,1) NOT NULL CONSTRAINT uq_trend_topics_int_id UNIQUE, -- id entero (consecutivo)
  topic_key    NVARCHAR(200)  NOT NULL CONSTRAINT pk_trend_topics PRIMARY KEY,
  title        NVARCHAR(200)  NOT NULL,
  news_title   NVARCHAR(300)  NULL,
  news_url     VARCHAR(1000)  NULL,
  news_source  NVARCHAR(100)  NULL,
  last_seen    BIGINT         NOT NULL
);
GO

-- Consultas de hoy de todos (panel) y limpieza de la bitácora de consultas.
IF NOT EXISTS (SELECT 1 FROM sys.indexes WHERE name = N'ix_usage_log_day')
CREATE INDEX ix_usage_log_day ON dbo.usage_log(day, user_id);
GO

-- Limpieza diaria de temas que ya no salen.
IF NOT EXISTS (SELECT 1 FROM sys.indexes WHERE name = N'ix_trend_topics_seen')
CREATE INDEX ix_trend_topics_seen ON dbo.trend_topics(last_seen);
GO

-- Categoría de un tema corregida a mano (alcance 2.3). Sin fila, la categoría sale de las reglas
-- de src/lib/categories.js. updated_by: usuario que la corrigió.
IF OBJECT_ID(N'dbo.topic_categories', N'U') IS NULL
CREATE TABLE dbo.topic_categories (
  id          UNIQUEIDENTIFIER NOT NULL CONSTRAINT uq_topic_categories_id UNIQUE CONSTRAINT df_topic_categories_id DEFAULT NEWID(),
  int_id      INT IDENTITY(1,1) NOT NULL CONSTRAINT uq_topic_categories_int_id UNIQUE, -- id entero (consecutivo)
  topic_key   NVARCHAR(200) NOT NULL CONSTRAINT pk_topic_categories PRIMARY KEY,
  category    VARCHAR(30)   NOT NULL,
  updated_by  UNIQUEIDENTIFIER NULL,
  updated_at  BIGINT        NOT NULL
);
GO
