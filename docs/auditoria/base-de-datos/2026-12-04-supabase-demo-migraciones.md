# Supabase demo · migraciones remotas (2026-12-04)

Rama `Ana`, solo entorno demo. Sin secretos. Sin seeders ni datos personales.

## Causa
`sequelize-cli` (`core/migrator.js`, `getMigrator`) ejecuta `sequelize.createSchema('seguria_meta')` siempre que
`migrationStorageTableSchema` ≠ `public` → `CREATE SCHEMA IF NOT EXISTS`. PostgreSQL comprueba `CREATE` sobre la
base antes de la existencia del esquema → `permission denied for database postgres` para el migrador.
Crear `SequelizeMeta` antes no lo evita (llamada previa e incondicional).

## Solución
`backend/src/config/demo-migration-preload.js` (`node -r`, solo en el hijo del runner demo): `createSchema`
pasa a verificar de solo lectura existencia + `USAGE`/`CREATE` del rol. Runner: `-r` + `SEGURIA_DEMO_MIGRATION_CHILD=1`.
Intactos: identidad, TLS, lista blanca, `--confirm` en undo, migraciones históricas, otros entornos.

## Pruebas
`tests/unit/demo-migration.test.js` (47) con regresiones: sin `CREATE SCHEMA`, esquema ausente/sin privilegios,
SQL de solo lectura, parche sobre el Sequelize real y argumentos del hijo. Suite unit: 44 suites / 591 pruebas OK; ESLint OK.

## Resultado remoto
- `migrate:status` previo: identidad correcta, 9 migraciones `down`. `migrate`: 9 `migrated`; estado final: 9 `up`.
- `seguria`: 9 tablas (auth_sessions, email_verification_tokens, legal_document_versions, legal_documents,
  organizations, password_reset_tokens, refresh_tokens, user_consents, users); `public`: 0. `seguria_meta`: 1 (`SequelizeMeta`, 9 filas).
- Restricciones en `seguria`: 9 PK, 8 FK, 9 UNIQUE, 18 CHECK. Índices: 26 (21 únicos). Todas las tablas son del migrador.
- Migrador: sin `CREATE` sobre la base. App: sin `CREATE` sobre la base, `USAGE` sin `CREATE` en `seguria`,
  sin `USAGE` en `seguria_meta` (lectura de `SequelizeMeta` → `42501`), solo `SELECT/INSERT/UPDATE/DELETE`
  en las 9 tablas (0 con `TRUNCATE/REFERENCES/TRIGGER`).
- Backend demo (loopback, puerto 3100, `.env.demo`): arranque con verificación de identidad OK; `/api/health` 200,
  `/api/ready` 200 `database: ok`. Proceso detenido y puerto cerrado.

## Limitaciones
`migrate:undo` no probado; `public` conserva `USAGE` para la app (sin `CREATE`, sin tablas); rewrites Vercel → Render,
`TRUST_PROXY` y despliegue en Render siguen pendientes.
