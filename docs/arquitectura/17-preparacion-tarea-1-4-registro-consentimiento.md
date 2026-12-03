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
| `GET /api/auth/verify-email` | Público | Presenta la pantalla; no consume ni modifica el token |
| `POST /api/auth/verify-email` | Público, rate limit | Consume atómicamente; `200` confirmado; `400` inválido/expirado/usado |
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

## Tarea 1.4.1 — Fundamentos de identidad y seguridad

### Estado real de identidad

La entidad `users` está documentada, pero no implementada. No existe migración,
tabla comprobada en esta sesión, modelo Sequelize, servicio de identidad,
registro central, roles ejecutables ni estados de cuenta. La única migración y
modelo actuales corresponden a `organizations`. Esta distinción impide tratar
la documentación como evidencia de una capacidad funcional.

Los roles aprobados son `insured`, `insurer_manager` y `platform_admin`. El
registro público solo podrá crear `insured` desde backend. Estados propuestos:
`pending_email_verification` → `active`; restricciones `suspended`,
`locked` y `pending_deletion` deben tener transiciones explícitas y nunca ser
aceptadas desde frontend. No se implementan JWT ni sesiones en 1.4.1.

### Seguridad de verificación y registro

El token se genera con CSPRNG, se almacena únicamente como hash, expira, es de
uso único y sustituye tokens anteriores. El consumo debe ocurrir en una
transacción con actualización condicionada (`used_at IS NULL` y expiración),
de modo que solicitudes concurrentes solo puedan activar una vez la cuenta.
El token no debe aparecer en logs, URLs persistidas, analytics ni encabezados
`Referer`; la respuesta debe aplicar política de `Referrer-Policy` y el
frontend debe limpiar la URL inmediatamente. GET solo renderiza la pantalla;
los escáneres de enlaces no pueden activar cuentas.

Registro válido y registro para correo existente deben devolver `202 Accepted`
con el mismo cuerpo genérico, encabezados relevantes y comportamiento temporal
razonablemente comparable. Las solicitudes malformadas sí devuelven errores de
validación sin revelar existencia. La unicidad de correo y el manejo de
conflictos concurrentes quedan respaldados por una restricción de base de datos.
No se crea sesión automáticamente.

### Consentimiento y evidencia histórica

`user_consents` no sobrescribe la aceptación original. La fila de concesión es
inmutable; una revocación se registra como evento posterior o, si se conserva
`revoked_at` por compatibilidad, mediante una nueva versión de evidencia que
referencie la concesión original. La decisión final entre evento separado y
append-only debe aprobarse antes de migrar. Esto permite rectificación o
eliminación de la cuenta sin alterar la prueba histórica mínima exigible; la
retención exacta y excepciones legales siguen pendientes de validación.

Cada aceptación debe referenciar una versión vigente sin intervalos
superpuestos. La base debe imponer unicidad por documento/audiencia/intervalo
mediante validación transaccional y, cuando corresponda, una restricción de
exclusión PostgreSQL. El backend vuelve a comprobar vigencia durante el
registro; el frontend nunca decide qué versión es válida.

### Dependencias evaluadas el 2026-12-02

| Paquete | Versión observada | Licencia/fuente | Compatibilidad y destino | Estado |
|---|---:|---|---|---|
| `bcrypt` | 6.0.0 | MIT; npm y `kelektiv/node.bcrypt.js` | CommonJS; Node 24 requiere validar binario/prebuild; tarea 1.4.3 | Candidato, no instalado |
| `helmet` | 8.3.0 | MIT; npm y `helmetjs/helmet` | Middleware Express; CommonJS debe validarse con Node 24; tarea 1.4.1/1.4.6 | Candidato, no instalado |
| `cors` | 2.8.6 | MIT; npm y `expressjs/cors` | Middleware Express/CommonJS; tarea 1.4.1 | Candidato, no instalado |
| `express-rate-limit` | 8.7.5 | MIT; npm y `express-rate-limit/express-rate-limit` | Middleware Express; Express >=4.11 según documentación; tarea 1.4.1 | Candidato, no instalado |
| `resend` | 6.41.0 | MIT; npm y `resend/resend-node` | SDK Node con declaraciones; se prefiere `fetch` nativo según arquitectura; tarea 1.4.4 | No decidido |
| `jsonwebtoken` | 9.0.3 | MIT; npm y `auth0/node-jsonwebtoken` | CommonJS; tarea 1.5, no instalar ahora | Posterior |
| `csrf-csrf` | 4.1.0 | ISC; npm y `Psifi-Solutions/csrf-csrf` | Requiere evaluar cookies, `cookie-parser`, Origin y mantenimiento; tarea 1.5 | Candidato no aprobado |

Las versiones son observaciones de fuentes públicas, no cambios aprobados de
lockfile. No se pudo completar `npm view` desde el entorno local ni ejecutar
una auditoría nueva del proyecto; por ello no se afirma ausencia de
vulnerabilidades. Antes de instalar se debe verificar el lockfile, advisories,
dependencias transitivas, Node 24, CommonJS y licencia en la sesión de cambio.

### Configuración propuesta, sin modificar `app.js`

El orden previsto es: proxy confiable explícito por entorno, Helmet, límites
de tamaño, CORS con allowlist exacta y credenciales solo donde corresponda,
rate limits globales y específicos, parser JSON, rutas, `not-found` y
`error-handler`. `trust proxy` solo se habilita con número/IPs de proxies
conocidos en staging/producción; local y pruebas lo mantienen desactivado.
Registro, verificación y reenvío tendrán límites distintos. Los logs deben
redactar correo cuando sea necesario y nunca incluir contraseñas, tokens,
headers de autorización ni contenido legal privado.

### Subtareas de 1.4

| Subtarea | Entregable | Dependencias | Criterio de aceptación |
|---|---|---|---|
| 1.4.1 | Contratos, decisiones, dependencias y seguridad | ADR 0010/0017, plan | Propuesta aprobada; ningún paquete o código sin autorización |
| 1.4.2 | Migraciones reversibles y modelos legales/usuarios | 1.4.1 | Migrar/deshacer en base de prueba independiente; restricciones y UUID verificados |
| 1.4.3 | Registro backend | 1.4.2; bcrypt autorizado | Zod, transacción, `202` genérico, rol fijo y pruebas de concurrencia |
| 1.4.4 | Verificación y reenvío | 1.4.3; correo simulado | POST atómico, token hash/único, rate limit y sin enumeración |
| 1.4.5 | Formulario frontend | Contratos 1.4.3/1.4.4 | Accesible, responsive, sin secretos en almacenamiento del navegador |
| 1.4.6 | Validación y cierre | 1.4.2–1.4.5 | Pruebas, cobertura mínima, lint, tipos, build, auditoría y documentación |
