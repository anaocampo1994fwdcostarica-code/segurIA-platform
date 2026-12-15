-- SegurIA · Preparación del proyecto Supabase de DEMOSTRACIÓN (ADR 0020)
-- NO EJECUTADO por la tarea 2.0.2. Solo texto. Ejecutar únicamente con autorización expresa,
-- con psql 17 local, como el rol "postgres" del proyecto, por el session pooler y con TLS verificado:
--
--   & "C:\Program Files\PostgreSQL\17\bin\psql.exe" -v ON_ERROR_STOP=1 -v project_ref=<ref> `
--        -f src/database/setup/setup-demo-supabase.sql
--   (conexión por PGHOST/PGPORT/PGDATABASE/PGUSER + PGSSLMODE=verify-full + PGSSLROOTCERT;
--    ver docs/despliegue/supabase-demo.md)
--
-- NO usar --single-transaction: el script gestiona su propio BEGIN/COMMIT (pasos 1-6); con
-- --single-transaction el COMMIT interno cerraría la transacción externa antes de tiempo (psql
-- solo lo advierte) y no se ganaría atomicidad. CREATE ROLE, GRANT y \gexec SÍ son
-- transaccionales en PostgreSQL 17, por eso van dentro del BEGIN/COMMIT propio.
-- Si falta o es inválido project_ref, el script termina con código distinto de cero (error SQL
-- explícito + ON_ERROR_STOP) sin ejecutar nada. No se usa \quit (saldría con código 0).
--
-- No contiene contraseñas ni las asigna: se fijan después, en una sesión interactiva, con
-- \password seguria_demo_app y \password seguria_demo_migrator (sin eco; ver la guía).
-- Idempotente. Puede repetirse con las migraciones ya aplicadas: reaplica los mínimos privilegios
-- de la auditoría y del catálogo de roles. La concesión de platform_admin la impiden disparadores de
-- las migraciones (R107), no este script. Tras migrar, ejecutar verify-demo-supabase.sql.
-- No toca esquemas internos de Supabase (auth, storage, realtime, extensions, graphql, vault, public).
-- Data API: deshabilitarla en el Dashboard (Project Settings → Data API) y NO exponer 'seguria'.
\set ON_ERROR_STOP on

\if :{?project_ref}
\else
  \echo 'ERROR: falta -v project_ref=<ref de 20 letras>. No se modificó nada.'
  DO $$ BEGIN RAISE EXCEPTION 'setup-demo-supabase: falta project_ref'; END $$;
\endif
SELECT :'project_ref' ~ '^[a-z]{20}$' AS ref_ok \gset
\if :ref_ok
\else
  \echo 'ERROR: project_ref no tiene 20 letras minúsculas. No se modificó nada.'
  DO $$ BEGIN RAISE EXCEPTION 'setup-demo-supabase: project_ref inválido'; END $$;
\endif

DO $$
BEGIN
  IF current_database() <> 'postgres' OR current_user <> 'postgres' THEN
    RAISE EXCEPTION 'Debe ejecutarse como postgres en la base postgres. No se modificó nada.';
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_stat_ssl WHERE pid = pg_backend_pid() AND ssl) THEN
    RAISE EXCEPTION 'La sesión no usa TLS. No se modificó nada.';
  END IF;
END
$$;

BEGIN;

-- 1. Roles con privilegio mínimo (sin SUPERUSER ni BYPASSRLS). Si existen, se reafirman atributos.
DO $$
DECLARE
  r text;
BEGIN
  FOREACH r IN ARRAY ARRAY['seguria_demo_migrator', 'seguria_demo_app'] LOOP
    IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = r) THEN
      EXECUTE format('CREATE ROLE %I LOGIN NOSUPERUSER NOCREATEDB NOCREATEROLE NOINHERIT NOREPLICATION NOBYPASSRLS', r);
    ELSE
      EXECUTE format('ALTER ROLE %I LOGIN NOSUPERUSER NOCREATEDB NOCREATEROLE NOINHERIT NOREPLICATION NOBYPASSRLS', r);
    END IF;
  END LOOP;
END
$$;

-- Las migraciones históricas no califican el esquema: ambos roles resuelven a 'seguria'.
-- Hipótesis a validar en el proyecto real: Supavisor (session mode) aplica ALTER ROLE ... SET.
ALTER ROLE seguria_demo_migrator SET search_path = seguria;
ALTER ROLE seguria_demo_app SET search_path = seguria;
ALTER ROLE seguria_demo_app SET statement_timeout = '15s';
ALTER ROLE seguria_demo_app CONNECTION LIMIT 15;
ALTER ROLE seguria_demo_migrator CONNECTION LIMIT 3;

-- Membresía temporal para crear objetos cuyo dueño es el migrador (se revoca al final).
GRANT seguria_demo_migrator TO postgres;

-- 2. Esquemas propios, propiedad del migrador.
CREATE SCHEMA IF NOT EXISTS seguria AUTHORIZATION seguria_demo_migrator;
CREATE SCHEMA IF NOT EXISTS seguria_meta AUTHORIZATION seguria_demo_migrator;
ALTER SCHEMA seguria OWNER TO seguria_demo_migrator;
ALTER SCHEMA seguria_meta OWNER TO seguria_demo_migrator;

-- 3. Nadie más que los roles SegurIA accede a los esquemas propios.
REVOKE ALL ON SCHEMA seguria, seguria_meta FROM PUBLIC;
DO $$
DECLARE
  r text;
BEGIN
  FOREACH r IN ARRAY ARRAY['anon', 'authenticated', 'service_role', 'seguria_demo_app'] LOOP
    IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = r) THEN
      EXECUTE format('REVOKE ALL ON SCHEMA seguria, seguria_meta FROM %I', r);
      EXECUTE format('REVOKE ALL ON ALL TABLES IN SCHEMA seguria, seguria_meta FROM %I', r);
      EXECUTE format('REVOKE ALL ON ALL SEQUENCES IN SCHEMA seguria, seguria_meta FROM %I', r);
    END IF;
  END LOOP;
END
$$;

-- 4. Aplicación: solo USAGE en 'seguria' y DML (sin TRUNCATE, REFERENCES ni TRIGGER).
GRANT USAGE ON SCHEMA seguria TO seguria_demo_app;
GRANT SELECT, INSERT, UPDATE, DELETE ON ALL TABLES IN SCHEMA seguria TO seguria_demo_app;
-- RF-25: la auditoría es de solo inserción también si este script se vuelve a ejecutar.
DO $$
BEGIN
  IF to_regclass('seguria.audit_logs') IS NOT NULL THEN
    REVOKE UPDATE, DELETE, TRUNCATE ON seguria.audit_logs FROM seguria_demo_app;
  END IF;
  IF to_regclass('seguria.integration_logs') IS NOT NULL THEN
    REVOKE UPDATE, TRUNCATE ON seguria.integration_logs FROM seguria_demo_app;
  END IF;
  IF to_regclass('seguria.roles') IS NOT NULL THEN
    REVOKE INSERT, UPDATE, DELETE, TRUNCATE ON seguria.roles FROM seguria_demo_app;
  END IF;
END
$$;
GRANT USAGE, SELECT ON ALL SEQUENCES IN SCHEMA seguria TO seguria_demo_app;
ALTER DEFAULT PRIVILEGES FOR ROLE seguria_demo_migrator IN SCHEMA seguria
  GRANT SELECT, INSERT, UPDATE, DELETE ON TABLES TO seguria_demo_app;
ALTER DEFAULT PRIVILEGES FOR ROLE seguria_demo_migrator IN SCHEMA seguria
  GRANT USAGE, SELECT ON SEQUENCES TO seguria_demo_app;
ALTER DEFAULT PRIVILEGES FOR ROLE seguria_demo_migrator
  REVOKE EXECUTE ON FUNCTIONS FROM PUBLIC;

-- 5. Marcador de identidad legible por la app sin acceso a seguria_meta.
SELECT format('COMMENT ON SCHEMA seguria IS %L', 'seguria:demo:' || :'project_ref') \gexec

-- 6. Conexión explícita (no depender del CONNECT heredado de PUBLIC).
GRANT CONNECT ON DATABASE postgres TO seguria_demo_migrator, seguria_demo_app;

REVOKE seguria_demo_migrator FROM postgres;
COMMIT;

\echo ''
\echo '>>> Roles y esquemas preparados. Siguiente: asignar contraseñas con \\password en sesión'
\echo '>>> interactiva (una distinta por rol) y ejecutar verify-demo-supabase.sql (solo lectura).'
