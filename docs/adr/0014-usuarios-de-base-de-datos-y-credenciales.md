# ADR 0014 · Usuarios de base de datos y separación de credenciales

- Estado: Aceptado · Fecha: 2026-11-27 · Responsable: Ana María Ocampo Esquivel
- Complementa: ADR 0005 (PostgreSQL + Sequelize)

## Contexto

El doc FWD 06 §13 exige un usuario de base de datos de la aplicación con permisos mínimos y un usuario distinto para migraciones. Durante la tarea 0.5 se detectó que, si ambas credenciales viven en el mismo `.env`, el proceso del servidor recibe también la del migrador aunque no la use.

## Decisión

### Usuarios de PostgreSQL

| Usuario | Uso | Permisos |
|---|---|---|
| `postgres` | Solo configuración administrativa inicial (`setup-local.sql`) | Superusuario. **Nunca** lo usa el backend |
| `seguria_migrator` | sequelize-cli (migraciones y seeders) | Dueño de `seguria_dev`, del esquema `public` y de `seguria_meta`. Sin SUPERUSER, CREATEDB ni CREATEROLE |
| `seguria_app` | Servidor Express | `CONNECT` a la base, `USAGE` en `public`, `SELECT/INSERT/UPDATE/DELETE` en tablas (privilegios predeterminados). Sin `TRUNCATE`, DDL ni acceso a `seguria_meta` |

- Las tablas de control de sequelize-cli (`SequelizeMeta`, `SequelizeData`) viven en el esquema **`seguria_meta`**, al que `seguria_app` no tiene acceso.
- Los privilegios predeterminados (`ALTER DEFAULT PRIVILEGES`) garantizan que toda tabla futura creada por el migrador otorgue a la aplicación solo operaciones de datos.

### Separación de credenciales

| Archivo (no versionado) | Lo carga | Contenido |
|---|---|---|
| `backend/.env` | Servidor (`node --env-file`) y sequelize-cli | Variables de la app, conexión común y `DB_APP_*` |
| `backend/.env.migrations` | **Solo** sequelize-cli (`src/config/database.js`) | `DB_MIGRATOR_USER`, `DB_MIGRATOR_PASSWORD` |

- `src/config/env.js` **impide que el servidor arranque** si recibe `DB_MIGRATOR_USER` o `DB_MIGRATOR_PASSWORD`.
- Plantillas sin valores: `.env.example` y `.env.migrations.example`.
- Las contraseñas se crean con `\password` (interactivo); no aparecen en scripts, comandos ni historial.

## Limitaciones

La separación de archivos **reduce la exposición** de la credencial del migrador (el proceso del servidor no la recibe), pero **no constituye un aislamiento completo a nivel del sistema operativo**: ambos archivos están en la misma carpeta y son legibles por el mismo usuario de Windows. En staging y producción las credenciales deben configurarse en la plataforma de despliegue, y el migrador solo debe estar disponible para el proceso de despliegue.

## Consecuencias

## Addendum de pruebas (tarea 0.7)

El entorno de pruebas usa `seguria_test`, propiedad de `postgres`, con
`seguria_test_migrator` para migraciones y `seguria_test_app` para la aplicación.
La base conserva el marcador `seguria:test`. El migrador tiene `CREATE` sobre
la base para permitir el comportamiento de sequelize-cli; este privilegio también
puede permitir crear publicaciones e instalar extensiones de confianza cuando
corresponda, por lo que no se describe como limitado a esquemas.

`seguria_meta` queda reservado al migrador. Las barreras validan la identidad
efectiva mediante `current_database()`, `current_user`, `session_user` y el
marcador antes de migrar, sembrar o limpiar. La recuperación se realiza con
`setup-test-recovery.sql` bajo comprobaciones fail-closed.

Invocar `sequelize-cli` directamente con `--url` puede evitar la configuración
protegida; esa práctica está prohibida en el proyecto.

+ Un compromiso del servidor no entrega permisos de estructura sobre la base de datos.
+ La aplicación no puede alterar el historial de migraciones.
− Dos archivos de entorno que mantener en local.
