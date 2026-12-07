# Tarea 1.6 · validación local y cierre

Fecha: 2026-12-06 · Rama: `Ana` · Commit evaluado: `68c4db9`

## Estado

La implementación publicada tiene CI exitoso en el último commit. La validación local
de migraciones quedó **completada** el 2026-12-06.

Antes de migrar, la identidad efectiva fue `seguria_dev`, servidor local `127.0.0.1:5432`,
usuario y `session_user` `seguria_migrator`. El status inicial mostró 6 migraciones `up`
y 4 `down`, resolviendo la inconsistencia previa de los informes:

- 6 migraciones `up`.
- 4 migraciones `down`: `auth_sessions`, `refresh_tokens`,
  `password_reset_tokens` y `organization_memberships`.

Se aplicaron mediante `npm run db:migrate`, en orden cronológico, sin modificar los
archivos históricos. El status posterior confirmó 10 migraciones `up` y cero pendientes.
No se ejecutaron seeders, rollback, `sync`, `force` ni `alter`.

La tabla `organizations` conservó 1 registro sintético preexistente. Las otras tablas
quedaron sin registros; `organization_memberships` quedó con 0 filas.

Se verificaron 10 claves primarias, 10 claves foráneas, 10 restricciones únicas, 18
restricciones CHECK y 29 índices, de los cuales 23 son únicos. El usuario
`seguria_app` conserva CRUD en las tablas y no tiene `TRUNCATE`.

Health y readiness respondieron HTTP 200 mediante `http://localhost:5173`; la landing y
las rutas `/asegurado`, `/aseguradora` y `/admin` estuvieron disponibles. La protección
de autorización se comprobó en el código final mediante `RequireAuth` y `RequireRole`;
no se creó ninguna sesión ni usuario para una comprobación autenticada.

## Operación reproducible

El procedimiento ejecutado desde `backend` fue:

```powershell
npm run db:migrate:status
npm run db:migrate
npm run db:migrate:status
```

El mecanismo carga exclusivamente la configuración local oficial y sus guardas de
identidad; no mostrar ni copiar el contenido de `.env` o `.env.migrations`. Después
deberán verificarse las diez filas `up`, la tabla `organization_memberships`, sus dos
claves foráneas, unicidad, índices, permisos y preservación de registros existentes.

## Reglas y límites

Se mantienen las reglas de `AGENTS.md` y `CLAUDE.md` para detener commit/push ante un
fallo de staging, revisar `git diff --cached` y no publicar estados incoherentes.
