-- SegurIA · Recuperación controlada de seguria_manual (NO EJECUTADO)
--
-- Ejecutar SOLO conectado directamente a seguria_manual como postgres.
-- No contiene contraseñas ni usa \connect: evita una segunda autenticación
-- administrativa durante la recuperación.
--
-- Ejemplo de conexión externa, desde backend:
--   psql -h 127.0.0.1 -U postgres -d seguria_manual -W \
--     -v ON_ERROR_STOP=1 -f src/database/setup/setup-manual-recovery.sql

\set ON_ERROR_STOP on

BEGIN;

-- 1. Guardas fail-closed. No se modifica nada antes de completarlas.
DO $$
DECLARE
  database_owner text;
  manual_roles integer;
  unexpected_memberships integer;
  public_objects integer;
  public_connect boolean;
  public_create boolean;
  public_temp boolean;
  app_connect boolean;
  migrator_connect boolean;
  app_temp boolean;
  migrator_temp boolean;
  app_create boolean;
  migrator_create boolean;
  public_owner text;
  unexpected_database_acl integer;
  unexpected_public_acl integer;
BEGIN
  IF current_database() <> 'seguria_manual' THEN
    RAISE EXCEPTION 'Base incorrecta: %. No se modifico nada.', current_database();
  END IF;
  IF current_user <> 'postgres' OR session_user <> 'postgres' THEN
    RAISE EXCEPTION 'La sesion debe ser postgres. No se modifico nada.';
  END IF;
  IF current_setting('password_encryption') <> 'scram-sha-256' THEN
    RAISE EXCEPTION 'password_encryption no es scram-sha-256. No se modifico nada.';
  END IF;

  SELECT r.rolname INTO database_owner
  FROM pg_database d
  JOIN pg_roles r ON r.oid = d.datdba
  WHERE d.datname = current_database();
  IF database_owner <> 'postgres' THEN
    RAISE EXCEPTION 'Propietario inesperado: %. No se modifico nada.', database_owner;
  END IF;
  IF shobj_description((SELECT oid FROM pg_database WHERE datname = current_database()), 'pg_database')
       IS DISTINCT FROM 'seguria:manual' THEN
    RAISE EXCEPTION 'Marcador incorrecto. No se modifico nada.';
  END IF;
  SELECT count(*) INTO unexpected_database_acl
  FROM pg_database d
  CROSS JOIN LATERAL aclexplode(COALESCE(d.datacl, acldefault('d', d.datdba))) x
  WHERE d.datname = current_database()
    AND x.grantee NOT IN (0, (SELECT oid FROM pg_roles WHERE rolname = 'postgres'));
  IF unexpected_database_acl <> 0 THEN
    RAISE EXCEPTION 'ACL inesperada sobre la base. No se modifico nada.';
  END IF;

  SELECT count(*) INTO manual_roles
  FROM pg_roles
  WHERE rolname IN ('seguria_manual_app', 'seguria_manual_migrator')
    AND rolcanlogin
    AND NOT rolsuper
    AND NOT rolcreatedb
    AND NOT rolcreaterole
    AND NOT rolreplication
    AND NOT rolbypassrls
    AND NOT rolinherit
    AND rolconnlimit = -1
    AND rolvaliduntil IS NULL;
  IF manual_roles <> 2 THEN
    RAISE EXCEPTION 'Los roles manuales no cumplen las guardas. No se modifico nada.';
  END IF;

  SELECT count(*) INTO unexpected_memberships
  FROM pg_auth_members m
  JOIN pg_roles parent ON parent.oid = m.roleid
  JOIN pg_roles member ON member.oid = m.member
  WHERE parent.rolname IN ('seguria_manual_app', 'seguria_manual_migrator')
     OR member.rolname IN ('seguria_manual_app', 'seguria_manual_migrator');
  IF unexpected_memberships <> 0 THEN
    RAISE EXCEPTION 'Existen membresias inesperadas en roles manuales. No se modifico nada.';
  END IF;

  SELECT n.nspowner::regrole::text INTO public_owner
  FROM pg_namespace n
  WHERE n.nspname = 'public';
  IF public_owner <> 'pg_database_owner' THEN
    RAISE EXCEPTION 'Propietario inesperado de public: %. No se modifico nada.', public_owner;
  END IF;
  SELECT count(*) INTO unexpected_public_acl
  FROM pg_namespace n
  CROSS JOIN LATERAL aclexplode(COALESCE(n.nspacl, acldefault('n', n.nspowner))) x
  WHERE n.nspname = 'public'
    AND x.grantee NOT IN (
      0,
      (SELECT oid FROM pg_roles WHERE rolname = 'pg_database_owner')
    );
  IF unexpected_public_acl <> 0 THEN
    RAISE EXCEPTION 'ACL inesperada sobre public. No se modifico nada.';
  END IF;
  IF EXISTS (SELECT 1 FROM pg_namespace WHERE nspname = 'seguria_meta') THEN
    RAISE EXCEPTION 'seguria_meta ya existe; no se modifica una recuperacion ambigua.';
  END IF;

  SELECT count(*) INTO public_objects
  FROM pg_class c
  JOIN pg_namespace n ON n.oid = c.relnamespace
  WHERE n.nspname = 'public';
  IF public_objects <> 0
     OR EXISTS (SELECT 1 FROM pg_proc WHERE pronamespace = 'public'::regnamespace)
     OR EXISTS (SELECT 1 FROM pg_type WHERE typnamespace = 'public'::regnamespace)
     OR EXISTS (SELECT 1 FROM pg_operator WHERE oprnamespace = 'public'::regnamespace)
     OR EXISTS (SELECT 1 FROM pg_opclass WHERE opcnamespace = 'public'::regnamespace)
     OR EXISTS (SELECT 1 FROM pg_opfamily WHERE opfnamespace = 'public'::regnamespace)
     OR EXISTS (SELECT 1 FROM pg_collation WHERE collnamespace = 'public'::regnamespace)
     OR EXISTS (SELECT 1 FROM pg_conversion WHERE connamespace = 'public'::regnamespace)
     OR EXISTS (SELECT 1 FROM pg_ts_parser WHERE prsnamespace = 'public'::regnamespace)
     OR EXISTS (SELECT 1 FROM pg_ts_dict WHERE dictnamespace = 'public'::regnamespace)
     OR EXISTS (SELECT 1 FROM pg_ts_template WHERE tmplnamespace = 'public'::regnamespace)
     OR EXISTS (SELECT 1 FROM pg_ts_config WHERE cfgnamespace = 'public'::regnamespace) THEN
    RAISE EXCEPTION 'Existen objetos operativos inesperados en public. No se modifico nada.';
  END IF;

  SELECT EXISTS (
           SELECT 1
           FROM pg_database d
           CROSS JOIN LATERAL aclexplode(COALESCE(d.datacl, acldefault('d', d.datdba))) x
           WHERE d.datname = current_database()
             AND x.grantee = 0
             AND x.privilege_type = 'CONNECT'
         ),
         EXISTS (
           SELECT 1
           FROM pg_database d
           CROSS JOIN LATERAL aclexplode(COALESCE(d.datacl, acldefault('d', d.datdba))) x
           WHERE d.datname = current_database()
             AND x.grantee = 0
             AND x.privilege_type = 'TEMPORARY'
         ),
         EXISTS (
           SELECT 1
           FROM pg_database d
           CROSS JOIN LATERAL aclexplode(COALESCE(d.datacl, acldefault('d', d.datdba))) x
           WHERE d.datname = current_database()
             AND x.grantee = 0
             AND x.privilege_type = 'CREATE'
         ),
         has_database_privilege('seguria_manual_app', current_database(), 'CONNECT'),
         has_database_privilege('seguria_manual_migrator', current_database(), 'CONNECT'),
         has_database_privilege('seguria_manual_app', current_database(), 'TEMPORARY'),
         has_database_privilege('seguria_manual_migrator', current_database(), 'TEMPORARY'),
         has_database_privilege('seguria_manual_app', current_database(), 'CREATE'),
         has_database_privilege('seguria_manual_migrator', current_database(), 'CREATE')
    INTO public_connect, public_temp, public_create, app_connect, migrator_connect,
         app_temp, migrator_temp, app_create, migrator_create;
  IF public_connect OR public_create OR public_temp
     OR app_connect OR migrator_connect OR app_temp OR app_create THEN
    RAISE EXCEPTION 'ACL inesperada antes de la recuperacion. No se modifico nada.';
  END IF;
  IF migrator_temp OR migrator_create THEN
    RAISE EXCEPTION 'El migrador ya tiene permisos inesperados antes de la recuperacion. No se modifico nada.';
  END IF;
END
$$;

-- 2. Operaciones pendientes del script original.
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

GRANT CREATE ON DATABASE seguria_manual TO seguria_manual_migrator;
GRANT CONNECT ON DATABASE seguria_manual TO seguria_manual_migrator, seguria_manual_app;

-- 3. Verificaciones efectivas dentro de la transaccion, antes de confirmar.
DO $$
DECLARE
  table_app_privileges integer;
  sequence_app_privileges integer;
BEGIN
  -- Aplicación: CONNECT y USAGE únicamente; sin CREATE/TEMPORARY ni acceso a meta.
  IF NOT has_database_privilege('seguria_manual_app', current_database(), 'CONNECT')
     OR has_database_privilege('seguria_manual_app', current_database(), 'CREATE')
     OR has_database_privilege('seguria_manual_app', current_database(), 'TEMPORARY')
     OR NOT has_schema_privilege('seguria_manual_app', 'public', 'USAGE')
     OR has_schema_privilege('seguria_manual_app', 'public', 'CREATE')
     OR has_schema_privilege('seguria_manual_app', 'seguria_meta', 'USAGE')
     OR has_schema_privilege('seguria_manual_app', 'seguria_meta', 'CREATE') THEN
    RAISE EXCEPTION 'Permisos efectivos incorrectos para la aplicacion.';
  END IF;

  -- Migrador: CONNECT/CREATE en la base y propiedad/DDL en ambos esquemas.
  IF NOT has_database_privilege('seguria_manual_migrator', current_database(), 'CONNECT')
     OR NOT has_database_privilege('seguria_manual_migrator', current_database(), 'CREATE')
     OR has_database_privilege('seguria_manual_migrator', current_database(), 'TEMPORARY')
     OR (SELECT nspowner::regrole::text FROM pg_namespace WHERE nspname = 'public')
          <> 'seguria_manual_migrator'
     OR (SELECT nspowner::regrole::text FROM pg_namespace WHERE nspname = 'seguria_meta')
          <> 'seguria_manual_migrator'
     OR NOT has_schema_privilege('seguria_manual_migrator', 'public', 'USAGE')
     OR NOT has_schema_privilege('seguria_manual_migrator', 'public', 'CREATE')
     OR NOT has_schema_privilege('seguria_manual_migrator', 'seguria_meta', 'USAGE')
     OR NOT has_schema_privilege('seguria_manual_migrator', 'seguria_meta', 'CREATE') THEN
    RAISE EXCEPTION 'Permisos efectivos incorrectos para el migrador.';
  END IF;

  -- PUBLIC: ninguna capacidad sobre la base ni sobre los esquemas.
  IF EXISTS (
       SELECT 1
       FROM pg_database d
       CROSS JOIN LATERAL aclexplode(COALESCE(d.datacl, acldefault('d', d.datdba))) x
       WHERE d.datname = current_database()
         AND x.grantee = 0
         AND x.privilege_type IN ('CONNECT', 'CREATE', 'TEMPORARY')
     )
     OR EXISTS (
       SELECT 1
       FROM pg_namespace n
       CROSS JOIN LATERAL aclexplode(COALESCE(n.nspacl, acldefault('n', n.nspowner))) x
       WHERE n.nspname IN ('public', 'seguria_meta')
         AND x.grantee = 0
         AND x.privilege_type IN ('USAGE', 'CREATE')
     ) THEN
    RAISE EXCEPTION 'PUBLIC conserva permisos inesperados.';
  END IF;

  -- Privilegios predeterminados de tablas: exactamente cuatro para la aplicación.
  SELECT count(*) INTO table_app_privileges
  FROM pg_default_acl da
  CROSS JOIN LATERAL aclexplode(COALESCE(da.defaclacl, acldefault('r', da.defaclrole))) x
  WHERE da.defaclrole = 'seguria_manual_migrator'::regrole
    AND da.defaclnamespace = 'public'::regnamespace
    AND da.defaclobjtype = 'r'
    AND x.grantee = 'seguria_manual_app'::regrole
    AND x.privilege_type IN ('SELECT', 'INSERT', 'UPDATE', 'DELETE');

  IF table_app_privileges <> 4
     OR EXISTS (
       SELECT 1
       FROM pg_default_acl da
       CROSS JOIN LATERAL aclexplode(COALESCE(da.defaclacl, acldefault('r', da.defaclrole))) x
       WHERE da.defaclrole = 'seguria_manual_migrator'::regrole
         AND da.defaclnamespace = 'public'::regnamespace
         AND da.defaclobjtype = 'r'
         AND x.grantee = 'seguria_manual_app'::regrole
         AND x.privilege_type NOT IN ('SELECT', 'INSERT', 'UPDATE', 'DELETE')
     ) THEN
    RAISE EXCEPTION 'Privilegios predeterminados de tablas incorrectos.';
  END IF;

  -- Privilegios predeterminados de secuencias: exactamente USAGE y SELECT.
  SELECT count(*) INTO sequence_app_privileges
  FROM pg_default_acl da
  CROSS JOIN LATERAL aclexplode(COALESCE(da.defaclacl, acldefault('S', da.defaclrole))) x
  WHERE da.defaclrole = 'seguria_manual_migrator'::regrole
    AND da.defaclnamespace = 'public'::regnamespace
    AND da.defaclobjtype = 'S'
    AND x.grantee = 'seguria_manual_app'::regrole
    AND x.privilege_type IN ('USAGE', 'SELECT');

  IF sequence_app_privileges <> 2
     OR EXISTS (
       SELECT 1
       FROM pg_default_acl da
       CROSS JOIN LATERAL aclexplode(COALESCE(da.defaclacl, acldefault('S', da.defaclrole))) x
       WHERE da.defaclrole = 'seguria_manual_migrator'::regrole
         AND da.defaclnamespace = 'public'::regnamespace
         AND da.defaclobjtype = 'S'
         AND x.grantee = 'seguria_manual_app'::regrole
         AND x.privilege_type NOT IN ('USAGE', 'SELECT')
     ) THEN
    RAISE EXCEPTION 'Privilegios predeterminados de secuencias incorrectos.';
  END IF;

  -- EXECUTE de PUBLIC se comprueba sobre el ACL efectivo, incluso si no hay fila.
  IF EXISTS (
       SELECT 1
       FROM pg_roles r
       LEFT JOIN pg_default_acl da
         ON da.defaclrole = r.oid
        AND da.defaclobjtype = 'f'
        AND da.defaclnamespace = 0
       CROSS JOIN LATERAL aclexplode(COALESCE(da.defaclacl, acldefault('f', r.oid))) x
       WHERE r.rolname = 'seguria_manual_migrator'
         AND x.grantee = 0
         AND x.privilege_type = 'EXECUTE'
     ) THEN
    RAISE EXCEPTION 'PUBLIC conserva EXECUTE predeterminado sobre funciones.';
  END IF;
END
$$;

COMMIT;

\echo ''
\echo '>>> Recuperacion de seguria_manual completada satisfactoriamente.'
