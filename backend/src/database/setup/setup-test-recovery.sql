-- =====================================================================
-- SegurIA · RECUPERACIÓN de una instalación parcial de seguria_test
-- Usar SOLO cuando setup-test.sql abortó porque los dos usuarios de pruebas
-- ya existen pero la base seguria_test NO existe.
-- Ejecutar UNA vez como "postgres", desde una ventana EXTERNA de PowerShell
-- (no la terminal del IDE), dentro de la carpeta backend:
--
--   & "C:\Program Files\PostgreSQL\17\bin\psql.exe" -h 127.0.0.1 -U postgres -d postgres -v ON_ERROR_STOP=1 -f src\database\setup\setup-test-recovery.sql
--
-- Qué hace:
--   - Comprueba que los roles existentes cumplen EXACTAMENTE las condiciones de
--     seguridad. Si alguna difiere, aborta sin modificar nada (no corrige en silencio).
--   - Restablece las DOS contraseñas con \password y verifica que quedaron en SCRAM.
--   - Crea seguria_test CERRADA a conexiones (propietario: postgres), restringe sus
--     permisos, la abre, configura los esquemas y, AL FINAL, concede CONNECT a los
--     dos usuarios de pruebas.
--
-- Qué NO hace:
--   - No crea, elimina ni cambia atributos de roles.
--   - No toca seguria_dev, seguria_app, seguria_migrator ni otras bases.
--   - No modifica permisos globales ni pg_hba.conf. No contiene contraseñas.
--
-- Si falla ANTES de crear la base (por ejemplo, en \password): se puede repetir.
-- Si falla DESPUÉS de crear la base: no volver a ejecutarlo (abortará porque la base
-- ya existe). Copiar el error (sin contraseñas) y revisarlo antes de decidir.
-- La base estará vacía; solo con decisión explícita se podría eliminar a mano
-- (DROP DATABASE seguria_test;) y repetir este script.
-- =====================================================================
\set ON_ERROR_STOP on

-- 0. Comprobaciones previas: abortar ante cualquier desviación.
DO $$
DECLARE
  roles text[] := ARRAY['seguria_test_app', 'seguria_test_migrator'];
BEGIN
  IF current_user <> 'postgres' THEN
    RAISE EXCEPTION 'Debe ejecutarse como postgres. No se modifico nada.';
  END IF;

  IF EXISTS (SELECT 1 FROM pg_database WHERE datname = 'seguria_test') THEN
    RAISE EXCEPTION 'seguria_test ya existe. Este script solo sirve si la base NO existe. No se modifico nada.';
  END IF;

  IF (SELECT count(*) FROM pg_roles WHERE rolname = ANY (roles)) <> 2 THEN
    RAISE EXCEPTION 'No existen los dos usuarios de pruebas. Use setup-test.sql. No se modifico nada.';
  END IF;

  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = ANY (roles)
             AND (NOT rolcanlogin OR rolsuper OR rolcreatedb OR rolcreaterole OR rolreplication
                  OR rolbypassrls OR rolinherit OR rolconnlimit <> -1 OR rolvaliduntil IS NOT NULL)) THEN
    RAISE EXCEPTION 'Algun usuario de pruebas tiene atributos distintos de los esperados. No se modifico nada.';
  END IF;

  IF EXISTS (SELECT 1 FROM pg_auth_members a
             JOIN pg_roles r ON r.oid = a.roleid
             JOIN pg_roles m ON m.oid = a.member
             LEFT JOIN pg_roles g ON g.oid = a.grantor
             WHERE r.rolname = ANY (roles) OR m.rolname = ANY (roles) OR g.rolname = ANY (roles)) THEN
    RAISE EXCEPTION 'Algun usuario de pruebas tiene membresias de roles. No se modifico nada.';
  END IF;

  -- Propiedad, ACL o privilegios predeterminados en CUALQUIER base del cluster.
  IF EXISTS (SELECT 1 FROM pg_shdepend d JOIN pg_roles r ON r.oid = d.refobjid
             WHERE d.refclassid = 'pg_authid'::regclass AND r.rolname = ANY (roles)) THEN
    RAISE EXCEPTION 'Algun usuario de pruebas tiene objetos o permisos asignados. No se modifico nada.';
  END IF;

  IF EXISTS (SELECT 1 FROM pg_db_role_setting s JOIN pg_roles r ON r.oid = s.setrole
             WHERE r.rolname = ANY (roles)) THEN
    RAISE EXCEPTION 'Algun usuario de pruebas tiene configuraciones propias. No se modifico nada.';
  END IF;

  IF current_setting('password_encryption') <> 'scram-sha-256' THEN
    RAISE EXCEPTION 'password_encryption no es scram-sha-256. No se modifico nada.';
  END IF;
END
$$;

-- 1. Contraseñas NUEVAS (sin eco; psql las envía ya cifradas con SCRAM).
\echo ''
\echo '>>> Escriba la contrasena NUEVA para seguria_test_migrator (dos veces, NO la deje vacia):'
\password seguria_test_migrator
\echo ''
\echo '>>> Escriba la contrasena NUEVA para seguria_test_app (dos veces, NO la deje vacia):'
\password seguria_test_app

-- 1b. Verificar que AMBAS contraseñas quedaron asignadas con SCRAM antes de crear la
--     base. Si falla, el script termina con error y se puede repetir sin riesgo.
DO $$
BEGIN
  IF (SELECT count(*) FROM pg_authid
      WHERE rolname IN ('seguria_test_app', 'seguria_test_migrator')
        AND rolpassword LIKE 'SCRAM-SHA-256$%') <> 2 THEN
    RAISE EXCEPTION 'Alguna contrasena no quedo asignada con SCRAM. No se creo la base. Puede repetir el script.';
  END IF;
END
$$;

-- 2. Base CERRADA a conexiones (fail-closed): si el script se corta aquí, nadie puede
--    conectarse, ni siquiera postgres, en lugar de quedar abierta con los permisos
--    por defecto de PUBLIC.
CREATE DATABASE seguria_test OWNER postgres ENCODING 'UTF8' TEMPLATE template0 ALLOW_CONNECTIONS false;
REVOKE ALL ON DATABASE seguria_test FROM PUBLIC;
COMMENT ON DATABASE seguria_test IS 'seguria:test';

-- Se abre solo cuando PUBLIC ya no tiene acceso. En este punto ÚNICAMENTE los
-- superusuarios pueden conectarse (los usuarios de pruebas aún no tienen CONNECT).
ALTER DATABASE seguria_test ALLOW_CONNECTIONS true;

\connect seguria_test

-- Defensa en profundidad: nunca configurar esquemas en una base equivocada.
DO $$
BEGIN
  IF current_database() <> 'seguria_test' THEN
    RAISE EXCEPTION 'Conexion incorrecta: %. Se detiene el script.', current_database();
  END IF;
END
$$;

-- 3. Esquema public: el migrador crea la estructura; la aplicación solo lo usa.
ALTER SCHEMA public OWNER TO seguria_test_migrator;
REVOKE ALL ON SCHEMA public FROM PUBLIC;
GRANT USAGE ON SCHEMA public TO seguria_test_app;

-- 4. Esquema de control de Sequelize: propiedad del migrador; la aplicación sin acceso.
CREATE SCHEMA seguria_meta AUTHORIZATION seguria_test_migrator;
REVOKE ALL ON SCHEMA seguria_meta FROM PUBLIC;

-- 5. Privilegios predeterminados (solo operaciones de datos para la aplicación).
ALTER DEFAULT PRIVILEGES FOR ROLE seguria_test_migrator IN SCHEMA public
  GRANT SELECT, INSERT, UPDATE, DELETE ON TABLES TO seguria_test_app;
ALTER DEFAULT PRIVILEGES FOR ROLE seguria_test_migrator IN SCHEMA public
  GRANT USAGE, SELECT ON SEQUENCES TO seguria_test_app;
ALTER DEFAULT PRIVILEGES FOR ROLE seguria_test_migrator
  REVOKE EXECUTE ON FUNCTIONS FROM PUBLIC;

-- 6. ÚLTIMO paso: los usuarios de pruebas pueden conectarse solo cuando todo está listo.
GRANT CONNECT ON DATABASE seguria_test TO seguria_test_migrator, seguria_test_app;
-- CREATE sobre la base SOLO para el migrador (sequelize-cli ejecuta siempre
-- "CREATE SCHEMA IF NOT EXISTS seguria_meta"; ver ADR 0016). Añadido después de la
-- ejecución original del 2026-11-27, donde se aplicó como paso manual independiente.
GRANT CREATE ON DATABASE seguria_test TO seguria_test_migrator;

\echo ''
\echo '>>> Recuperacion completada: seguria_test configurada.'
