-- =====================================================================
-- SegurIA · Configuración inicial de PostgreSQL (solo desarrollo local)
-- Ejecutar UNA vez como superusuario "postgres", desde una terminal interactiva:
--
--   psql -U postgres -h 127.0.0.1 -f src/database/setup/setup-local.sql
--
-- Las contraseñas se piden con \password (interactivo): no se escriben en este
-- archivo, ni en la línea de comandos, ni quedan en el historial.
-- Solo crea objetos nuevos de SegurIA; no modifica otras bases de datos.
-- No es idempotente: si ya existe una instalación, NO volver a ejecutarlo.
-- Reiniciar una instalación local de prueba requiere borrar a mano (como postgres):
--   DROP DATABASE seguria_dev; DROP ROLE seguria_app; DROP ROLE seguria_migrator;
-- =====================================================================
\set ON_ERROR_STOP on

-- 1. Roles con mínimo privilegio (sin superusuario, sin crear bases ni roles).
CREATE ROLE seguria_migrator LOGIN NOSUPERUSER NOCREATEDB NOCREATEROLE NOINHERIT;
CREATE ROLE seguria_app      LOGIN NOSUPERUSER NOCREATEDB NOCREATEROLE NOINHERIT;

\echo ''
\echo '>>> Escriba la contrasena para seguria_migrator (usuario de migraciones):'
\password seguria_migrator
\echo ''
\echo '>>> Escriba la contrasena para seguria_app (usuario de la aplicacion):'
\password seguria_app

-- 2. Base de datos propiedad del usuario de migraciones.
CREATE DATABASE seguria_dev OWNER seguria_migrator ENCODING 'UTF8' TEMPLATE template0;
REVOKE ALL ON DATABASE seguria_dev FROM PUBLIC;
GRANT CONNECT ON DATABASE seguria_dev TO seguria_app;

\connect seguria_dev

-- 3. Esquema public: estructura del migrador; la aplicación solo puede usarlo.
ALTER SCHEMA public OWNER TO seguria_migrator;
REVOKE ALL ON SCHEMA public FROM PUBLIC;
GRANT USAGE ON SCHEMA public TO seguria_app;

-- 4. Esquema de control (SequelizeMeta y SequelizeData): la aplicación NO tiene acceso.
CREATE SCHEMA seguria_meta AUTHORIZATION seguria_migrator;
REVOKE ALL ON SCHEMA seguria_meta FROM PUBLIC;

-- 5. Privilegios predeterminados: toda tabla FUTURA que cree el migrador en public
--    otorga a la aplicación solo operaciones de datos (sin TRUNCATE, REFERENCES ni TRIGGER).
ALTER DEFAULT PRIVILEGES FOR ROLE seguria_migrator IN SCHEMA public
  GRANT SELECT, INSERT, UPDATE, DELETE ON TABLES TO seguria_app;
ALTER DEFAULT PRIVILEGES FOR ROLE seguria_migrator IN SCHEMA public
  GRANT USAGE, SELECT ON SEQUENCES TO seguria_app;
ALTER DEFAULT PRIVILEGES FOR ROLE seguria_migrator
  REVOKE EXECUTE ON FUNCTIONS FROM PUBLIC;

\echo ''
\echo '>>> Configuracion de SegurIA completada.'
