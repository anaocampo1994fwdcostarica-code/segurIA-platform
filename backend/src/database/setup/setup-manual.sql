-- SegurIA · Infraestructura de validación manual (NO EJECUTADO POR LA TAREA A)
-- Ejecutar únicamente con autorización expresa, como postgres, desde backend.
-- No contiene contraseñas: psql las solicita interactivamente.
\set ON_ERROR_STOP on

DO $$
BEGIN
  IF current_setting('password_encryption') <> 'scram-sha-256' THEN
    RAISE EXCEPTION 'password_encryption no es scram-sha-256. No se modifico nada.';
  END IF;
END
$$;

DO $$
BEGIN
  IF current_user <> 'postgres' THEN
    RAISE EXCEPTION 'Debe ejecutarse como postgres. No se modifico nada.';
  END IF;
  IF EXISTS (SELECT 1 FROM pg_database WHERE datname = 'seguria_manual')
     OR EXISTS (SELECT 1 FROM pg_roles WHERE rolname IN ('seguria_manual_app', 'seguria_manual_migrator')) THEN
    RAISE EXCEPTION 'Ya existe infraestructura manual. No se modifico nada.';
  END IF;
END
$$;

CREATE ROLE seguria_manual_migrator LOGIN NOSUPERUSER NOCREATEDB NOCREATEROLE NOINHERIT NOREPLICATION NOBYPASSRLS;
CREATE ROLE seguria_manual_app LOGIN NOSUPERUSER NOCREATEDB NOCREATEROLE NOINHERIT NOREPLICATION NOBYPASSRLS;

\echo ''
\echo '>>> Escriba la contrasena para seguria_manual_migrator:'
\password seguria_manual_migrator
\echo ''
\echo '>>> Escriba la contrasena para seguria_manual_app:'
\password seguria_manual_app

-- El propietario administrativo es postgres; ningún usuario operativo es dueño de la base.
CREATE DATABASE seguria_manual OWNER postgres ENCODING 'UTF8' TEMPLATE template0 ALLOW_CONNECTIONS false;
REVOKE ALL ON DATABASE seguria_manual FROM PUBLIC;
COMMENT ON DATABASE seguria_manual IS 'seguria:manual';
ALTER DATABASE seguria_manual ALLOW_CONNECTIONS true;

\connect seguria_manual

DO $$
BEGIN
  IF current_database() <> 'seguria_manual' THEN
    RAISE EXCEPTION 'Conexion incorrecta: %. Se detiene el script.', current_database();
  END IF;
END
$$;

ALTER SCHEMA public OWNER TO seguria_manual_migrator;
REVOKE ALL ON SCHEMA public FROM PUBLIC;
GRANT USAGE ON SCHEMA public TO seguria_manual_app;

CREATE SCHEMA seguria_meta AUTHORIZATION seguria_manual_migrator;
REVOKE ALL ON SCHEMA seguria_meta FROM PUBLIC;

ALTER DEFAULT PRIVILEGES FOR ROLE seguria_manual_migrator IN SCHEMA public
  GRANT SELECT, INSERT, UPDATE, DELETE ON TABLES TO seguria_manual_app;
ALTER DEFAULT PRIVILEGES FOR ROLE seguria_manual_migrator IN SCHEMA public
  GRANT USAGE, SELECT ON SEQUENCES TO seguria_manual_app;
ALTER DEFAULT PRIVILEGES FOR ROLE seguria_manual_migrator
  REVOKE EXECUTE ON FUNCTIONS FROM PUBLIC;

-- Sequelize CLI crea seguria_meta si no existe; este es el único privilegio DDL extra.
GRANT CREATE ON DATABASE seguria_manual TO seguria_manual_migrator;
GRANT CONNECT ON DATABASE seguria_manual TO seguria_manual_migrator, seguria_manual_app;

\echo ''
\echo '>>> Infraestructura seguria_manual preparada.'
