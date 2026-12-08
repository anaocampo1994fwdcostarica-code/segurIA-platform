# Evidencia · Tarea 1.7 — AccessContext y privacidad (2026-12-07)

Rama `Ana`. Datos exclusivamente sintéticos. Documentos legales: borradores preliminares.

## Controles implementados

| Control | Ubicación |
|---|---|
| `AccessContext` inmutable desde `req.auth` (sin consultas extra), denegación por defecto, `404` ante lo ajeno, alcance por dueño/organización, umbral de agregados ≥ 5 | `backend/src/shared/access/access-context.js` |
| Tabla `privacy_requests` (CHECK de tipo y estado, FK RESTRICT, una solicitud abierta por tipo) | `backend/src/database/migrations/20261207000001-create-privacy-requests.js` |
| Centro de Privacidad: consulta, rectificación del nombre, exportación JSON, consentimiento específico append-only, solicitudes y cancelación | `backend/src/modules/identity-access/privacy.*` |
| Bandeja administrativa solo con metadatos y transiciones `received→in_review/rejected`, `in_review→completed/rejected` (registra `handled_by_user_id`) | `/api/admin/privacy-requests` |
| Interfaz `/asegurado/privacidad` | `frontend/src/pages/private/PrivacyCenterPage.tsx` |

Minimización: respuestas con listas de campos explícitas; sin contraseñas, hashes, tokens
ni texto libre; la bandeja administrativa no incluye nombre ni correo; `Cache-Control: no-store`.

## Controles verificados (pruebas automatizadas)

- `tests/unit/access-context.test.js`: construcción confiable, manipulación del contexto,
  denegación por defecto, propiedad, aislamiento entre organizaciones, restricciones por rol,
  administrador sin lectura universal, agregados.
- `tests/integration/privacy.test.js`: titular tomado del contexto (parámetros ignorados o
  rechazados), IDOR → `404`, gestor y administrador → `403` en el Centro de Privacidad,
  consentimiento append-only e idempotente, duplicados abiertos → `409`, una solicitud de
  eliminación no borra la cuenta, transiciones válidas y trazabilidad.
- Frontend: `privacy-center.test.tsx` y `privacyService.test.ts`.
- Migración: subida, revertida y reaplicada en `seguria_test`; aplicada en `seguria_dev`
  (11 aplicadas, 0 pendientes). Supabase demo y entorno manual sin cambios.

## Obligaciones legales pendientes (no declaradas como cumplidas)

Plazos de respuesta, procedimiento de verificación de identidad, conservación y ejecución de
eliminaciones, rectificación del correo y responsable del tratamiento: requieren validación
jurídica (Ley 8968 y su reglamento). Las pruebas de aislamiento integrales corresponden a 1.8.
