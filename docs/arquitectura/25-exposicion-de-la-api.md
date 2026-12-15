# 25 · Exposición de la API por entorno

Fecha: 2026-12-08; actualizado el 2026-12-09 por el ADR 0034 (rutas de agentes reubicadas). Fuente: las rutas **realmente registradas** en Express, comparadas con
`backend/tests/support/endpoint-matrix.js`; una ruta o un manejador montado nuevo, sin clasificar, hace fallar las pruebas.
Ocultar una URL no cuenta como control: cada clase tiene una barrera verificada.

## 1. Resumen

| Clase | Rutas | Barrera |
| --- | --- | --- |
| Pública | 9 | validación, límites de tasa y respuestas sin enumeración |
| Documentación | 1 (más la interfaz `/api/docs/`) | no se registra en demo ni producción |
| Cookie de sesión | 3 | cookie HttpOnly; `refresh` y `logout` exigen además origen y CSRF; `csrf` es quien emite ese token |
| Cualquier rol | 4 | JWT y sesión viva en la base |
| Restringida por rol | 96 | JWT, rol leído de la base y propiedad del recurso |
| Interna n8n | 3 | HMAC con marca de tiempo, anti-repetición, sin cuerpo |
| Webhook de correo | 1 | firma del proveedor y límite propio |
| Captura manual | 2 (`/__manual/capture/*`) | solo entorno manual |

## 2. Matriz por entorno

«Sí» = registrada y protegida como indica su clase.

| Grupo | development | test | manual | demo | production |
| --- | --- | --- | --- | --- | --- |
| Públicas de autenticación, legales, health y ready | Sí | Sí | Sí | Sí | Sí |
| Autenticadas y por rol | Sí | Sí | Sí | Sí | Sí |
| Trabajos automáticos de agentes (`AGENT_JOBS_ENABLED`) | Sí (por defecto) | Sí (por defecto) | Sí (por defecto) | **No** (por defecto `false`) | **No** (por defecto `false`) |
| Rutas que invocan IA (6) y trabajos automáticos | apagada, simulada o real si se configuran clave y presupuesto | simulada (forzada en las pruebas) | apagada, simulada o real si se configura (hoy simulada) | apagada salvo ADR 0030 | apagada (el arranque rechaza otra cosa) |
| Swagger y OpenAPI | Sí | Sí | Sí (solo loopback) | **No** | **No** |
| `/__manual/capture/*` | No | No | solo con activación explícita | **No** (el arranque la rechaza) | **No** (el arranque la rechaza) |
| `/api/internal/*` | solo con `AUTOMATION_HMAC_SECRET`; sin él, 404 | igual | igual | igual | igual |
| `/api/webhooks/resend` | solo con `RESEND_WEBHOOK_SECRET` (no activado) | igual | igual | igual | igual |
| Depuración, métricas, archivos estáticos | No existen | No existen | No existen | No existen | No existen |

## 3. Controles de las rutas públicas

| Ruta | Límite (por 15 min) | Contra enumeración |
| --- | --- | --- |
| `POST /api/auth/register` | 5 por IP | respuesta 202 genérica |
| `POST /api/auth/verify-email` | 10 por IP | token de un solo uso |
| `POST /api/auth/resend-verification` | 3 por IP | respuesta 202 genérica |
| `POST /api/auth/login` | 30 por IP, 10 fallos por IP, 5 fallos por cuenta | mismo error exista o no |
| `POST /api/auth/forgot-password` | 3 por IP | respuesta 202 genérica |
| `POST /api/auth/reset-password` | 10 por IP | token de un solo uso |
| `GET /api/legal-documents/registration` | límite global | solo textos publicados |
| `GET /api/health` | sin límite | `{status}` |
| `GET /api/ready` | sin límite; comprobación compartida | `{status, database}`, sin host ni errores |

## 4. IA, memoria y herramientas

- Toda ruta de `/api/ai` y de resultados de agentes (`…/insights`, `/api/documents/insights`, `/api/finance/insights`) exige sesión y rol asegurado; lo ajeno responde 404. Gestor y administrador reciben 403.
- Los agentes **no** tienen ruta propia: `GET /api/ai/agents` y los `POST /api/ai/<agente>` se retiraron (ADR 0034). Un agente se activa por un evento de negocio; las lecturas `GET …/insights` nunca llaman al modelo ni encolan.
- Las seis rutas con `model: true` (mensaje del Asistente, análisis de póliza, `insights/refresh` de póliza y de trámite, `cost-estimate`, `POST /api/finance/insights`) exigen además consentimiento vigente y el límite de consumo. Los trabajos automáticos revalidan el consentimiento al encolar y al ejecutar; el evento de negocio se registra en `agent_events` dentro de la transacción del servicio de dominio (ADR 0034), de modo que no se pierde si el proceso cierra antes de encolar.
- `GET /api/admin/ai-engine` es solo del administrador y devuelve agregados sin contenido, conversaciones, memoria ni prompts.
- Consultar y borrar memoria, conversaciones e historial **no** exige consentimiento, a propósito:
  quien lo revoca conserva su derecho de acceso y supresión.
- Las herramientas del motor son funciones internas: ninguna tiene ruta.

## 5. Evidencia

| Comprobación | Prueba |
| --- | --- |
| Inventario completo, sin autenticación, límites, entornos, captura, documentación, health | `tests/unit/api-exposure.test.js` |
| Rol incorrecto en cada ruta, routers institucionales aislados, consentimiento, enumeración; acceso cruzado en IA, póliza y documento; campos sensibles en las lecturas sin parámetros y en los detalles principales | `tests/integration/api-exposure.test.js` |
| HMAC, repetición y entradas de n8n; firma del webhook; captura manual | pruebas de automatización y de captura existentes |
| Secretos en el historial | revisión local de solo lectura (2026-12-08): 1843 blobs de texto sin claves de proveedor, tokens, claves privadas, URL con contraseña ni archivos `.env` reales; no sustituye a un escáner especializado |

## 6. Hallazgos

| Hallazgo | Estado |
| --- | --- |
| Auditoría e integraciones devolvían la fila completa (sin campos sensibles hoy) | **Corregido**: lista explícita de campos |
| La documentación dependía solo de `NODE_ENV`: `APP_ENV=production` con `NODE_ENV=development` la habría expuesto | **Corregido** |
| Tiempos de `forgot-password`, `resend-verification` y `login` no medidos como canal de enumeración | Abierto (R129) |
| Límites de tasa en memoria, válidos para una instancia | Abierto (R121) |
| El webhook admite reenviar un evento firmado dentro de 5 minutos | Abierto, bajo; no activado (R129) |

No se probó contra un entorno desplegado.

## 7. Inventario

Generado a partir de `backend/tests/support/endpoint-matrix.js` (117 rutas; las dos de captura manual no están en la matriz).

| Método | Ruta | Acceso | Nota |
| --- | --- | --- | --- |
| GET | `/api/account/profile` | cualquier rol autenticado |  |
| PATCH | `/api/account/profile` | cualquier rol autenticado |  |
| GET | `/api/admin/ai-engine` | administrador | agregados sin contenido |
| GET | `/api/admin/audit-logs` | administrador |  |
| GET | `/api/admin/automation-runs` | administrador |  |
| GET | `/api/admin/dashboard` | administrador |  |
| GET | `/api/admin/integrations` | administrador |  |
| GET | `/api/admin/integrations/events` | administrador |  |
| GET | `/api/admin/knowledge` | administrador |  |
| POST | `/api/admin/knowledge` | administrador |  |
| POST | `/api/admin/knowledge/:articleId/publish` | administrador |  |
| GET | `/api/admin/organizations` | administrador |  |
| POST | `/api/admin/organizations` | administrador |  |
| PATCH | `/api/admin/organizations/:organizationId` | administrador |  |
| GET | `/api/admin/privacy-requests` | administrador |  |
| PATCH | `/api/admin/privacy-requests/:requestId` | administrador |  |
| GET | `/api/admin/system-status` | administrador |  |
| GET | `/api/admin/users` | administrador |  |
| PUT | `/api/admin/users/:userId/access` | administrador |  |
| GET | `/api/ai/conversations` | asegurado |  |
| POST | `/api/ai/conversations` | asegurado |  |
| DELETE | `/api/ai/conversations/:conversationId` | asegurado |  |
| GET | `/api/ai/conversations/:conversationId` | asegurado |  |
| POST | `/api/ai/conversations/:conversationId/messages` | asegurado | invoca IA (Asistente): consentimiento |
| GET | `/api/ai/interactions` | asegurado | historial; sin consentimiento |
| DELETE | `/api/ai/memory` | asegurado |  |
| GET | `/api/ai/memory` | asegurado |  |
| DELETE | `/api/ai/memory/:memoryId` | asegurado |  |
| GET | `/api/ai/policies/:policyId/versions/:versionId/analysis` | asegurado |  |
| POST | `/api/ai/policies/:policyId/versions/:versionId/analysis` | asegurado | invoca IA en línea: consentimiento |
| POST | `/api/ai/policies/:policyId/versions/:versionId/analysis/confirm` | asegurado |  |
| GET | `/api/ai/policies/:policyId/versions/:versionId/pages/:pageNumber` | asegurado |  |
| GET | `/api/assistance` | asegurado |  |
| POST | `/api/auth/account/delete` | cualquier rol autenticado |  |
| GET | `/api/auth/csrf` | cookie de sesión |  |
| POST | `/api/auth/forgot-password` | pública |  |
| POST | `/api/auth/login` | pública |  |
| POST | `/api/auth/logout` | cookie de sesión |  |
| GET | `/api/auth/me` | cualquier rol autenticado |  |
| POST | `/api/auth/refresh` | cookie de sesión |  |
| POST | `/api/auth/register` | pública |  |
| POST | `/api/auth/resend-verification` | pública |  |
| POST | `/api/auth/reset-password` | pública |  |
| POST | `/api/auth/verify-email` | pública |  |
| GET | `/api/claims` | asegurado |  |
| POST | `/api/claims` | asegurado |  |
| GET | `/api/claims/:claimId` | asegurado |  |
| PATCH | `/api/claims/:claimId` | asegurado |  |
| POST | `/api/claims/:claimId/documents` | asegurado |  |
| GET | `/api/claims/:claimId/insights` | asegurado | lectura; nunca llama al modelo |
| POST | `/api/claims/:claimId/insights/refresh` | asegurado | encola agentes (202) |
| POST | `/api/claims/:claimId/receipts` | asegurado |  |
| PATCH | `/api/claims/:claimId/requirements/:requirementId` | asegurado |  |
| GET | `/api/dashboard` | asegurado |  |
| GET | `/api/docs/openapi.json` | pública | solo desarrollo, pruebas y manual |
| GET | `/api/documents` | asegurado, gestor |  |
| POST | `/api/documents` | asegurado, gestor |  |
| GET | `/api/documents/:documentId/content` | asegurado, gestor |  |
| GET | `/api/documents/insights` | asegurado | lectura; nunca llama al modelo |
| GET | `/api/finance/expenses` | asegurado |  |
| POST | `/api/finance/expenses` | asegurado |  |
| GET | `/api/finance/insights` | asegurado | lectura; nunca llama al modelo |
| POST | `/api/finance/insights` | asegurado | invoca IA en línea: consentimiento |
| GET | `/api/finance/policies/:policyId/summary` | asegurado |  |
| GET | `/api/finance/summary` | asegurado |  |
| GET | `/api/health` | pública |  |
| GET | `/api/insurance-products` | asegurado, gestor |  |
| GET | `/api/insurance-products/:productId/terms/:versionId/content` | asegurado, gestor |  |
| POST | `/api/internal/notifications/claim-deadlines` | interna (HMAC, n8n) |  |
| POST | `/api/internal/notifications/policy-processing` | interna (HMAC, n8n) |  |
| POST | `/api/internal/notifications/policy-renewals` | interna (HMAC, n8n) |  |
| GET | `/api/knowledge` | asegurado |  |
| GET | `/api/knowledge/:articleId` | asegurado |  |
| GET | `/api/legal-documents/registration` | pública |  |
| GET | `/api/notifications` | asegurado |  |
| POST | `/api/notifications/:notificationId/read` | asegurado |  |
| GET | `/api/notifications/preferences` | asegurado |  |
| POST | `/api/notifications/preferences` | asegurado |  |
| POST | `/api/notifications/read-all` | asegurado |  |
| GET | `/api/organizations/:organizationId` | gestor, administrador |  |
| GET | `/api/organizations/current` | gestor |  |
| GET | `/api/organizations/current/business` | gestor |  |
| GET | `/api/organizations/current/insurance-products` | gestor |  |
| POST | `/api/organizations/current/insurance-products` | gestor |  |
| POST | `/api/organizations/current/insurance-products/:productId/terms` | gestor |  |
| POST | `/api/organizations/current/insurance-products/:productId/terms/:versionId/publish` | gestor |  |
| GET | `/api/organizations/current/knowledge` | gestor |  |
| POST | `/api/organizations/current/knowledge` | gestor |  |
| POST | `/api/organizations/current/knowledge/:articleId/publish` | gestor |  |
| GET | `/api/organizations/current/providers` | gestor |  |
| POST | `/api/organizations/current/providers` | gestor |  |
| PATCH | `/api/organizations/current/providers/:providerId` | gestor |  |
| POST | `/api/organizations/current/providers/:providerId/contacts` | gestor |  |
| PATCH | `/api/organizations/current/providers/:providerId/contacts/:contactId` | gestor |  |
| GET | `/api/policies` | asegurado |  |
| POST | `/api/policies` | asegurado |  |
| GET | `/api/policies/:policyId` | asegurado |  |
| ~~POST~~ | ~~`/api/policies/:policyId/cost-estimate`~~ | — | Retirada el 2026-12-15 (estimación genérica sin servicio; la interfaz usa `cost-calculations` y su `/explanation`). |
| ~~GET~~ | ~~`/api/policies/:policyId/cost-estimates`~~ | — | Retirada junto con la anterior. |
| POST | `/api/policies/:policyId/versions` | asegurado |  |
| POST | `/api/policies/:policyId/versions/:versionId/confirm` | asegurado |  |
| GET | `/api/policies/:policyId/versions/:versionId/content` | asegurado |  |
| GET | `/api/policies/:policyId/versions/:versionId/insights` | asegurado | lectura; nunca llama al modelo |
| POST | `/api/policies/:policyId/versions/:versionId/insights/refresh` | asegurado | encola agentes (202) |
| GET | `/api/privacy/consents` | asegurado |  |
| GET | `/api/privacy/consents/ai_processing` | asegurado |  |
| PUT | `/api/privacy/consents/ai_processing` | asegurado |  |
| PUT | `/api/privacy/consents/specific_consent` | asegurado |  |
| GET | `/api/privacy/export` | asegurado |  |
| GET | `/api/privacy/me` | asegurado |  |
| PATCH | `/api/privacy/me` | asegurado |  |
| GET | `/api/privacy/requests` | asegurado |  |
| POST | `/api/privacy/requests` | asegurado |  |
| POST | `/api/privacy/requests/:requestId/cancel` | asegurado |  |
| GET | `/api/providers` | asegurado |  |
| GET | `/api/ready` | pública |  |
| POST | `/api/webhooks/resend` | firma del proveedor |  |
| POST | `/__manual/capture/verification` | operador local | solo entorno manual |
| POST | `/__manual/capture/password-reset` | operador local | solo entorno manual |
