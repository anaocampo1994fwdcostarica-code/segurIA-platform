-- SegurIA · Verificación de SOLO LECTURA del proyecto Supabase de demostración (ADR 0020).
-- NO EJECUTADO por la tarea 2.0.2. Transacción READ ONLY terminada en ROLLBACK; no modifica nada.
--   & "C:\Program Files\PostgreSQL\17\bin\psql.exe" -v ON_ERROR_STOP=1 -v project_ref=<ref> `
--        -f src/database/setup/verify-demo-supabase.sql
-- Resultado esperado: la PRIMERA consulta muestra ok = t en todas las filas.
-- La SEGUNDA consulta (informativa) lista las membresías de postgres en el migrador: en PG16+
-- quien crea un rol sin ser superusuario recibe una membresía implícita con ADMIN OPTION
-- (inherit_option = f, set_option = f). Esa fila es aceptable y se reporta como 'implícita del
-- creador'; cualquier otra (INHERIT o SET) es un fallo.
-- Requiere la variable psql project_ref (el ref ESPERADO, 20 letras minúsculas): se pasa con
-- -v project_ref=<ref> al arrancar psql, o con \set project_ref <ref> antes de \i. psql NO sustituye
-- variables dentro de comillas dolarizadas ($$ … $$); aquí solo se usa en SQL plano.
\set ON_ERROR_STOP on

\if :{?project_ref}
\else
  \echo 'ERROR: falta project_ref (-v project_ref=<ref> o \set project_ref <ref>). No se ejecutó nada.'
  DO $$ BEGIN RAISE EXCEPTION 'verify-demo-supabase: falta project_ref'; END $$;
\endif
SELECT :'project_ref' ~ '^[a-z]{20}$' AS ref_ok \gset
\if :ref_ok
\else
  \echo 'ERROR: project_ref no tiene 20 letras minúsculas. No se ejecutó nada.'
  DO $$ BEGIN RAISE EXCEPTION 'verify-demo-supabase: project_ref inválido'; END $$;
\endif

BEGIN TRANSACTION READ ONLY;

WITH
  mig AS (SELECT to_regrole('seguria_demo_migrator')::oid AS oid),
  app AS (SELECT to_regrole('seguria_demo_app')::oid AS oid),
  -- Privilegios por defecto (objetos FUTUROS) creados por el migrador, expandidos por beneficiario.
  defacl AS (
    SELECT d.defaclnamespace, d.defaclobjtype, a.grantee, a.privilege_type
    FROM pg_default_acl d CROSS JOIN LATERAL aclexplode(d.defaclacl) a
    WHERE d.defaclrole = (SELECT oid FROM mig)
  ),
  seguria_tables AS (
    SELECT format('%I.%I', schemaname, tablename) AS t FROM pg_tables WHERE schemaname = 'seguria'
  ),
  seguria_sequences AS (
    SELECT format('%I.%I', schemaname, sequencename) AS s FROM pg_sequences WHERE schemaname = 'seguria'
  )
SELECT 'versión mayor 17' AS control, current_setting('server_version_num')::int / 10000 = 17 AS ok
UNION ALL
SELECT 'sesión con TLS', EXISTS (SELECT 1 FROM pg_stat_ssl WHERE pid = pg_backend_pid() AND ssl)
UNION ALL
SELECT 'roles sin superusuario/bypassrls/createrole/createdb/replication',
       NOT EXISTS (SELECT 1 FROM pg_roles
                   WHERE rolname IN ('seguria_demo_app', 'seguria_demo_migrator')
                     AND (rolsuper OR rolbypassrls OR rolcreaterole OR rolcreatedb OR rolreplication))
       AND (SELECT count(*) FROM pg_roles WHERE rolname IN ('seguria_demo_app', 'seguria_demo_migrator')) = 2
UNION ALL
SELECT 'roles SegurIA no son miembros de ningún rol', NOT EXISTS (
  SELECT 1 FROM pg_auth_members m
  WHERE m.member IN ((SELECT oid FROM app), (SELECT oid FROM mig)))
UNION ALL
SELECT 'app no es miembro del migrador (directo ni indirecto)',
       NOT pg_has_role('seguria_demo_app', 'seguria_demo_migrator', 'USAGE')
       AND NOT pg_has_role('seguria_demo_app', 'seguria_demo_migrator', 'MEMBER')
UNION ALL
-- Admite solo la membresía implícita del creador (ADMIN sin INHERIT ni SET); ver consulta 2.
SELECT 'postgres sin membresía INHERIT/SET en el migrador', NOT EXISTS (
  SELECT 1 FROM pg_auth_members m
  WHERE m.roleid = (SELECT oid FROM mig) AND m.member = to_regrole('postgres')
    AND (m.inherit_option OR m.set_option))
UNION ALL
SELECT 'esquemas propiedad del migrador',
       (SELECT count(*) FROM pg_namespace
        WHERE nspname IN ('seguria', 'seguria_meta') AND nspowner = (SELECT oid FROM mig)) = 2
UNION ALL
SELECT 'marcador con el ref esperado',
       obj_description(to_regnamespace('seguria')::oid, 'pg_namespace') = 'seguria:demo:' || :'project_ref'
UNION ALL
SELECT 'search_path de ambos roles = seguria',
       (SELECT count(*) FROM pg_db_role_setting s
        WHERE s.setrole IN ((SELECT oid FROM app), (SELECT oid FROM mig))
          AND 'search_path=seguria' = ANY (s.setconfig)) = 2
-- Privilegios efectivos de la aplicación.
UNION ALL
SELECT 'app con USAGE en seguria', has_schema_privilege('seguria_demo_app', 'seguria', 'USAGE')
UNION ALL
SELECT 'app sin acceso a seguria_meta',
       NOT has_schema_privilege('seguria_demo_app', 'seguria_meta', 'USAGE')
       AND NOT has_schema_privilege('seguria_demo_app', 'seguria_meta', 'CREATE')
UNION ALL
SELECT 'app sin CREATE en seguria ni public',
       NOT has_schema_privilege('seguria_demo_app', 'seguria', 'CREATE')
       AND NOT has_schema_privilege('seguria_demo_app', 'public', 'CREATE')
UNION ALL
SELECT 'migrador sin CREATE en public', NOT has_schema_privilege('seguria_demo_migrator', 'public', 'CREATE')
UNION ALL
SELECT 'app sin TRUNCATE/REFERENCES/TRIGGER/MAINTAIN en tablas existentes de seguria', NOT EXISTS (
  SELECT 1 FROM seguria_tables
  WHERE has_table_privilege('seguria_demo_app', t, 'TRUNCATE')
     OR has_table_privilege('seguria_demo_app', t, 'REFERENCES')
     OR has_table_privilege('seguria_demo_app', t, 'TRIGGER')
     OR has_table_privilege('seguria_demo_app', t, 'MAINTAIN'))
UNION ALL
SELECT 'app sin UPDATE (setval) en secuencias existentes de seguria', NOT EXISTS (
  SELECT 1 FROM seguria_sequences WHERE has_sequence_privilege('seguria_demo_app', s, 'UPDATE'))
-- Esquemas propios cerrados a los roles de Supabase y a PUBLIC.
UNION ALL
SELECT 'anon/authenticated/service_role sin USAGE/CREATE en esquemas propios', NOT EXISTS (
  SELECT 1 FROM pg_roles r CROSS JOIN (VALUES ('seguria'), ('seguria_meta')) AS s(n)
  WHERE r.rolname IN ('anon', 'authenticated', 'service_role')
    AND (has_schema_privilege(r.oid, s.n, 'USAGE') OR has_schema_privilege(r.oid, s.n, 'CREATE')))
UNION ALL
SELECT 'PUBLIC sin privilegios en esquemas propios', NOT EXISTS (
  SELECT 1 FROM pg_namespace n CROSS JOIN LATERAL aclexplode(n.nspacl) a
  WHERE n.nspname IN ('seguria', 'seguria_meta') AND a.grantee = 0)
-- Privilegios por defecto (pg_default_acl) para objetos FUTUROS del migrador en seguria.
UNION ALL
SELECT 'default ACL tablas: app exactamente SELECT/INSERT/UPDATE/DELETE (r,a,w,d)',
       (SELECT array_agg(DISTINCT privilege_type ORDER BY privilege_type) FROM defacl
        WHERE defaclnamespace = to_regnamespace('seguria')::oid AND defaclobjtype = 'r'
          AND grantee = (SELECT oid FROM app))
       = ARRAY['DELETE', 'INSERT', 'SELECT', 'UPDATE']::text[]
UNION ALL
SELECT 'default ACL tablas: nadie más (ni PUBLIC) recibe privilegios; sin D/x/t/m', NOT EXISTS (
  SELECT 1 FROM defacl
  WHERE defaclobjtype = 'r'
    AND ((grantee <> (SELECT oid FROM app) AND grantee <> (SELECT oid FROM mig))
      OR (grantee = (SELECT oid FROM app)
          AND privilege_type IN ('TRUNCATE', 'REFERENCES', 'TRIGGER', 'MAINTAIN'))))
UNION ALL
SELECT 'default ACL secuencias: app solo USAGE/SELECT (U,r); nadie más', NOT EXISTS (
  SELECT 1 FROM defacl
  WHERE defaclobjtype = 'S'
    AND ((grantee <> (SELECT oid FROM app) AND grantee <> (SELECT oid FROM mig))
      OR (grantee = (SELECT oid FROM app) AND privilege_type NOT IN ('USAGE', 'SELECT'))))
UNION ALL
-- Sin fila global de funciones, PUBLIC conservaría EXECUTE implícito: la fila debe existir.
SELECT 'default ACL funciones: existe y sin EXECUTE a PUBLIC',
       EXISTS (SELECT 1 FROM pg_default_acl
               WHERE defaclrole = (SELECT oid FROM mig) AND defaclnamespace = 0 AND defaclobjtype = 'f')
       AND NOT EXISTS (SELECT 1 FROM defacl
                       WHERE defaclobjtype = 'f' AND grantee = 0 AND privilege_type = 'EXECUTE')
UNION ALL
SELECT 'ninguna tabla de SegurIA quedó en public', NOT EXISTS (
  SELECT 1 FROM pg_tables WHERE schemaname = 'public'
    AND tableowner IN ('seguria_demo_migrator', 'seguria_demo_app'));

-- Consulta 2 (informativa, no falla): membresías de postgres en el migrador.
-- Esperado tras el setup: 0 filas, o 1 fila 'implícita del creador (PG16+)'.
SELECT m.grantor::regrole AS grantor,
       m.admin_option, m.inherit_option, m.set_option,
       CASE WHEN m.admin_option AND NOT m.inherit_option AND NOT m.set_option
            THEN 'implícita del creador (PG16+): aceptable'
            ELSE 'REVISAR: postgres hereda o puede SET ROLE al migrador'
       END AS diagnostico
FROM pg_auth_members m
WHERE m.roleid = to_regrole('seguria_demo_migrator') AND m.member = to_regrole('postgres');

ROLLBACK;
