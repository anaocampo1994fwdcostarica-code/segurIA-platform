# Tarea 1.6 · Sesiones, roles y organizaciones (2026-12-06)

Rama `Ana`. Solo datos sintéticos. Sin cambios en Supabase demo ni en los entornos dev/manual.

## Alcance implementado

| Área                | Implementación                                                                                                                                                                                                                        |
| ------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Modelo de datos     | `organization_memberships` (migración `20261206000001`, reversible). Nueve migraciones históricas intactas.                                                                                                                           |
| Sesión              | `requireAuth` deja `req.auth = { userId, sessionId, role, organizationId }`, todo leído de la base en cada petición.                                                                                                                  |
| Autorización        | `requireRole` (403 `FORBIDDEN`), `requireActiveOrganization` (403 `ORGANIZATION_REQUIRED`), `requireOrganizationScope` (organización ajena → 404 `NOT_FOUND`).                                                                        |
| API                 | `GET /api/organizations/current`, `GET /api/organizations/:id`, `GET/POST /api/admin/organizations`, `PATCH /api/admin/organizations/:id`, `GET /api/admin/users?email=`, `PUT /api/admin/users/:id/access`. Documentados en OpenAPI. |
| Escalamiento        | Esquemas estrictos; `platform_admin` no asignable por API; sin cambio del propio acceso ni de otro administrador; registro público rechaza `role`.                                                                                    |
| Revocación          | Cambio efectivo de rol/organización y desactivación de organización → sesiones revocadas (`admin`) en la misma transacción.                                                                                                           |
| Privacidad          | Gestores y administradores solo ven metadatos institucionales y de cuenta; ningún endpoint expone datos privados de asegurados.                                                                                                       |
| Frontend            | `RequireRole`, `/inicio` por rol, `PrivateLayout` y portales iniciales; acceso no autorizado con enlace al portal propio.                                                                                                             |
| Fronteras de módulo | `organizations` solo usa sus modelos; roles y sesiones viven en `identity-access` (`access-assignment.service`).                                                                                                                      |

## Verificación

- Migración en `seguria_test`: `migrate` → `undo` → `migrate` sin errores.
- Backend: 55 suites / 709 pruebas (20 de integración nuevas en `authorization*.test.js` y unitarias de
  `require-role`); cobertura de líneas 95,33 %. ESLint (incluida la regla de fronteras) y Prettier sin errores.
- Frontend: 23 suites / 215 pruebas (`private-routes.test.tsx`: redirección por rol, acceso no
  autorizado en los 6 cruces de rol, portal del gestor, errores y cierre de sesión); cobertura de
  líneas 94,85 %; TypeScript y build correctos.
- `git diff --check` sin incidencias.

## Pendiente

Interfaz de administración (los endpoints ya existen), aplicación de la migración en desarrollo y en
demo, `AccessContext` (1.7) y pruebas de aislamiento integrales (1.8). Riesgos R70–R73.
