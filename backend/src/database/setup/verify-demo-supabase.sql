-- SegurIA · Verificación de SOLO LECTURA del proyecto Supabase de demostración (ADR 0020).
-- NO EJECUTADO por la tarea 2.0.2. Transacción READ ONLY terminada en ROLLBACK; no modifica nada.
--   & "C:\Program Files\PostgreSQL\17\bin\psql.exe" -v ON_ERROR_STOP=1 -v project_ref=<ref> `
--        -f src/database/setup/verify-demo-supabase.sql
-- Resultado esperado: la PRIMERA consulta muestra ok = t en todas las filas y, una vez aplicadas
-- las migraciones, también la consulta 3. Una base migrada a medias debe mostrar filas con ok = f.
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

-- Consultas 3 y 4: estado POSTERIOR a las migraciones (roles, auditoría y permisos). Se omiten si
-- seguria no tiene ninguna tabla. Solo leen el catálogo: no requieren acceso a las tablas.
SELECT EXISTS (SELECT 1 FROM pg_class c JOIN pg_namespace n ON n.oid = c.relnamespace
               WHERE n.nspname = 'seguria' AND c.relkind = 'r') AS migrado \gset
\if :migrado
WITH
  tablas AS (
    SELECT c.oid, c.relname::text AS nombre, c.relowner
    FROM pg_class c JOIN pg_namespace n ON n.oid = c.relnamespace
    WHERE n.nspname = 'seguria' AND c.relkind = 'r'
  ),
  esperadas(nombre) AS (VALUES
    ('agent_events'), ('agent_jobs'), ('agent_memories'), ('agent_results'), ('agent_runs'),
    ('ai_budget'), ('ai_citations'), ('ai_interactions'), ('ai_provider_attempts'),
    ('ai_quota_usage'), ('assistance_contacts'), ('assistance_providers'), ('audit_logs'),
    ('auth_sessions'), ('automation_runs'), ('benefit_usages'), ('catalog_items'), ('chat_conversations'), ('chat_messages'),
    ('claim_expedient_versions'), ('claim_receipts'), ('claim_requirement_evidence'), ('claim_requirements'), ('claim_tracking_documents'), ('claim_tracking_steps'),
    ('claim_trackings'), ('document_consolidations'), ('document_processing_jobs'), ('documents'), ('email_verification_tokens'),
    ('extracted_clauses'), ('insurance_products'), ('integration_logs'), ('knowledge_articles'), ('knowledge_sources'),
    ('legal_document_versions'), ('legal_documents'), ('notification_preferences'), ('notifications'),
    ('organization_memberships'), ('organizations'), ('password_reset_tokens'), ('personal_expenses'),
    ('policies'), ('policy_benefits'), ('policy_contract_clauses'), ('policy_contract_documents'), ('policy_versions'), ('privacy_requests'), ('product_terms_versions'),
    ('refresh_tokens'), ('roles'), ('user_consents'), ('user_roles'),
    ('users')
  ),
  disparadores AS (
    SELECT t.tgname::text AS nombre, t.tgenabled, t.tgtype, x.nombre AS tabla
    FROM pg_trigger t JOIN tablas x ON x.oid = t.tgrelid WHERE NOT t.tgisinternal
  ),
  disparadores_esperados(nombre) AS (VALUES
    ('users_seed_role'), ('users_role_guard'), ('users_identity_guard'), ('user_roles_sync_copy'),
    ('user_roles_guard'), ('memberships_manager_only'), ('user_roles_membership_check'), ('audit_logs_no_change'),
    ('audit_logs_no_truncate'), ('documents_open_account'), ('policies_open_account'), ('claim_trackings_open_account'),
    ('personal_expenses_open_account'), ('ai_interactions_open_account'), ('chat_conversations_open_account'), ('ai_quota_usage_open_account'),
    ('notifications_open_account'), ('notification_preferences_open_account'), ('privacy_requests_open_account'), ('user_consents_open_account'),
    ('auth_sessions_open_account'), ('password_reset_tokens_open_account'), ('organization_memberships_open_account'), ('agent_runs_open_account'), ('agent_memories_open_account'), ('agent_events_open_account'),
    ('users_admin_guard'), ('audit_logs_stamp'), ('catalog_items_guard'), ('catalog_items_no_delete')
  ),
  funciones AS (
    SELECT p.proname::text AS nombre, p.prosecdef, p.proconfig, p.proacl
    FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace WHERE n.nspname = 'seguria'
  )
SELECT 'post: están todas las tablas esperadas' AS control,
       NOT EXISTS (SELECT nombre FROM esperadas EXCEPT SELECT nombre FROM tablas) AS ok
UNION ALL
SELECT 'post: sin tablas inesperadas en seguria',
       NOT EXISTS (SELECT nombre FROM tablas EXCEPT SELECT nombre FROM esperadas)
UNION ALL
SELECT 'post: todas las tablas son del migrador',
       NOT EXISTS (SELECT 1 FROM tablas WHERE relowner <> to_regrole('seguria_demo_migrator'))
UNION ALL
SELECT 'post: app con SELECT/INSERT/UPDATE/DELETE en las demás tablas', NOT EXISTS (
  SELECT 1 FROM tablas t CROSS JOIN (VALUES ('SELECT'), ('INSERT'), ('UPDATE'), ('DELETE')) p(priv)
  WHERE t.nombre NOT IN ('audit_logs', 'integration_logs', 'roles')
    AND NOT has_table_privilege('seguria_demo_app', t.oid, p.priv))
UNION ALL
SELECT 'post: evidencia de integraciones sin UPDATE/TRUNCATE', COALESCE((
  SELECT has_table_privilege('seguria_demo_app', oid, 'SELECT')
     AND has_table_privilege('seguria_demo_app', oid, 'INSERT')
     AND NOT has_table_privilege('seguria_demo_app', oid, 'UPDATE')
     AND NOT has_table_privilege('seguria_demo_app', oid, 'TRUNCATE')
  FROM tablas WHERE nombre = 'integration_logs'), false)
UNION ALL
SELECT 'post: auditoría de solo inserción (sin UPDATE/DELETE/TRUNCATE)', COALESCE((
  SELECT has_table_privilege('seguria_demo_app', oid, 'SELECT')
     AND has_table_privilege('seguria_demo_app', oid, 'INSERT')
     AND NOT has_table_privilege('seguria_demo_app', oid, 'UPDATE')
     AND NOT has_table_privilege('seguria_demo_app', oid, 'DELETE')
     AND NOT has_table_privilege('seguria_demo_app', oid, 'TRUNCATE')
  FROM tablas WHERE nombre = 'audit_logs'), false)
UNION ALL
SELECT 'post: catálogo de roles de solo lectura', COALESCE((
  SELECT has_table_privilege('seguria_demo_app', oid, 'SELECT')
     AND NOT has_table_privilege('seguria_demo_app', oid, 'INSERT')
     AND NOT has_table_privilege('seguria_demo_app', oid, 'UPDATE')
     AND NOT has_table_privilege('seguria_demo_app', oid, 'DELETE')
     AND NOT has_table_privilege('seguria_demo_app', oid, 'TRUNCATE')
  FROM tablas WHERE nombre = 'roles'), false)
UNION ALL
SELECT 'post: anon/authenticated/service_role sin privilegios en las tablas', NOT EXISTS (
  SELECT 1 FROM tablas t
  CROSS JOIN pg_roles r
  CROSS JOIN (VALUES ('SELECT'), ('INSERT'), ('UPDATE'), ('DELETE'), ('TRUNCATE')) p(priv)
  WHERE r.rolname IN ('anon', 'authenticated', 'service_role') AND has_table_privilege(r.oid, t.oid, p.priv))
UNION ALL
SELECT 'post: disparadores de protección presentes y activos', NOT EXISTS (
  SELECT nombre FROM disparadores_esperados
  EXCEPT SELECT nombre FROM disparadores WHERE tgenabled = 'O')
UNION ALL
-- Bits de pg_trigger.tgtype: 4 = INSERT, 8 = DELETE, 16 = UPDATE.
SELECT 'post: R107 guarda de user_roles cubre INSERT, UPDATE y DELETE', COALESCE((
  SELECT (tgtype & 28) = 28 FROM disparadores WHERE nombre = 'user_roles_guard'), false)
UNION ALL
SELECT 'post: funciones que consultan tablas fijan search_path = seguria, pg_temp', NOT EXISTS (
  SELECT 1 FROM funciones
  WHERE nombre <> 'audit_logs_immutable'
    AND NOT COALESCE('search_path=seguria, pg_temp' = ANY (proconfig), false))
UNION ALL
SELECT 'post: sin funciones SECURITY DEFINER', NOT EXISTS (SELECT 1 FROM funciones WHERE prosecdef)
UNION ALL
SELECT 'post: funciones sin EXECUTE para PUBLIC', NOT EXISTS (
  SELECT 1 FROM funciones f
  WHERE f.proacl IS NULL OR EXISTS (SELECT 1 FROM aclexplode(f.proacl) a WHERE a.grantee = 0))
UNION ALL
SELECT 'post: asignación única y coherente de rol',
       (SELECT count(*) FROM pg_constraint k JOIN tablas t ON t.oid = k.conrelid
        WHERE (k.conname = 'user_roles_one_effective_uk' AND k.contype = 'u')
           OR (k.conname = 'users_effective_role_fk' AND k.contype = 'f' AND k.condeferred)) = 2
UNION ALL
SELECT 'post: la cola admite pendientes de autorización de IA real', COALESCE((
  SELECT pg_get_constraintdef(k.oid) LIKE '%AWAITING_AUTHORIZATION%'
  FROM pg_constraint k JOIN tablas t ON t.oid = k.conrelid
  WHERE k.conname = 'agent_jobs_skip_ck'), false)
UNION ALL
SELECT 'post: productos con categoría de catálogo', EXISTS (
  SELECT 1 FROM pg_attribute a JOIN tablas t ON t.oid = a.attrelid
  WHERE t.nombre = 'insurance_products' AND a.attname = 'category_item_id' AND NOT a.attisdropped);

-- Consulta 4 (informativa): en Supabase, TEMPORARY suele heredarse de PUBLIC y no se modifica aquí;
-- la mitigación es el search_path fijado de las funciones, comprobado en la consulta 3.
SELECT has_database_privilege('seguria_demo_app', current_database(), 'TEMPORARY') AS app_con_temporary;
\else
  \echo 'Sin migraciones: se omiten los controles posteriores (consultas 3 y 4).'
\endif

ROLLBACK;
