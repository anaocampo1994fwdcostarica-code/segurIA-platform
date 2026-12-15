# Inventario de datos

> **Borrador académico** sujeto a revisión antes de usar datos personales reales.
> En desarrollo, pruebas y demostraciones **solo se usan datos sintéticos**.
> Base normativa considerada: Ley 8968 de Costa Rica (consentimiento, datos sensibles, acceso, rectificación y supresión).
>
> Responsable: Ana María Ocampo Esquivel · FWD Costa Rica · 2026

| Dato                                        | Categoría                            | Para qué                    | Base legal                                                    | Dónde vive                                                                             | Viaja a                                          | Retención                                        | Acceso                                                    |
| ------------------------------------------- | ------------------------------------ | --------------------------- | ------------------------------------------------------------- | -------------------------------------------------------------------------------------- | ------------------------------------------------ | ------------------------------------------------ | --------------------------------------------------------- |
| Correo electrónico                          | Personal                             | Login y notificaciones      | Consentimiento                                                | `users`                                                                                | Resend                                           | Hasta la baja                                    | Usuario; admin (gestión de cuenta)                        |
| Nombre completo                             | Personal                             | Identificar la cuenta       | Consentimiento                                                | `users`                                                                                | Ninguno                                          | Hasta la baja                                    | Usuario; admin                                            |
| Hash de contraseña                          | Credencial                           | Autenticación               | Consentimiento                                                | `users` (bcrypt)                                                                       | Ninguno                                          | Hasta la baja                                    | Nadie (solo verificación)                                 |
| Consentimientos                             | Registro legal                       | Demostrar consentimiento    | Obligación legal                                              | `consents`                                                                             | Ninguno                                          | Pendiente de definir                             | Usuario; admin                                            |
| PDF de póliza individual                    | Personal / contractual               | M02                         | Consentimiento                                                | Almacenamiento privado                                                                 | Ninguno (el archivo no sale)                     | Hasta que el usuario lo elimine                  | Solo el usuario                                           |
| Número de póliza                            | Personal / contractual               | Identificar la póliza       | Consentimiento                                                | `policies` (cifrado + hash HMAC)                                                       | Ninguno                                          | Igual que la póliza                              | Solo el usuario                                           |
| Cláusulas extraídas de pólizas individuales | Personal / contractual               | Explicaciones con citas     | Consentimiento IA                                             | `extracted_clauses`                                                                    | DeepSeek (texto, sin identificadores)            | Igual que la póliza                              | Solo el usuario                                           |
| Beneficiarios (vida)                        | Personal de terceros                 | Mostrar el dato contractual | Contrato                                                      | `policy_beneficiaries` (cifrado)                                                       | Ninguno                                          | Igual que la póliza                              | Solo el usuario                                           |
| Documentos médicos                          | **Sensible**                         | M07                         | Consentimiento expreso                                        | Almacenamiento privado                                                                 | **Ninguno**                                      | Hasta que el usuario lo elimine                  | Solo el usuario                                           |
| Documentos financieros personales           | Personal                             | M07, M08                    | Consentimiento                                                | Almacenamiento privado                                                                 | Ninguno                                          | Hasta que el usuario lo elimine                  | Solo el usuario                                           |
| Gastos personales                           | Personal / financiero                | M08                         | Consentimiento                                                | `personal_expenses`                                                                    | Ninguno en modo simulado; no se envía a DeepSeek | Hasta que el usuario los elimine                 | Solo el usuario                                           |
| Reembolsos recibidos                        | Personal / financiero                | M07, M08                    | Consentimiento                                                | `claim_receipts` (fuente única, vinculada al titular y moneda)                         | Ninguno                                          | Hasta que el usuario los elimine                 | Solo el usuario                                           |
| Seguimiento de trámites                     | Personal                             | M07                         | Consentimiento                                                | `claim_trackings`, pasos, requisitos y adjuntos                                        | Ninguno                                          | Hasta que el usuario lo elimine                  | Solo el usuario                                           |
| Mensajes de chat                            | Personal                             | M04                         | Consentimiento IA                                             | `chat_messages` (cifrado)                                                              | DeepSeek                                         | **Propuesta: 90 días** (pendiente)               | Solo el usuario                                           |
| Interacciones y citas de IA                 | Personal                             | Trazabilidad                | Consentimiento IA                                             | `ai_interactions`, `ai_citations`                                                      | Ninguno                                          | Pendiente de definir                             | Usuario; admin (solo métricas)                            |
| Contactos institucionales de asistencia     | Institucional / contacto de terceros | M06, M11                    | Base legal pendiente de revisión                              | `assistance_contacts`                                                                  | Ninguno                                          | Sin purga automatizada; retención pendiente      | Gestor de la organización y asegurados según visibilidad  |
| Directorio institucional de asistencia      | Institucional                        | M06, M11                    | Base legal pendiente de revisión                              | `assistance_providers`, `assistance_contacts`                                          | Ninguno                                          | Sin purga automatizada; retención pendiente      | Gestores de su organización; asegurados según visibilidad |
| Metadatos de fuente y confirmación          | Técnico/institucional                | M11                         | Trazabilidad del directorio; base legal pendiente de revisión | `source_name`, URL opcional, `source_updated_at`, `verified_at`, `verified_by_user_id` | Ninguno                                          | Sin purga automatizada; con el registro asociado | Gestor de la organización y asegurados según visibilidad  |
| Documentos institucionales                  | Institucional                        | M14, Knowledge              | Interés de la organización                                    | Almacenamiento privado                                                                 | DeepSeek (texto de cláusulas)                    | Mientras la organización esté activa             | Gestor de la organización; asegurados según visibilidad   |
| Registros de auditoría                      | Técnico                              | Seguridad                   | Interés legítimo                                              | `audit_logs` (sin datos personales)                                                    | Ninguno                                          | Pendiente de definir                             | Admin                                                     |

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

Desde el ADR 0033 `extracted_clauses` conserva el histórico de cláusulas sustituidas por un reanálisis (columna `superseded_at`). Es dato personal del titular: se incluye en su exportación y se borra con la baja de cuenta.

### Actualización fases 5 y 6 (2026-12-07)

Los reclamos, requisitos, adjuntos privados, abonos y gastos son datos sintéticos de titular. ClaimAssistant y FinancialInsights permanecen en modo simulado: se validan citas y métricas en el servidor; no se transmiten gastos, documentos ni preguntas a un proveedor externo. Los abonos se conservan en `claim_receipts` y se incluyen en totales sin duplicarlos como gastos. La retención definitiva y la eliminación deben seguir sujetas a validación jurídica; no se implementa borrado automático.

## Actualización IA real (2026-12-07)

- `ai_quota_usage`: identificador de usuario y fecha de cada consulta con modelo; se depura al consumir y se elimina con la cuenta. No se incluye en la exportación.
- `ai_provider_attempts` y `ai_budget`: métricas técnicas sin identificador personal ni contenido; sin purga automática.
- Hacia DeepSeek salieron únicamente documentos y consultas **sintéticos**, con consentimiento específico. Sustituye la frase «Ningún dato ha salido hacia DeepSeek» de la actualización de fases 3 y 4.

## Actualización fases 7 y 8 (2026-12-07)

Los datos del directorio institucional se separan de pólizas y expedientes personales.
La marca `synthetic` permanece visible; los registros `institutional` muestran fuente,
fecha y confirmación del gestor responsable. No se afirma que SegurIA haya validado
independientemente al proveedor. Los dashboards consumen servicios de dominio y no
exponen pólizas individuales, documentos personales, conversaciones ni datos de salud
o finanzas a gestores o administradores. No se incorporan datos reales.

## Actualización M12 (2026-12-07, ADR 0025)

- `notifications`: titular, tipo, texto genérico, fechas de lectura e intentos de envío. Sin nombres, números de póliza, montos ni datos de salud. Se elimina con la cuenta; sin purga automática; incluida en la exportación (los 50 avisos más recientes).
- `notification_preferences`: tipo y activación de correo, apagada por defecto.
- Hacia Resend solo saldría la dirección autorizada y un texto genérico; hoy el envío está deshabilitado. La prueba A/B usó un token falso y no se conservan direcciones ni identificadores.
- n8n no recibe datos personales: dispara y obtiene conteos.

## Actualización M16 (2026-12-07, ADR 0026)

- `automation_runs`: datos técnicos (workflow, estado, tiempos, conteos, código de error, identificador de ejecución de n8n y huella SHA-256 de la firma). Sin titulares ni contenido. Acceso: `platform_admin`. Retención: 90 días.
- `notifications` (canal correo): identificador del proveedor, estado de entrega, código técnico y fecha. Se eliminan con la cuenta; la exportación del titular incluye el estado.
- Hacia Resend, si se activa: además del destinatario y el texto genérico, una etiqueta con el identificador aleatorio del aviso. El proveedor devolvería eventos firmados; no se guarda su contenido.
- n8n: almacena su credencial cifrada y un historial de ejecuciones con conteos, purgado a las 72 horas.

## Actualización del despliegue de demostración (2026-12-15)

- La llave de API de DeepSeek no pertenece a la responsable del proyecto: la provee el curso (profesor) para uso académico y su saldo es compartido. DeepSeek sigue siendo el único proveedor de IA.
- Hacia DeepSeek solo salen documentos y consultas **sintéticos**, con consentimiento específico. La llave se guarda solo como variable secreta en el panel de Render, nunca en el repositorio ni en `platform_settings`.
- El gasto de SegurIA se limita a 0,50 USD por configuración; no puede observar el consumo de otras personas con la misma llave (riesgo R140 en `docs/gobernanza/registro-de-riesgos.md`).
