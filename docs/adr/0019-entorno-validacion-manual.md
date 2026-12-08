# ADR 0019 · Entorno aislado de validación manual

- **Estado:** Aceptado; implementado para validación local
- **Fecha:** 2026-12-03

## Contexto

La validación manual del registro requiere documentos sintéticos publicados y
un backend separado de `seguria_dev` y `seguria_test`. La prueba no debe
habilitar Resend ni reutilizar credenciales de otros entornos.

## Decisión

Se define `APP_ENV=manual` manteniendo `NODE_ENV=development`. El entorno usa
`seguria_manual`, `seguria_manual_app` y `seguria_manual_migrator`, con backend
en `127.0.0.1:3001` y frontend Vite en `127.0.0.1:5174`. El servidor acepta
únicamente `EMAIL_PROVIDER=disabled`.

La configuración se carga mediante archivos separados y comandos explícitos.
Las guardas comprueban nombre de base, usuario configurado e identidad efectiva
de PostgreSQL, incluido el marcador `seguria:manual`.

> **Actualización 2026-12-07:** el ADR 0025 define la única excepción a `EMAIL_PROVIDER=disabled`,
> con activación explícita y destinatario sintético.

## Consecuencias

Se evita alterar `seguria_dev` o `seguria_test` y se mantiene separada la
credencial de migración. El privilegio `CREATE ON DATABASE` del migrador se
conserva porque Sequelize CLI crea `seguria_meta`; el riesgo residual queda
limitado al usuario sin SUPERUSER, CREATEDB, CREATEROLE, REPLICATION ni
BYPASSRLS.

La creación real de recursos y la ejecución de migraciones requieren una etapa
posterior autorizada. El mecanismo de captura manual de enlaces no forma parte
de esta decisión.

> **Actualización 2026-12-08:** la captura manual admite exactamente `http://localhost:5173` (entorno
> principal de demostración), `http://localhost:5174` y `http://127.0.0.1:5174`. El resto de
> barreras no cambia: `APP_ENV=manual`, arranque oficial, `127.0.0.1:3001`, correo deshabilitado,
> destinatarios `@example.test`, clave de operador y uso único.
