# Inventario de datos

> **Borrador académico** sujeto a revisión antes de usar datos personales reales.
> En desarrollo, pruebas y demostraciones **solo se usan datos sintéticos**.
> Base normativa considerada: Ley 8968 de Costa Rica (consentimiento, datos sensibles, acceso, rectificación y supresión).
>
> Responsable: Ana María Ocampo Esquivel · FWD Costa Rica · 2026

| Dato | Categoría | Para qué | Base legal | Dónde vive | Viaja a | Retención | Acceso |
|---|---|---|---|---|---|---|---|
| Correo electrónico | Personal | Login y notificaciones | Consentimiento | `users` | Resend | Hasta la baja | Usuario; admin (gestión de cuenta) |
| Nombre completo | Personal | Identificar la cuenta | Consentimiento | `users` | Ninguno | Hasta la baja | Usuario; admin |
| Hash de contraseña | Credencial | Autenticación | Consentimiento | `users` (bcrypt) | Ninguno | Hasta la baja | Nadie (solo verificación) |
| Consentimientos | Registro legal | Demostrar consentimiento | Obligación legal | `consents` | Ninguno | Pendiente de definir | Usuario; admin |
| PDF de póliza individual | Personal / contractual | M02 | Consentimiento | Almacenamiento privado | Ninguno (el archivo no sale) | Hasta que el usuario lo elimine | Solo el usuario |
| Número de póliza | Personal / contractual | Identificar la póliza | Consentimiento | `policies` (cifrado + hash HMAC) | Ninguno | Igual que la póliza | Solo el usuario |
| Cláusulas extraídas de pólizas individuales | Personal / contractual | Explicaciones con citas | Consentimiento IA | `extracted_clauses` | DeepSeek (texto, sin identificadores) | Igual que la póliza | Solo el usuario |
| Beneficiarios (vida) | Personal de terceros | Mostrar el dato contractual | Contrato | `policy_beneficiaries` (cifrado) | Ninguno | Igual que la póliza | Solo el usuario |
| Documentos médicos | **Sensible** | M07 | Consentimiento expreso | Almacenamiento privado | **Ninguno** | Hasta que el usuario lo elimine | Solo el usuario |
| Documentos financieros personales | Personal | M07, M08 | Consentimiento | Almacenamiento privado | Ninguno | Hasta que el usuario lo elimine | Solo el usuario |
| Gastos personales | Personal / financiero | M08 | Consentimiento | `personal_expenses` | Ninguno en modo simulado; no se envía a DeepSeek | Hasta que el usuario los elimine | Solo el usuario |
| Reembolsos recibidos | Personal / financiero | M07, M08 | Consentimiento | `claim_receipts` (fuente única, vinculada al titular y moneda) | Ninguno | Hasta que el usuario los elimine | Solo el usuario |
| Seguimiento de trámites | Personal | M07 | Consentimiento | `claim_trackings`, pasos, requisitos y adjuntos | Ninguno | Hasta que el usuario lo elimine | Solo el usuario |
| Mensajes de chat | Personal | M04 | Consentimiento IA | `chat_messages` (cifrado) | DeepSeek | **Propuesta: 90 días** (pendiente) | Solo el usuario |
| Interacciones y citas de IA | Personal | Trazabilidad | Consentimiento IA | `ai_interactions`, `ai_citations` | Ninguno | Pendiente de definir | Usuario; admin (solo métricas) |
| Contactos personales | Personal de terceros | M11 | Consentimiento | `personal_contacts` | Ninguno | Hasta que el usuario los elimine | Solo el usuario |
| Documentos institucionales | Institucional | M14, Knowledge | Interés de la organización | Almacenamiento privado | DeepSeek (texto de cláusulas) | Mientras la organización esté activa | Gestor de la organización; asegurados según visibilidad |
| Registros de auditoría | Técnico | Seguridad | Interés legítimo | `audit_logs` (sin datos personales) | Ninguno | Pendiente de definir | Admin |

## Corrección de nomenclatura

La tabla implementada para evidencias legales es `user_consents`; las menciones
históricas a `consents` se interpretan como alias documental y no describen una
tabla adicional. Las evidencias del registro se asocian a una versión legal y
no convierten el aviso de privacidad en consentimiento general.

La verificación de correo trata el correo electrónico y un secreto temporal de
verificación. El hash vive en `email_verification_tokens`; el token original
solo se incluye temporalmente en el mensaje transaccional. Resend procesará el
destinatario y el contenido del enlace cuando se habilite, sujeto a revisión
jurídica, contractual y de transferencia internacional.

## Pendientes

## Política consolidada

El inventario se interpreta bajo privacidad por diseño y por defecto. Los
datos reales no están autorizados durante desarrollo, pruebas, CI ni demostración
académica. Antes de producción deben validarse base jurídica, consentimiento
cuando corresponda, derechos de las personas, minimización, accesos,
conservación, eliminación, incidentes y proveedores externos.

`legal_documents`, `legal_document_versions` y `user_consents` (tarea 1.4) y
`privacy_requests` (tarea 1.7: `user_id`, `request_type`, `status`,
`handled_by_user_id`, `resolved_at` y marcas de tiempo; sin texto libre ni datos
sensibles) están implementadas. La retención indicada como propuesta permanece
pendiente de validación jurídica; no es una obligación implementada.

- Retención definitiva de conversaciones, interacciones de IA, auditoría, consentimientos y cuentas inactivas.
- Revisión de los términos de DeepSeek sobre tratamiento, retención y transferencia internacional.
- Revisión de la política de tratamiento de datos antes de cualquier uso con datos reales.

## Borrador de consentimiento de IA

> Borrador académico; requiere revisión.

"Para explicarte tus pólizas, SegurIA envía fragmentos del texto de tus pólizas y tus preguntas a DeepSeek, un proveedor de inteligencia artificial ubicado fuera de Costa Rica. No enviamos tu nombre, cédula ni número de póliza. Las respuestas son orientativas: no aprueban coberturas, reclamos ni indemnizaciones y no constituyen diagnóstico médico. Conservamos tus conversaciones hasta 90 días y puedes eliminarlas antes. Puedes retirar este consentimiento cuando quieras; las funciones de IA quedarán desactivadas."

## Actualización fases 3 y 4 (2026-12-07)

`extracted_clauses`, `ai_interactions`, `ai_citations`, `chat_conversations` y `chat_messages` están implementadas (ADR 0022). Resultados y mensajes se guardan cifrados. La retención de 90 días propuesta para el chat **no** está automatizada; el titular puede borrar sus conversaciones. Ningún dato ha salido hacia DeepSeek: solo se ejercitó el modo simulado.

### Actualización fases 5 y 6 (2026-12-07)

Los reclamos, requisitos, adjuntos privados, abonos y gastos son datos sintéticos de titular. ClaimAssistant y FinancialInsights permanecen en modo simulado: se validan citas y métricas en el servidor; no se transmiten gastos, documentos ni preguntas a un proveedor externo. Los abonos se conservan en `claim_receipts` y se incluyen en totales sin duplicarlos como gastos. La retención definitiva y la eliminación deben seguir sujetas a validación jurídica; no se implementa borrado automático.

## Actualización IA real (2026-12-07)

- `ai_quota_usage`: identificador de usuario y fecha de cada consulta con modelo; se depura al consumir y se elimina con la cuenta. No se incluye en la exportación.
- `ai_provider_attempts` y `ai_budget`: métricas técnicas sin identificador personal ni contenido; sin purga automática.
- Hacia DeepSeek salieron únicamente documentos y consultas **sintéticos**, con consentimiento específico. Sustituye la frase «Ningún dato ha salido hacia DeepSeek» de la actualización de fases 3 y 4.

