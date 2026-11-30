-- =====================================================================
-- SegurIA · Base de datos de PRUEBAS AUTOMATIZADAS (seguria_test)
-- Ejecutar UNA vez como superusuario "postgres", desde una terminal interactiva
-- (PowerShell, dentro de la carpeta backend):
--
--   & "C:\Program Files\PostgreSQL\17\bin\psql.exe" -h 127.0.0.1 -U postgres -d postgres -v ON_ERROR_STOP=1 -f src\database\setup\setup-test.sql
--
-- Qué hace:
--   - Crea DOS usuarios exclusivos de pruebas: seguria_test_migrator y seguria_test_app.
--   - Crea la base seguria_test, cuyo PROPIETARIO sigue siendo "postgres". Así ningún
--     usuario de pruebas puede modificar la base ni su comentario-marcador
--     (en PostgreSQL, el propietario de una base puede cambiar su COMMENT).
--   - El migrador de pruebas es propietario solo de los esquemas que administra
--     (public y seguria_meta) y de los objetos que cree en ellos.
--   - La aplicación de pruebas solo puede leer y escribir datos.
--
-- Qué NO hace:
--   - No toca seguria_dev, seguria_app ni seguria_migrator.
--   - No modifica permisos globales, pg_hba.conf ni otras bases de datos.
--   - No contiene contraseñas: se piden con \password (sin eco; psql las envía
--     cifradas con SCRAM, por lo que no quedan en el historial ni en los logs).
--   - No elimina nada. NO es idempotente: si detecta la base o cualquiera de los
--     dos usuarios, aborta antes de crear algo.
--
-- Si falla a mitad de camino (por ejemplo, se cierra la terminal):
--   1. NO volver a ejecutar el script a ciegas: abortará en la comprobación inicial.
--   2. Revisar qué se creó (como postgres):
--        SELECT rolname FROM pg_roles WHERE rolname LIKE 'seguria_test%';
--        SELECT datname FROM pg_database WHERE datname = 'seguria_test';
--   3. Decidir manualmente. Solo si son restos de ESTE script, se pueden borrar a mano
--      (nunca lo hace el script ni las pruebas):
--        DROP DATABASE seguria_test;
--        DROP ROLE seguria_test_app;
--        DROP ROLE seguria_test_migrator;
--      y luego ejecutar de nuevo el script.
-- =====================================================================
\set ON_ERROR_STOP on

-- 0. Comprobación previa: abortar si existe CUALQUIER recurso de pruebas.
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_database WHERE datname = 'seguria_test')
     OR EXISTS (SELECT 1 FROM pg_roles WHERE rolname IN ('seguria_test_app', 'seguria_test_migrator')) THEN
    RAISE EXCEPTION 'Ya existe seguria_test o algun usuario de pruebas. No se modifico nada. Revise el encabezado de este script.';
  END IF;
END
$$;

-- 1. Usuarios de pruebas con mínimo privilegio (sin superusuario, sin crear bases ni
--    roles, sin replicación, sin saltarse RLS, sin heredar privilegios de otros roles).
CREATE ROLE seguria_test_migrator LOGIN NOSUPERUSER NOCREATEDB NOCREATEROLE NOINHERIT NOREPLICATION NOBYPASSRLS;
CREATE ROLE seguria_test_app      LOGIN NOSUPERUSER NOCREATEDB NOCREATEROLE NOINHERIT NOREPLICATION NOBYPASSRLS;

\echo ''
\echo '>>> Escriba la contrasena NUEVA para seguria_test_migrator (migraciones de pruebas):'
\password seguria_test_migrator
\echo ''
\echo '>>> Escriba la contrasena NUEVA para seguria_test_app (aplicacion en pruebas):'
\password seguria_test_app

-- 2. Base de pruebas. Propietario: postgres (por defecto, al crearla como postgres).
CREATE DATABASE seguria_test ENCODING 'UTF8' TEMPLATE template0;

-- Solo los dos usuarios de pruebas pueden conectarse. Se quita a PUBLIC todo
-- (CONNECT y TEMPORARY), así los usuarios de desarrollo no tienen acceso.
REVOKE ALL ON DATABASE seguria_test FROM PUBLIC;
GRANT CONNECT ON DATABASE seguria_test TO seguria_test_migrator, seguria_test_app;
-- CREATE sobre la base SOLO para el migrador: sequelize-cli ejecuta siempre
-- "CREATE SCHEMA IF NOT EXISTS seguria_meta" y PostgreSQL exige este privilegio antes de
-- comprobar si el esquema existe (ADR 0016). No permite COMMENT ni ALTER DATABASE.
GRANT CREATE ON DATABASE seguria_test TO seguria_test_migrator;

-- Marcador de identidad: las barreras de las pruebas lo exigen antes de cualquier
-- operación destructiva. Solo postgres (propietario) puede cambiarlo.
COMMENT ON DATABASE seguria_test IS 'seguria:test';

\connect seguria_test

-- 3. Esquema public: el migrador crea la estructura; la aplicación solo lo usa.
ALTER SCHEMA public OWNER TO seguria_test_migrator;
REVOKE ALL ON SCHEMA public FROM PUBLIC;
GRANT USAGE ON SCHEMA public TO seguria_test_app;

-- 4. Esquema de control de Sequelize (SequelizeMeta y SequelizeData):
--    propiedad del migrador; la aplicación NO tiene acceso.
CREATE SCHEMA seguria_meta AUTHORIZATION seguria_test_migrator;
REVOKE ALL ON SCHEMA seguria_meta FROM PUBLIC;

-- 5. Privilegios predeterminados: toda tabla FUTURA del migrador en public otorga a la
--    aplicación solo operaciones de datos (sin TRUNCATE, REFERENCES ni TRIGGER).
ALTER DEFAULT PRIVILEGES FOR ROLE seguria_test_migrator IN SCHEMA public
  GRANT SELECT, INSERT, UPDATE, DELETE ON TABLES TO seguria_test_app;
ALTER DEFAULT PRIVILEGES FOR ROLE seguria_test_migrator IN SCHEMA public
  GRANT USAGE, SELECT ON SEQUENCES TO seguria_test_app;
ALTER DEFAULT PRIVILEGES FOR ROLE seguria_test_migrator
  REVOKE EXECUTE ON FUNCTIONS FROM PUBLIC;

\echo ''
\echo '>>> Base de pruebas seguria_test configurada.'
