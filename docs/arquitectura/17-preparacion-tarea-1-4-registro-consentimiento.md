# Preparación técnica de la tarea 1.4 — Registro y consentimiento

Estado: propuesta previa a implementación. No crea migraciones, modelos,
endpoints, dependencias ni pantallas.

## Alcance y límites

El registro público será exclusivamente para el rol `insured`. Los roles
`insurer_manager` y `platform_admin`, las organizaciones y sus permisos no se
aceptan desde el formulario. La landing y la presentación empresarial no se
modifican. El entorno de desarrollo, pruebas, CI y demostración usa únicamente
datos sintéticos.

La tarea 1.4 cubre registro, presentación de documentos legales, aceptación
trazable y verificación de correo. Login, recuperación, sesiones, aislamiento
por organización y Centro de Privacidad se implementan en 1.5–1.8, salvo los
contratos mínimos necesarios para dejar la cuenta en estado pendiente.

## Modelo propuesto

Se adopta la nomenclatura documental posterior y se evita duplicar
`organizations`, que ya existe:

| Entidad | Propósito y campos principales | Reglas |
|---|---|---|
| `users` | Existente; `id` UUID, `email` normalizado, `full_name`, `password_hash`, `role`, `status`, `email_verified_at`, timestamps | `email` único; rol inicial fijo `insured`; nunca aceptar hash, rol u organización del cliente |
| `legal_documents` | `id` UUID, `document_type`, `slug`, `audience`, estado | Identidad estable de términos y aviso; no mezclar con pólizas |
| `legal_document_versions` | `id` UUID, `legal_document_id`, `version`, `content`, `content_hash`, `published_at`, `effective_from`, `effective_to`, estado | Única versión vigente por tipo/audiencia; referencia inmutable desde la aceptación |
| `user_consents` | `id` UUID, `user_id`, `legal_document_version_id`, `purpose`, `decision`, `granted_at`, `revoked_at` | No premarcado; no agrupar finalidades; conservar evidencia inmutable |
| `privacy_requests` | `id` UUID, `user_id`, `request_type`, `status`, timestamps | No forma parte del formulario; se reserva para 1.7 |
| `email_verification_tokens` | `id` UUID, `user_id`, `token_hash`, `expires_at`, `used_at`, `created_at` | Hash del token, uso único, expiración, índice por usuario y hash; invalidar tokens anteriores |

Tipos: UUID para claves, correo normalizado en `text`, `timestamptz` para
fechas, enum o `varchar` controlado para estados y `text` para contenido legal.
Las claves foráneas usan `ON DELETE RESTRICT` para documentos legales y
`ON DELETE CASCADE` para tokens efímeros; los consentimientos se conservan para
trazabilidad. Todas las migraciones deberán ser reversibles. No se almacenan
IP, ubicación, huella de dispositivo, documento de identidad, información
médica, financiera ni número de póliza en el registro.

La arquitectura antigua menciona `consents` y `organization_memberships`.
`user_consents` es el nombre preferido porque coincide con ADR 0017 y la
gobernanza; `consents` debe tratarse como alias histórico, no como tabla
adicional. La pertenencia institucional se reserva para alta administrativa
posterior; no se crea desde el registro público.

## Flujo y contratos

Frontend valida nombre, correo, contraseña y aceptaciones obligatorias sin
guardar secretos en `localStorage`. Backend valida de nuevo con Zod, normaliza
el correo, rechaza campos desconocidos y crea transaccionalmente un usuario
`insured` en estado `pending_email_verification` junto con sus consentimientos.
El token se genera criptográficamente y solo su hash se persiste. El correo se
envía exclusivamente mediante `notifications.service` y Resend, con proveedor
simulado en pruebas. La verificación es de uso único, expira y no revela si un
correo existe.

Contraseñas: mínimo 15 y máximo 64 caracteres, rechazo si UTF-8 supera 72
bytes por la limitación de bcrypt, sin truncamiento silencioso y factor 12
conforme al ADR 0010. La implementación deberá evaluar rendimiento antes de
cerrar la tarea.

| Método y ruta | Acceso | Resultado |
|---|---|---|
| `GET /api/legal-documents/registration` | Público | Versiones vigentes para registro |
| `POST /api/auth/register` | Público, rate limit | `201` genérico; `400` validación |
| `GET /api/auth/verify-email?token=...` | Público, rate limit | `200` confirmado; `400` inválido/expirado/usado |
| `POST /api/auth/resend-verification` | Público, rate limit estricto | Respuesta genérica, sin enumeración |

Los esquemas se documentarán en OpenAPI y usarán `AppError`. Ninguna ruta
expone `password_hash`, tokens o consentimientos de terceros. Administración de
documentos, revocaciones y solicitudes de privacidad queda fuera de 1.4 salvo
la lectura pública de documentos vigentes.

## Frontend, pruebas y dependencias

Se reutilizarán Ocean Breeze, Manrope, Inter y los componentes existentes. Los
mockups aplicables son ST-013, ST-072 y ST-074. Se requieren formulario
accesible, requisitos visibles de contraseña, casillas separadas no
premarcadas, errores, carga, confirmación y verificación.

La matriz mínima incluye registro válido e inválido, duplicados concurrentes,
Unicode y límite de 72 bytes, consentimientos ausentes/no vigentes,
mass-assignment, autootorgamiento de roles, tokens expirados/reutilizados,
reenvío abusivo, enumeración, rollback, fallo del proveedor, aislamiento de
base de datos y accesibilidad. Se conserva el mínimo frontend de 80 % en las
cuatro métricas.

Los manifiestos actuales no contienen `bcrypt`, `helmet`, `cors`,
`express-rate-limit`, JWT ni Resend. No se instala ninguna dependencia en esta
preparación. Antes de implementarlas se deberá presentar paquete, versión
verificada, propósito, compatibilidad, licencia, riesgos y autorización según
`AGENTS.md` y el plan. También queda por seleccionar y aprobar la librería CSRF
prevista en ADR 0010.

Bloqueos: validación jurídica de documentos, retención y eliminación, política
final de correo y autorización de dependencias. No se habilita registro real
en producción.
