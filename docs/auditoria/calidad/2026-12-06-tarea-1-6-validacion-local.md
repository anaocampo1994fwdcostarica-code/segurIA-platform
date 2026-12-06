# Tarea 1.6 · validación local y cierre

Fecha: 2026-12-06 · Rama: `Ana` · Commit evaluado: `68c4db9`

## Estado

La implementación publicada tiene CI exitoso en el último commit. La validación local
queda **pendiente de migración**, porque `seguria_dev` no está en el estado requerido:

- 5 migraciones `up`.
- 5 migraciones `down`, incluidas `auth_sessions`, `refresh_tokens`,
  `password_reset_tokens` y `organization_memberships`.

Por tanto, no se ejecutó ninguna migración. Aplicar solo la migración de membresías
rompería el orden oficial y no cumpliría la condición de tener las nueve anteriores
aplicadas. Tampoco se ejecutaron seeders, rollback, `sync`, `force` ni `alter`.

## Operación pendiente

Con autorización específica para completar primero las nueve migraciones faltantes,
ejecutar desde `backend`:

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

Se reforzaron en `AGENTS.md` y `CLAUDE.md` las reglas de detener commit/push ante un
fallo de staging, revisar `git diff --cached` y no publicar estados incoherentes.
