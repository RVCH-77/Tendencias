-- Tablas del inicio de sesión para MySQL / MariaDB. Se puede correr varias veces sin borrar
-- nada (npm run db:init). Cada sentencia termina en ";" al final de la línea.
--
-- Regla para todas las tablas: cada registro lleva `id` (GUID) e `int_id` (entero consecutivo
-- que pone la base, AUTO_INCREMENT). MySQL no tiene un tipo GUID, así que se guarda como texto
-- CHAR(36) con el mismo formato que SQL Server (xxxxxxxx-xxxx-xxxx-xxxx-xxxxxxxxxxxx); lo genera
-- la app (crypto.randomUUID). Donde la tabla ya tenía otra llave natural (el token de una sesión,
-- rol + permiso…), esa sigue siendo la llave y id / int_id son únicos.
--
-- Fechas que usa la lógica (bloqueo, caducidad): BIGINT con milisegundos UTC, para que se
-- comporten igual en SQL Server y en MySQL. created_at es solo informativa.
--
-- Roles y permisos (RBAC): cada usuario tiene un rol; cada rol, una lista de permisos.
--   users ──role_id──▶ roles ◀──role_id── role_permissions ──permission_id──▶ permissions

-- Roles. is_system marca los que no se pueden borrar (admin).
CREATE TABLE IF NOT EXISTS roles (
  id           CHAR(36)     NOT NULL PRIMARY KEY,
  int_id      INT          NOT NULL AUTO_INCREMENT UNIQUE, -- id entero (consecutivo)
  name         VARCHAR(30)  NOT NULL,
  description  VARCHAR(200) NULL,
  is_system    TINYINT(1)   NOT NULL DEFAULT 0,
  created_at   DATETIME     NOT NULL DEFAULT CURRENT_TIMESTAMP,
  UNIQUE KEY uq_roles_name (name)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

-- Catálogo de permisos ("área.acción"). Lo llena npm run db:init desde server/config/permissions.js.
CREATE TABLE IF NOT EXISTS permissions (
  id           CHAR(36)     NOT NULL PRIMARY KEY,
  int_id      INT          NOT NULL AUTO_INCREMENT UNIQUE, -- id entero (consecutivo)
  code         VARCHAR(50)  NOT NULL,
  description  VARCHAR(200) NULL,
  UNIQUE KEY uq_permissions_code (code)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

-- Qué permisos tiene cada rol. Al borrar un rol o un permiso se borran sus asignaciones.
CREATE TABLE IF NOT EXISTS role_permissions (
  id          CHAR(36)     NOT NULL UNIQUE, -- GUID (lo genera la app)
  int_id      INT          NOT NULL AUTO_INCREMENT UNIQUE, -- id entero (consecutivo)
  role_id        CHAR(36) NOT NULL,
  permission_id  CHAR(36) NOT NULL,
  PRIMARY KEY (role_id, permission_id),
  CONSTRAINT fk_rp_role FOREIGN KEY (role_id) REFERENCES roles(id) ON DELETE CASCADE,
  CONSTRAINT fk_rp_permission FOREIGN KEY (permission_id) REFERENCES permissions(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

-- Un rol con usuarios asignados no se puede borrar (la llave foránea lo impide).
CREATE TABLE IF NOT EXISTS users (
  id              CHAR(36)     NOT NULL PRIMARY KEY,
  int_id      INT          NOT NULL AUTO_INCREMENT UNIQUE, -- id entero (consecutivo)
  username        VARCHAR(50)  NOT NULL,
  email           VARCHAR(254) NULL, -- opcional; se puede iniciar sesión con él (único; MySQL admite varios NULL)
  display_name    VARCHAR(100) NULL, -- "Nombres Apellidos": lo calcula la app a partir de los dos de abajo
  first_name      VARCHAR(100) NULL, -- nombres
  last_name       VARCHAR(100) NULL, -- apellidos (ambos, en un solo campo)
  normalized_name VARCHAR(600) NULL, -- solo nombres y apellidos, sin acentos y en minúsculas (para buscar)
  password_hash   VARCHAR(255) NOT NULL,
  role_id         CHAR(36)     NOT NULL,
  is_active       TINYINT(1)   NOT NULL DEFAULT 1,
  failed_attempts INT          NOT NULL DEFAULT 0,
  locked_until    BIGINT       NULL,
  last_login_at   BIGINT       NULL,
  email_verified_at BIGINT     NULL, -- cuándo confirmó su correo (o el admin lo dio por bueno)
  approved_at     BIGINT       NULL, -- NULL = solicitud pendiente (o rechazada); no puede entrar
  rejected_at     BIGINT       NULL, -- solicitud rechazada: cuándo (no entra; se puede aprobar después)
  reviewed_by     CHAR(36)     NULL, -- quién aprobó o rechazó la solicitud (id del administrador)
  recovery_hash   CHAR(64)     NULL, -- SHA-256 del código de recuperación; NULL = aún no tiene
  is_deleted      TINYINT(1)   NOT NULL DEFAULT 0, -- eliminación lógica: 1 = no entra y no aparece en las listas (se puede restaurar)
  deleted_at      BIGINT       NULL, -- cuándo se eliminó (NULL si is_deleted = 0)
  license_until   BIGINT       NULL, -- vence la licencia (fin del día, hora de México); NULL = sin vencimiento
  daily_limit     INT          NULL, -- consultas por día; NULL = sin límite
  created_at      DATETIME     NOT NULL DEFAULT CURRENT_TIMESTAMP,
  UNIQUE KEY uq_users_username (username),
  UNIQUE KEY uq_users_email (email),
  KEY ix_users_role (role_id),
  KEY ix_users_normalized (normalized_name),
  CONSTRAINT fk_users_role FOREIGN KEY (role_id) REFERENCES roles(id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

-- Sesiones abiertas. Se guarda el SHA-256 del token, no el token: quien lea la tabla no
-- puede usarla para hacerse pasar por nadie.
CREATE TABLE IF NOT EXISTS sessions (
  id          CHAR(36)     NOT NULL UNIQUE, -- GUID (lo genera la app)
  int_id      INT          NOT NULL AUTO_INCREMENT UNIQUE, -- id entero (consecutivo)
  token_hash  CHAR(64)     NOT NULL PRIMARY KEY,
  user_id     CHAR(36)     NOT NULL,
  created_at  BIGINT       NOT NULL,
  expires_at  BIGINT       NOT NULL,
  ip          VARCHAR(45)  NULL,
  user_agent  VARCHAR(255) NULL,
  KEY ix_sessions_user (user_id),
  KEY ix_sessions_expires (expires_at),
  CONSTRAINT fk_sessions_user FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

-- Tokens de un solo uso que viajan por correo: confirmar el correo ('verify') y restablecer
-- la contraseña ('reset'). Como en sessions, se guarda el SHA-256, no el token.
CREATE TABLE IF NOT EXISTS auth_tokens (
  id          CHAR(36)    NOT NULL PRIMARY KEY,
  int_id      INT          NOT NULL AUTO_INCREMENT UNIQUE, -- id entero (consecutivo)
  user_id     CHAR(36)    NOT NULL,
  purpose     VARCHAR(20) NOT NULL,
  token_hash  CHAR(64)    NOT NULL,
  created_at  BIGINT      NOT NULL,
  expires_at  BIGINT      NOT NULL,
  used_at     BIGINT      NULL,
  ip          VARCHAR(45) NULL,
  UNIQUE KEY uq_auth_tokens_hash (token_hash),
  KEY ix_auth_tokens_user (user_id, purpose, created_at),
  CONSTRAINT fk_auth_tokens_user FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

-- Bitácora de intentos de inicio de sesión (exitosos y fallidos).
CREATE TABLE IF NOT EXISTS login_log (
  id        CHAR(36)    NOT NULL PRIMARY KEY,
  int_id      INT          NOT NULL AUTO_INCREMENT UNIQUE, -- id entero (consecutivo)
  username  VARCHAR(50) NOT NULL,
  ip        VARCHAR(45) NULL,
  success   TINYINT(1)  NOT NULL,
  reason    VARCHAR(30) NULL,
  at        BIGINT      NOT NULL,
  KEY ix_login_log_at (at)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

-- Consultas de cada usuario (límite diario). Una fila por tema distinto al día: repetir el
-- mismo tema ese día no cuenta otra vez (llave única). day = fecha en hora de México.
CREATE TABLE IF NOT EXISTS usage_log (
  id       CHAR(36)     NOT NULL PRIMARY KEY,
  int_id      INT          NOT NULL AUTO_INCREMENT UNIQUE, -- id entero (consecutivo)
  user_id  CHAR(36)     NOT NULL,
  day      CHAR(10)     NOT NULL,
  kind     VARCHAR(20)  NOT NULL,
  subject  VARCHAR(200) NOT NULL,
  at       BIGINT       NOT NULL,
  UNIQUE KEY uq_usage_log (user_id, day, kind, subject),
  KEY ix_usage_log_day (day, user_id), -- consultas de hoy de todos (panel) y limpieza
  CONSTRAINT fk_usage_log_user FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

-- Consultas guardadas de cada usuario ("Mis consultas"): accesos directos a un análisis. Se
-- guardan los parámetros (no el resultado); al abrirla se vuelve a consultar con datos frescos.
-- kind: 'tema' | 'busqueda' | 'estado' | 'comparacion'. params: JSON. params_key: SHA-256 de kind + params,
-- para no guardar la misma dos veces.
CREATE TABLE IF NOT EXISTS saved_queries (
  id          CHAR(36)     NOT NULL PRIMARY KEY,
  int_id      INT          NOT NULL AUTO_INCREMENT UNIQUE, -- id entero (consecutivo)
  user_id     CHAR(36)     NOT NULL,
  name        VARCHAR(100) NOT NULL,
  kind        VARCHAR(20)  NOT NULL,
  params      VARCHAR(500) NOT NULL,
  params_key  CHAR(64)     NOT NULL,
  created_at  BIGINT       NOT NULL,
  opened_at   BIGINT       NULL,
  UNIQUE KEY uq_saved_queries (user_id, params_key),
  CONSTRAINT fk_saved_queries_user FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

-- Historial por estado: cada hora el servidor guarda qué temas eran tendencia en cada estado (y
-- en el país, geo = 'MX'), en qué lugar y con cuánto tráfico. Google solo da "las últimas
-- horas", así que la historia existe desde que se empezó a guardar.
--   sampled_at: inicio de la hora (ms UTC). position: 1 = el más buscado. traffic: "2000+" → 2000.
CREATE TABLE IF NOT EXISTS trend_samples (
  id          CHAR(36)     NOT NULL UNIQUE, -- GUID (lo genera la app)
  int_id      INT          NOT NULL AUTO_INCREMENT UNIQUE, -- id entero (consecutivo)
  geo         VARCHAR(6)   NOT NULL,
  sampled_at  BIGINT       NOT NULL,
  topic_key   VARCHAR(200) NOT NULL,
  position    SMALLINT     NOT NULL,
  traffic     INT          NOT NULL,
  PRIMARY KEY (geo, sampled_at, topic_key),
  KEY ix_trend_samples_topic (topic_key, sampled_at),
  -- Por periodo (Hoy / Semana / Mes) y limpieza. Lleva position y traffic (y, por ser InnoDB, la
  -- llave geo + topic_key) para que el resumen se lea solo del índice, sin ir a la tabla.
  KEY ix_trend_samples_cov (sampled_at, position, traffic)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

-- Nombre con que se muestra cada tema (topic_key) y la última nota de medios que lo explica.
CREATE TABLE IF NOT EXISTS trend_topics (
  id          CHAR(36)     NOT NULL UNIQUE, -- GUID (lo genera la app)
  int_id      INT          NOT NULL AUTO_INCREMENT UNIQUE, -- id entero (consecutivo)
  topic_key    VARCHAR(200)  NOT NULL PRIMARY KEY,
  title        VARCHAR(200)  NOT NULL,
  news_title   VARCHAR(300)  NULL,
  news_url     VARCHAR(1000) NULL,
  news_source  VARCHAR(100)  NULL,
  last_seen    BIGINT        NOT NULL,
  KEY ix_trend_topics_seen (last_seen)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

-- Categoría de un tema corregida a mano (alcance 2.3). Sin fila, la categoría sale de las reglas
-- de src/lib/categories.js. updated_by: usuario que la corrigió.
CREATE TABLE IF NOT EXISTS topic_categories (
  id          CHAR(36)     NOT NULL UNIQUE, -- GUID (lo genera la app)
  int_id      INT          NOT NULL AUTO_INCREMENT UNIQUE, -- id entero (consecutivo)
  topic_key   VARCHAR(200) NOT NULL PRIMARY KEY,
  category    VARCHAR(30)  NOT NULL,
  updated_by  CHAR(36)     NULL,
  updated_at  BIGINT       NOT NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
