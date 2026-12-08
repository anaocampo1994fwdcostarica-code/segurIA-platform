# ADR 0020 · Infraestructura remota de demostración (Supabase)

- **Estado:** Aceptado para preparación local (tarea 2.0.2 + fundamentos de 2.0.4). La responsable creó y endureció el proyecto en el Dashboard (ver abajo); **ninguna conexión, rol, esquema ni migración se ha creado ni validado en remoto.**
- **Fecha:** 2026-12-04
- **Complementa:** ADR 0005 (PostgreSQL + Sequelize), ADR 0010 (sesión JWT/refresh/CSRF), ADR 0014 (usuarios y credenciales), ADR 0016 (barreras de entorno), ADR 0019 (entorno manual).

## Contexto

La demostración académica necesita una base PostgreSQL accesible desde el backend en Render y el
frontend en Vercel. El backend solo admitía hosts loopback, sin TLS, con un marcador de identidad
(`COMMENT ON DATABASE`) que no sirve en Supabase (la base es `postgres`, compartida con objetos de
la plataforma) y con `TRUST_PROXY` booleano (`true` confía en cualquier `X-Forwarded-For`).

## Decisión

| Tema          | Decisión                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                    |
| ------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Proveedor     | Supabase plan Free, instancia Nano, organización `SegurIA`, proyecto `seguria-platform`, **PostgreSQL 17.12** (comprobado por la responsable con `SELECT version();`), región **West US (Oregon) — us-west-2** (pooler `aws-<n>-us-west-2.pooler.supabase.com`). Sin GitHub conectado.                                                                                                                                                                                                                                                                                                                                                                      |
| Conexión      | **Session pooler** (Supavisor, IPv4, puerto 5432, usuario `<rol>.<ref>`). La conexión directa `db.<ref>.supabase.co` es solo IPv6 en Free y Render no garantiza IPv6 saliente: se admite en la configuración, pero no es la opción prevista. El transaction pooler (6543) se rechaza para migraciones.                                                                                                                                                                                                                                                                                                                                                      |
| TLS           | `DB_SSL_MODE=verify-full` obligatorio en demo: CA de Supabase (`DB_SSL_CA_FILE` o `DB_SSL_CA_PEM`, validada como PEM; la CA `Supabase Root 2021 CA` se guarda fuera de Git y OneDrive en `%LOCALAPPDATA%SegurIAcertssupabase-prod-ca-2021.crt`), `rejectUnauthorized: true`, `servername = DB_HOST`. No existe ningún modo que desactive la verificación. Local: `disable` (sin cambios).                                                                                                                                                                                                                                                                   |
| Autenticación | Propia (ADR 0010). **No** se usa Supabase Auth ni sus claves `anon`/`service_role` en el backend.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                           |
| Data API      | **Deshabilitada** en el Dashboard; el esquema `seguria` nunca se expone. Además se revocan `anon`, `authenticated`, `service_role` y `PUBLIC` sobre los esquemas propios.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                   |
| Esquema       | Objetos de la app en el esquema propio **`seguria`**; control de migraciones en **`seguria_meta`**. Las 9 migraciones históricas **no se editan**: se resuelve con `ALTER ROLE … SET search_path = seguria` en ambos roles.                                                                                                                                                                                                                                                                                                                                                                                                                                 |
| Roles         | `seguria_demo_migrator` (dueño de `seguria` y `seguria_meta`, sin CREATE en `public`) y `seguria_demo_app` (USAGE en `seguria`, solo SELECT/INSERT/UPDATE/DELETE; sin TRUNCATE, REFERENCES, TRIGGER ni acceso a `seguria_meta`). Ambos `NOSUPERUSER NOBYPASSRLS NOCREATEDB NOCREATEROLE NOINHERIT`. El servidor nunca recibe `DB_MIGRATOR_*`; el migrador nunca recibe `DB_APP_*` ni secretos de firma. Contraseñas remotas (solo demo): 32-128 caracteres Base64URL con aspecto aleatorio (formato del comando CSPRNG: 32 bytes → 43 caracteres), distintas entre app y migrador; los errores nunca muestran el valor. Las contraseñas locales no cambian. |
| Identidad     | Marcador `seguria:demo:<ref>` en `COMMENT ON SCHEMA seguria`, leído con `obj_description` (catálogo legible sin privilegios adicionales y sin acceso a `seguria_meta`). Se descartó una función/tabla en un esquema `seguria_identity`: añade objetos y GRANTs sin aportar seguridad. Se verifican `current_database()='postgres'`, `current_user`, `session_user`, `current_schema()='seguria'` y el marcador. El proyecto se valida tres veces: ref en `SUPABASE_PROJECT_REF`, ref en host/usuario y ref en el marcador (el hostname del pooler es compartido entre proyectos).                                                                           |
| Arranque      | Con `APP_ENV=demo`, `index.js` verifica la identidad efectiva **antes** de escuchar; cualquier fallo cierra el proceso.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                     |
| Migraciones   | Solo `npm run db:demo:migrate`, `db:demo:migrate:status` y `db:demo:migrate:undo -- --confirm=<ref>`. Sin seeders demo, sin `undo:all`. `database.js` (CLI genérico) y `database.test.js` solo admiten hosts loopback y rechazan `APP_ENV=demo`; el seeder sintético también.                                                                                                                                                                                                                                                                                                                                                                               |
| Proxies       | `TRUST_PROXY`: `false` (predeterminado) \| entero 0–3 \| lista IP/CIDR. Nunca `true` hacia Express: el valor `'true'` (cualquier combinación de mayúsculas, con espacios) es ambiguo y se **rechaza en todos los entornos**. Prefijos `/0` también se rechazan. No se fija aún valor para Render/Vercel: se mantiene `false` hasta medir la topología real (Render añade al menos un proxy; si Vercel reescribe hacia Render, otro).                                                                                                                                                                                                                        |
| Mismo origen  | Hipótesis: frontend en Vercel con rewrites `/api/*` → Render para mantener cookies `SameSite` y CSRF de mismo origen. **Pendiente de verificar**: no se afirma que los rewrites preserven `Set-Cookie`, `Origin` ni las cabeceras que usa CSRF. SameSite/CORS/CSRF no se debilitan.                                                                                                                                                                                                                                                                                                                                                                         |

## Implementado frente a pendiente

**Implementado y probado localmente (pruebas unitarias con dobles, sin red):** validación demo de
`env.js` (NODE_ENV, COOKIE_SECURE, https/CORS, captura manual, TLS/CA, host/usuario/ref, pool ≤ 10,
secretos), rechazo de hosts remotos y Supabase fuera de demo, TLS en `connection.js` y en el CLI
demo, identidad demo, runner con lista blanca, guardas de `database.js`/`database.test.js`/seeder,
política `TRUST_PROXY`, SQL de setup y verificación (solo texto), plantillas `.env.demo*.example`.

**Pendiente de validación remota (no se conectó a Supabase):**

1. Que Supavisor en session mode aplique `ALTER ROLE … SET search_path` y devuelva `session_user` = rol sin sufijo.
2. Que la CA descargada del Dashboard valide el certificado del **pooler** con `servername` = host del pooler.
3. Que `sequelize-cli`/`queryInterface` creen todo en `seguria`: algunas operaciones de Sequelize (p. ej. `describeTable`) usan `public` por omisión cuando no reciben esquema; las 9 migraciones actuales deben comprobarse con `verify-demo-supabase.sql` ("ninguna tabla de SegurIA quedó en public") y un `migrate:undo` de prueba. Alternativa documentada si falla: mantener las tablas en `public` con Data API off y revocación explícita de `anon`/`authenticated`, que exigiría un nuevo ADR.
4. Que `postgres` de Supabase (CREATEROLE, no superusuario) pueda `GRANT seguria_demo_migrator TO postgres`/`REVOKE` en PG17 y crear esquemas con `AUTHORIZATION`. En PG16+ el creador conserva una membresía implícita con ADMIN OPTION (sin INHERIT ni SET): `verify-demo-supabase.sql` la reporta como aceptable en lugar de fallar; cualquier membresía con INHERIT o SET es un fallo.
5. Que el tramo cliente → pooler negocie TLS verificado con la CA descargada (comprobación real pendiente; la CA ya pasa el validador PEM local).
6. Topología real de proxies (Vercel → Render) y comportamiento de cookies/CSRF a través de rewrites.

El procedimiento operativo está en `docs/despliegue/supabase-demo.md`.

## Enmienda 2026-12-04 · Migraciones sin `CREATE` sobre la base

**Problema (causa confirmada en el código instalado):** `sequelize-cli/lib/core/migrator.js` (`getMigrator`) llama
siempre a `sequelize.createSchema(migrationStorageTableSchema)` si el esquema no es `public`; Sequelize emite
`CREATE SCHEMA IF NOT EXISTS`. PostgreSQL exige `CREATE` sobre la **base** antes de comprobar si el esquema existe,
de modo que el migrador (mínimo privilegio) recibía `permission denied for database postgres`. Crear `SequelizeMeta`
antes no lo evita: la llamada es previa e incondicional.

**Decisión:** `src/config/demo-migration-preload.js`, cargado con `node -r` solo en el proceso hijo de
`run-demo-migration.js`, sustituye `createSchema` por una verificación de solo lectura (el esquema existe y el rol
tiene `USAGE` y `CREATE` sobre él); nunca emite DDL. Los esquemas siguen provisionados por el setup administrativo.
No se concede `CREATE ON DATABASE` (ni temporal), no se toca `node_modules`, ni otros entornos, ni las migraciones.
`SequelizeMeta` permanece en `seguria_meta`, inaccesible para la app. Pruebas de regresión en
`tests/unit/demo-migration.test.js`.

**Validación remota:** ver `docs/auditoria/base-de-datos/2026-12-04-supabase-demo-migraciones.md`. Quedan
confirmados los puntos 1, 2 y 5 de "Pendiente" (pooler, TLS `verify-full`, `search_path`) y, del 3, que las nueve
tablas quedaron en `seguria` y ninguna en `public`; no se ha probado aún un `migrate:undo`.

### Dependencia controlada del preload (cierre 2026-12-04)

- **Lista blanca:** `installProvisionedSchemaGuard` solo acepta `seguria_meta`; cualquier otro valor (`public`,
  `seguria`, esquemas arbitrarios, no cadenas) se rechaza **antes** de consultar la base. Sigue verificando
  existencia y `USAGE`/`CREATE`, siempre en solo lectura.
- **Versiones soportadas:** Sequelize 6.37.8, sequelize-cli 6.6.5 y Umzug 2.3.0 (transitiva de sequelize-cli).
  `sequelize` y `sequelize-cli` se fijan exactas en `package.json`/`package-lock.json`; Umzug queda fijada por el lockfile.
- **Contrato del que depende:** `sequelize-cli/lib/core/migrator.js` (`getMigrator`) llama a
  `sequelize.createSchema(migrationStorageTableSchema)` si el esquema no es `public`, y `Sequelize.prototype.createSchema`
  es el punto de sustitución. `demo-migration-contract.test.js` ejecuta el CLI real con un `pg` simulado: con precarga no
  se emite `CREATE SCHEMA`; sin ella sí (control negativo). **Actualizar estas dependencias exige repetir esa validación.**
- **Hipótesis (no causa confirmada):** el rechazo temporal de login tras `ALTER ROLE ... PASSWORD` podría deberse a una
  caché de autenticación del pooler; se mitiga con un reintento acotado.
- **Alcance no validado / aceptado:** `migrate:undo` remoto no ejecutado; `TRUST_PROXY` y rewrites Vercel → Render
  pendientes de la fase de despliegue; `USAGE` residual de la app sobre `public` aceptado (permiso gestionado por
  Supabase, sin `CREATE` ni tablas); el entorno demo usa exclusivamente datos sintéticos.

## Riesgos (ver registro de riesgos R60–R69)

- El plan Free **pausa** el proyecto tras inactividad prolongada y **no ofrece copias de seguridad descargables/PITR**: la base demo es desechable y solo contiene datos sintéticos.
- Conexión directa solo IPv6; Render sin IPv6 saliente garantizado → se usa el pooler.
- Render Free no tiene IP de salida fija: no puede restringirse por IP en Supabase (Network Restrictions); la defensa es TLS verificado + credenciales fuertes + roles mínimos.
- Límite de conexiones del pooler en Free → `DB_POOL_MAX` ≤ 10 en demo.

## Consecuencias

El comportamiento local no cambia (mismos valores por defecto; `DB_SSL_MODE=disable`; el
`TRUST_PROXY` local es `false`). Cualquier valor remoto fuera de `APP_ENV=demo` impide arrancar.
Desplegar (tarea 1.6 y siguientes) sigue requiriendo autorización explícita.
