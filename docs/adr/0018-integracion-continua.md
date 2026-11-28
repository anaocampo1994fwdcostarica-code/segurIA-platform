# ADR 0018 · Integración continua con GitHub Actions

## Estado

Aceptado para implementación en la tarea 0.8; ejecución remota pendiente.

## Decisión

Usar un workflow único con trabajos independientes para backend unitario,
backend de integración y frontend. Cada trabajo usa Node.js 24.x, `npm ci` y
su lockfile. La integración usa un servicio PostgreSQL 17 efímero con roles
separados y datos sintéticos.

## Seguridad

El workflow tiene permisos `contents: read`, no usa secretos de producción,
no invoca IA ni proveedores externos, no modifica `main` y no utiliza
`pull_request_target`. Las credenciales PostgreSQL son temporales del job.

## Consecuencias

La CI detecta errores de calidad, pruebas, cobertura, tipado y build antes de
integrar cambios. Los jobs son reproducibles y no dependen de la PostgreSQL
local. La fijación SHA de acciones queda como pendiente de verificación remota;
no se inventan hashes. La CI no equivale a despliegue ni valida producción.
