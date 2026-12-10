# 26 · Propuesta: baja de cuenta programada y límites del administrador de aseguradora

- **Estado: Propuesta, pendiente de aprobación.** Nada de lo propuesto está implementado.
- **Decisiones posteriores (2026-12-08):** el [plan 27](27-plan-eliminacion-controlada.md) recoge lo aprobado como dirección y **prevalece** sobre este documento en calendario, rutas, ejecución y decisiones.
- Fecha: 2026-12-08 · Rama analizada: `Ana` (HEAD `654eb7e`) · Dirigida a: responsable del proyecto y revisión académica.
- Si se aprueba, la decisión debe formalizarse en un ADR nuevo que reemplace en parte al ADR 0027 (los ADR aceptados no se editan).
- Todo lo relativo a plazos legales, causales de retención o Ley N.° 8968 está marcado **[validar jurídicamente]**. Este documento no es una opinión legal.

## 1. Recomendación

1. **No cambiar el flujo de baja antes de la entrega.** El despliegue está previsto para el 15 o 16 de diciembre y la baja actual funciona como autoservicio con reautenticación y registro. Cambiarla ahora toca migraciones, contrato, interfaz, pruebas y verificación de la base demo.
2. **Después de la entrega**, implementar la fase mínima: solicitud, período de cancelación y ejecución programada, **sin revisión administrativa**.
3. Añadir la retención administrativa **solo si** la validación jurídica identifica causales concretas. Hoy el repositorio no documenta ninguna.
4. Resolver aparte el **aviso final real**: es la brecha que más pesa para la entrega (sección 3) y no depende de este rediseño.

## 2. Implementación actual

«Verificado» significa leído en el código; **no se ejecutó nada** (ni pruebas, ni bases, ni servicios). Las rutas son relativas a la raíz del repositorio o, cuando se abrevian, a `backend/src/`. El documento del profesor citado es una copia local no versionada.

### 2.1 Flujo (verificado)

| Aspecto | Comportamiento | Referencia |
|---|---|---|
| Ruta | `POST /api/auth/account/delete`, los tres roles; origen de confianza, Bearer, 5 intentos fallidos por usuario cada 15 min | `backend/src/modules/identity-access/auth.routes.js:72-84` |
| Protección | Cookie de la misma sesión y CSRF; la cuenta sale de la sesión, no del cuerpo | `backend/src/modules/identity-access/auth.controller.js:116-132` |
| Confirmación | `password` y la frase exacta `ELIMINAR MI CUENTA`; esquema estricto | `backend/src/modules/identity-access/auth.schema.js:49-52` |
| Reautenticación | Contraseña errónea: 403 `REAUTHENTICATION_FAILED` y auditoría | `account-deletion.service.js:163-174` |
| Fase 1 | `privacy_requests` en `in_review`, cuenta `pending_deletion`, borra sesiones y tokens | `account-deletion.service.js:64-92` |
| Fase 2 | Borra los archivos privados; si falla, responde 202 | `account-deletion.service.js:129-140` |
| Fase 3 | Borra datos privados, anonimiza (`deleted`), completa la solicitud y cancela las demás abiertas | `account-deletion.service.js:95-127` |
| Aviso | Posterior al commit, texto genérico; resultado `sent`, `simulated`, `disabled` o `not_sent` | `account-deletion.service.js:151-160`; `notifications/notifications.service.js:124-145` |
| Reanudación | Al arrancar y cada 10 minutos, sobre toda cuenta `pending_deletion` | `account-deletion.service.js:176-182`; `backend/src/index.js:35-50` |
| Último administrador | Bloqueo consultivo y 409 `LAST_PLATFORM_ADMIN` | `account-deletion.service.js:51-61` |
| Escrituras en vuelo | Disparador `SG001` rechaza inserciones de cuentas en baja | `database/migrations/20261210000002-account-deletion.js:4-46`; `20261214000001-create-agent-runtime.js:62-63` |
| Guarda en base | Un administrador solo pasa `active → pending_deletion → deleted` | `database/migrations/20261213000002-harden-administrator-accounts.js:17-38` |
| Auditoría | Solo inserción, catálogo cerrado; actor sin clave foránea | `platform-administration/audit.service.js:9-31`; `migrations/20261210000001-create-audit-logs.js` |
| Contrato | 200, 202, 400, 401, 403, 409, 429, 503 | `backend/openapi/seguria.openapi.json:6669` |
| Pruebas existentes | Rechazos, baja completa, concurrencia, fallo de archivos y reanudación, gestor y último administrador | `backend/tests/integration/account-deletion.test.js:125,146,255,264,296` |

La columna de referencia abreviada `account-deletion.service.js` corresponde a `backend/src/modules/identity-access/`.

Se conserva: fila de `users` anonimizada, consentimientos, solicitudes de privacidad, auditoría y contenido institucional (ADR 0027). El propio ADR aclara que es seudonimización, no anonimización jurídica.

### 2.2 Requisitos y documentos (verificado)

- RF-17: «permitir solicitar eliminación de cuenta», todos los roles (`docs/anteproyecto/SegurIA_RF_RNF_HU_extraccion.md:30`).
- HU-17: «Reautenticación, registro, tratamiento y aviso final»; lo no autorizado se rechaza sin revelar datos (mismo archivo, líneas 202-207).
- Documento del profesor (`.claude/skills/verificar-avance-proyecto-fwd/original-profesor.txt:144-150`): baja desde el perfil, confirmación de identidad, eliminación o anonimización conservando solo lo exigido y explicando el motivo, **notificación real al terminar** (decir «enviado» sin enviar no cumple) y registro en la base.
- ADR 0027: ratificado solo para datos sintéticos; conservación sin plazos ni validación (riesgo R102).
- `docs/legal/politica-de-privacidad.md` y `conservacion-y-eliminacion.md`: borradores sin plazos.
- ADR 0028: un rol efectivo por usuario; `platform_admin` no se concede ni retira por API.

### 2.3 Supuestos y no verificado

- Que las pruebas existentes pasen hoy en este equipo y en CI.
- El estado de la base demo en Supabase (R106 y la lista de despliegue indican migraciones pendientes).
- Los textos legales que cargará la demo desde `scripts/demo-supabase`.
- El comportamiento de la interfaz: `frontend/` está cambiando en paralelo.

## 3. Hallazgos del código actual

Existen con independencia de que se apruebe esta propuesta. No se corrigió ninguno.

| # | Severidad | Hallazgo | Evidencia |
|---|---|---|---|
| H1 | Alta (académica) | Con `EMAIL_PROVIDER=disabled` no sale ningún aviso final (la pantalla lo declara con honestidad). Con `resend` solo saldría hacia `EMAIL_TEST_RECIPIENT`. El criterio de «notificación real» **no se cumple** en la configuración prevista para la demo. | `notifications.service.js:134-141,149-151`; `docs/despliegue/render-vercel-demo.md:87` |
| H2 | Alta | `platform_admin` puede convertir a un asegurado con datos privados en gestor sin comprobar que los tenga. Como las rutas privadas exigen rol `insured`, el titular pierde el acceso a sus pólizas, trámites, finanzas, conversaciones y **exportación**, sin aviso ni consentimiento. No los borra; vuelven si se restituye el rol. Si luego se da de baja, se borran. | `identity-access/access-assignment.service.js:66-113`; `shared/access/access-context.js:113-116`; `privacy.routes.js:22` |
| H3 | Media | La API permite a `platform_admin` **rechazar** una solicitud de tipo `deletion` (`received → rejected` o `in_review → rejected`). La interfaz ofrece «Rechazar» cuando está en revisión. No impide la baja por autoservicio, pero deja constancia de un rechazo del derecho sin causal. | `privacy.service.js:32-35,304-312`; `PlatformAdminPage.tsx` |
| H4 | Media | `POST /api/privacy/requests` sigue aceptando `deletion` sin contraseña. Esa solicitud no se ejecuta por sí sola ni la administración puede completarla; solo se completa si el titular usa después el autoservicio. La interfaz ya no la crea; la API sí. | `privacy.schema.js:20-22`; `privacy.service.js:308-310` |
| H5 | Media (académica) | La política de privacidad del repositorio es un borrador sin plazos de conservación, y el aviso sintético manual no menciona eliminación ni conservación. El profesor pide que la política diga cuánto tiempo se conservan los datos. | `docs/legal/politica-de-privacidad.md`; `backend/src/database/seeders-manual/manual-legal-documents.js` |
| H6 | Baja | Gestores y administradores pueden darse de baja, pero no tienen exportación previa de sus datos (`/api/privacy` es solo `insured`). | `privacy.routes.js:22` |
| H7 | Baja | No hay protección del último gestor de una aseguradora: su baja deja la organización sin gestor. | `account-deletion.service.js:66` |

Limitaciones ya registradas que siguen vigentes: aviso sin reintento si el proceso cae tras el commit, copias de respaldo no cubiertas, reintento de pendientes sin alerta (ADR 0027; R104, R110).

## 4. Flujo propuesto

```
solicitud → contraseña + frase → PENDIENTE (7 días, cancelable) → ejecución → completada
```

**7 días** es una propuesta pendiente de su aprobación y **[validar jurídicamente]** (incluido si algún plazo legal obliga a ejecutar antes).

### 4.1 Máquina de estados

| Estado | Significado | Transiciones permitidas | Quién |
|---|---|---|---|
| `pending` | Registrada, dentro del plazo | `cancelled`; `executing`; `on_hold` (fase opcional) | titular; sistema; administración |
| `on_hold` | Retención con causal y fecha límite | `pending` (levantada o vencida); `cancelled` | administración o sistema; titular |
| `executing` | Punto sin retorno; usuario en `pending_deletion` | `completed`; permanece si falla y se reintenta | sistema |
| `completed` | Datos borrados y cuenta anonimizada | final | |
| `cancelled` | Retirada por el titular | final; puede crear otra | |

No existe estado `rejected`: nadie puede denegar la baja.

**Regla crítica:** durante `pending` y `on_hold`, `users.status` sigue en `active`. Reutilizar `pending_deletion` para el período de espera sería un error grave: la reanudación actual ejecutaría la baja en menos de 10 minutos, `requireAuth` impediría cancelar (`auth-session.service.js:72`) y `SG001` bloquearía las escrituras. `pending_deletion` conserva su significado actual: irreversible.

### 4.2 Sesión durante el pendiente

| Opción | Efecto | Valoración |
|---|---|---|
| A (recomendada) | La cuenta funciona normalmente con un aviso permanente y botón «Cancelar la baja». Al solicitar se revocan las **demás** sesiones; se conserva la actual. | Mínimo cambio; cancelar es trivial. Lo que se cree en el plazo también se borrará, y debe decirse. |
| B | Modo restringido: solo ver estado, cancelar y exportar. | Más estricto, pero exige un modo nuevo de autorización en todas las rutas. |
| C | Cerrar todas las sesiones y cancelar con un enlace. | Descartada: depende de un correo que no está disponible. |

- Se puede volver a iniciar sesión y recuperar la contraseña durante el plazo. Ninguna de las dos acciones cancela la solicitud por sí sola.
- Cancelar exige sesión válida; no pide contraseña (es la acción protectora).
- Al pasar a `executing` se revocan todas las sesiones y tokens, como hoy.

### 4.3 Ejecución programada

- Ampliar el ciclo ya existente en `backend/src/index.js:35-50`: seleccionar sin bloqueo las solicitudes `pending` con `execute_after <= now()`.
- En **una transacción por solicitud**: bloquear la fila de `users` con `FOR UPDATE SKIP LOCKED`, después la solicitud, revalidar estado y último administrador, pasar a `executing`, poner el usuario en `pending_deletion` y revocar acceso. Después, las fases 2 y 3 actuales sin cambios (`completeDeletion`).
- Cancelar y ejecutar bloquean primero la fila de `users` y después la solicitud (mismo orden que hoy), de modo que solo una gana. Una cancelación tardía responde 409.
- `execute_after` significa «no antes de». Si el alojamiento suspende el servidor, la ejecución se retrasa hasta el siguiente arranque. Hay que vigilar solicitudes vencidas sin ejecutar y fijar un retraso máximo aceptable.
- Último administrador: comprobar al solicitar (sin contar administradores que ya tengan una baja pendiente) y de nuevo al ejecutar. Si falla al ejecutar, queda `pending` con código de error visible; no se ejecuta ni se pierde.
- No usar n8n para decidir la ejecución (ADR 0011: solo orquesta).

## 5. Revisión administrativa autorizada (fase opcional)

La revisión **no aprueba ni rechaza**: si nadie actúa, la baja se ejecuta en la fecha prevista. Solo puede registrar una retención.

- **Quién:** solo `platform_admin`. Nunca un administrador de aseguradora, ni sobre su propia solicitud. Si solo hay un administrador, no habrá separación de funciones; debe declararse.
- **Qué ve:** identificador de la solicitud, identificador seudónimo, rol, fechas y estado. Sin nombre, correo ni contenido privado.
- **Qué puede hacer:** retener o levantar la retención. No puede cancelar, rechazar, adelantar ejecuciones ni borrar cuentas.
- **Causales** (lista cerrada, sin texto libre), todas **[validar jurídicamente]**: `legal_obligation` (obligación legal o contable de conservar), `legal_proceedings` (proceso judicial o administrativo en curso), `security_investigation` (incidente de seguridad de la plataforma).
- **Límites propuestos** **[validar jurídicamente]**: `hold_until` obligatorio, máximo 30 días desde la retención, sin prórroga; al vencer vuelve a `pending` y se ejecuta. El titular ve la causal y la fecha límite.
- **Preferencia:** cuando la obligación afecte solo a ciertos datos, conservar esos datos y eliminar el resto, en lugar de retener la baja entera. Eso exige definir antes qué categorías se conservan y por cuánto tiempo; hoy no está definido.

## 6. Modelo de datos y migraciones

Tabla nueva `account_deletion_requests`. Se prefiere a ampliar `privacy_requests`, que cubre cinco tipos de derechos y no tiene fechas de ejecución ni retención.

| Campo | Tipo | Notas |
|---|---|---|
| `id` | UUID PK | `gen_random_uuid()` |
| `user_id` | UUID NOT NULL | FK `users`, RESTRICT |
| `privacy_request_id` | UUID NOT NULL UNIQUE | FK `privacy_requests`, RESTRICT |
| `status` | VARCHAR(12) NOT NULL | CHECK de los cinco estados |
| `requested_at`, `execute_after` | TIMESTAMPTZ NOT NULL | CHECK `execute_after >= requested_at` |
| `cancelled_at`, `execution_started_at`, `completed_at` | TIMESTAMPTZ | coherentes con `status` |
| `last_error_code` | VARCHAR(40) | solo códigos |
| `attempts` | SMALLINT NOT NULL DEFAULT 0 | |
| `created_at`, `updated_at` | TIMESTAMPTZ NOT NULL | |

Fase opcional (segunda migración): `hold_reason_code` VARCHAR(30), `held_at`, `hold_until`, `held_by_user_id` (FK `users`), con CHECK de que los cuatro están presentes en `on_hold`.

- Índices: único parcial `(user_id) WHERE status IN ('pending','on_hold','executing')`; `(status, execute_after)`.
- Disparador `SG001` en la tabla nueva, como en las demás tablas del titular.
- `users`: **sin cambios** de estados, restricciones ni guardas.
- Sesiones: decidir si la revocación al solicitar reutiliza el borrado actual o añade un motivo nuevo a `auth_sessions.revoked_reason` (esto último requiere migración).
- Sin datos que migrar: las cuentas hoy en `pending_deletion` siguen el camino actual.
- La reversión se detiene si hay solicitudes abiertas, igual que la migración `20261210000002` con cuentas eliminadas.
- Obligatorio actualizar `docs/arquitectura/22-modelo-de-datos.md` y `verify-demo-supabase.sql`: `backend/tests/unit/demo-supabase-sql.test.js:128-163` exige que tablas y disparadores coincidan.

Convivencia con `privacy_requests`: la solicitud vinculada nace en `in_review` (así no puede cancelarse por la ruta genérica, `privacy.service.js:253-257`), `transitionRequest` debe rechazar **cualquier** transición administrativa de tipo `deletion` (corrige H3), y cancelar o ejecutar actualiza ambas filas en la misma transacción.

## 7. Contrato de API propuesto

> **Corrección (2026-12-08):** las rutas `/api/account/...` de esta sección no recibirían las cookies de sesión y CSRF, limitadas a `Path=/api/auth`. El [plan 27](27-plan-eliminacion-controlada.md) las sustituye por `/api/auth/account/deletion-request` y fija el calendario y las decisiones posteriores.

El contrato actual **no se cambia** con este documento.

| Método y ruta | Quién | Cuerpo | Respuestas |
|---|---|---|---|
| `POST /api/account/deletion-request` | titular | `{password, confirmation}` | 202 `{status:'scheduled', executeAfter}`; 400, 401, 403, 409 (`DELETION_ALREADY_PENDING`, `LAST_PLATFORM_ADMIN`), 429, 503 |
| `GET /api/account/deletion-request` | titular | | 200 `{request: {...} o null}` |
| `POST /api/account/deletion-request/cancel` | titular | | 200; 404; 409 `DELETION_NOT_CANCELLABLE` |
| `GET /api/admin/account-deletions` (opcional) | `platform_admin` | filtro `status` | 200 paginado |
| `PUT` y `DELETE /api/admin/account-deletions/{id}/hold` (opcional) | `platform_admin` | `{reasonCode, until}` | 200; 400; 404; 409 |

- El `POST` del titular exige lo mismo que hoy: origen, Bearer, cookie de la misma sesión, CSRF y límite de intentos. La cuenta sale siempre de la sesión.
- Errores: formato actual `{error, message}`, sin revelar cuentas ajenas (404).

**Compatibilidad.** La ruta actual promete 200 `completed` o 202 `{status:'pending'}`. Cambiar su significado a «programada» rompería al cliente sin que lo note. Por eso se proponen rutas nuevas y un interruptor `ACCOUNT_DELETION_MODE=immediate|scheduled` (por defecto `immediate`). En modo `scheduled` la ruta antigua debe dejar de borrar de inmediato (respuesta 409 o 410), o el período de cancelación podría saltarse. En modo `immediate`, las rutas nuevas no aceptan solicitudes.

## 8. Notificaciones sin Resend

Resend está deshabilitado. El flujo programado no depende de él; el aviso final sí necesita un canal externo.

| Momento | Propuesta |
|---|---|
| Solicitud y cancelación | Pantalla de confirmación y aviso persistente en la aplicación, visible para **todos los roles** (la bandeja actual es solo de asegurados) |
| Antes de ejecutar | El mismo aviso muestra la fecha; no hay recordatorio externo |
| Al terminar | La cuenta ya no existe: un aviso interno es imposible. Requiere un canal externo |

Alternativas para el aviso final:

1. **Resend con un buzón de prueba controlado** (ya construido). Solo escribe a `EMAIL_TEST_RECIPIENT`: demuestra un envío real, pero no avisa a los demás titulares. Que baste debe confirmarlo el profesor.
2. **Otro proveedor o SMTP** (o Resend con dominio verificado y sin la restricción de destinatario) detrás de la interfaz de `notifications.service.js`. Es la única opción que avisa a cualquier titular. Requiere decisión, credencial, aprobación del proveedor de datos, cambios de código y posiblemente una dependencia nueva.
3. **Comprobante en pantalla** con código de referencia y fecha. Útil como evidencia, pero **no es una notificación** y no debe presentarse como tal.
4. **Envío manual** por la responsable: obliga a conservar el correo después de anonimizar; no recomendado.

Mientras no se valide al menos la opción 1, el requisito del profesor queda **incumplido y así debe declararse**. Para conservar temporalmente el destinatario y reintentar, ver la sección 8.2.

Riesgo asociado: sin correo, el titular no se entera de una baja pedida por alguien que robó su sesión y contraseña salvo que entre a la aplicación.

### 8.1 Aviso final: estado verificado del código actual

**Está implementado, pero deshabilitado en la configuración prevista; el envío real de este aviso no se ha validado.** No está ausente.

| Configuración | Resultado | Qué ocurre |
|---|---|---|
| `disabled` (por defecto y prevista para la demo) | `disabled` | No sale nada |
| `simulated` | `simulated` | No sale nada; la pantalla lo declara |
| `resend`, destinatario = `EMAIL_TEST_RECIPIENT` | `sent` | Llamada real; significa **aceptado** por el proveedor, no entregado |
| `resend`, cualquier otro destinatario | `not_sent` | Bloqueado sin llamar al proveedor |

**Si Resend falla después de eliminar la cuenta** (error HTTP, red o tiempo límite): la baja ya está confirmada y no se revierte; la API responde 200 con `notice: 'not_sent'`; quedan un registro en `integration_logs` y `account.deletion.notice` con resultado `failure`; la pantalla dice que no se envió.

**No existe reintento.** El correo se sobrescribe en la transacción de anonimización (`account-deletion.service.js:109-120`) y el destinatario solo queda en memoria. La reanudación busca cuentas `pending_deletion`, no `deleted`. `deliver()` clasifica el error como recuperable o no, pero este flujo lo ignora. La clave de idempotencia `account-deletion/<id>` existe y nadie la reutiliza.

Otros defectos verificados:

- Si el proceso cae entre el commit y el envío, el aviso se pierde y no queda ni el evento de fallo.
- La auditoría anota `success` cuando el aviso es `disabled` o `simulated` (`account-deletion.service.js:153-159`), aunque no salió ningún correo; solo `detail_code` lo aclara.
- Ante un tiempo límite no se sabe si el proveedor llegó a aceptar el mensaje.
- El aviso no lleva etiqueta de correlación, así que no puede conocerse su entrega.
- Las pruebas de este aviso solo cubren `disabled`. No encontré pruebas para `sent`, `simulated`, bloqueo por destinatario ni fallo del proveedor.

| Fuente | Exigencia | Cumplimiento |
|---|---|---|
| Profesor (`original-profesor.txt:148`) | Notificación **real** al terminar; decir «enviado» sin enviar no cumple | **No cumple** con `disabled`. La pantalla no miente. Con Resend, solo para la cuenta del destinatario de prueba: cumplimiento a confirmar con el profesor |
| HU-17 | «Aviso final» | **Parcial**: construido, sin validación real ni garantía de entrega |
| RF-17 | Permitir solicitar la eliminación | Cumple; no menciona el aviso |

### 8.2 Requisitos propuestos para el aviso (no implementados)

Valen para la baja inmediata actual y para la programada; pueden aprobarse por separado.

1. **Bandeja de salida en la misma transacción que anonimiza.** Tabla `account_deletion_notices`: `id`, `privacy_request_id` (único), `recipient_encrypted`, `status` (`pending`, `sending`, `accepted`, `delivered`, `failed`, `expired`), `attempts`, `next_attempt_at`, `expires_at`, `provider_message_id`, `last_error_code`, fechas.
2. **Minimización:** solo el correo. Sin nombre, rol, contenido ni cuerpo del mensaje (es constante). Nunca en registros ni auditoría.
3. **Protección:** AES-256-GCM con clave derivada por HKDF y etiqueta de dominio propia (patrón de `shared/crypto/field-crypto.js`), añadiendo el `id` de la fila como dato autenticado (ese archivo hoy no lo usa). Exige `POLICY_NUMBER_ENCRYPTION_KEY`, que la guía de Render no incluye. Sin clave disponible no se guarda en claro: el aviso se intenta una vez y se declara.
4. **Borrado del destinatario** (`recipient_encrypted = NULL`, forzado por CHECK) al ser aceptado, al fallar de forma definitiva o al vencer. Caducidad propuesta: 72 horas **[validar jurídicamente]**.
5. **Reintento seguro:** reclamar con `FOR UPDATE SKIP LOCKED` y arrendamiento; enviar fuera de la transacción; solo errores recuperables; espera creciente (1 min, 10 min, 1 h, 6 h, 24 h); misma clave de idempotencia. La vigencia de esa clave en Resend debe comprobarse: pasada, un reintento tras un tiempo límite podría duplicar el correo.
6. **Evidencia honesta:** distinguir en cola, aceptado, entregado y fallido; `disabled` y `simulated` no cuentan como éxito. La entrega se correlaciona por identificador del proveedor, sin conservar el destinatario.
7. La tabla **no** lleva el disparador `SG001` (se inserta durante la baja) y la exportación y el borrado deben tenerla en cuenta. Los respaldos pueden contener el dato cifrado hasta su rotación.

### 8.3 Cambios necesarios

| Capa | Cambio |
|---|---|
| Backend | Insertar el aviso en `eraseAndAnonymize`; trabajador de envío junto al ciclo de `index.js`; cifrado; corregir el resultado de auditoría; etiqueta de correlación |
| Base de datos | Migración con la tabla, CHECK, índice `(status, next_attempt_at)` y permisos; actualizar `22-modelo-de-datos.md` y `verify-demo-supabase.sql` |
| API | Valor nuevo `queued` en `notice`; OpenAPI. Estado del aviso visible solo para administración, sin destinatario |
| Frontend | Texto para `queued` en `AccountDeletedPage` y tipo en `types/auth.ts`; «aceptado» en vez de «enviamos» si no hay evidencia de entrega |
| Pruebas | Aceptado, fallo recuperable y definitivo, tiempo límite, reintento, caída tras el commit, caducidad, borrado del destinatario, cifrado, concurrencia; sin llamadas reales |
| Documentación | ADR nuevo, política de privacidad y conservación (copia temporal cifrada del correo), inventario de datos, riesgos, lista de despliegue |

## 9. Auditoría

Se mantienen las acciones actuales y se añaden `account.deletion.scheduled`, `account.deletion.cancelled` y, en la fase opcional, `account.deletion.held` y `account.deletion.hold_released` (causal en `detail_code`). Las transiciones se auditan **dentro de la transacción**. La ejecución programada se registra con el titular como actor de origen y un código que indique que la disparó el sistema. Sin nombres, correos ni texto libre.

## 10. Impacto

| Área | Impacto |
|---|---|
| RF-17 | Compatible: «solicitar eliminación». No requiere cambiar el requisito |
| HU-17 | Se mantienen reautenticación, registro, tratamiento y aviso. El aviso real sigue pendiente. Habría que añadir criterios de cancelación y plazo (decisión de alcance) |
| Profesor | «Eliminación o anonimización» pasa a ocurrir a los 7 días: no se podría demostrar completa en vivo sin un plazo configurable en entorno sintético. «Explicar el motivo» de lo conservado debe aparecer en pantalla y en la política |
| Ley N.° 8968 | **[validar jurídicamente]**: plazo de atención, licitud del período de espera, causales de retención, conservación de la fila seudonimizada, consentimientos y auditoría, y tratamiento de respaldos |
| ADR 0027 | Nuevo ADR que reemplace «la baja es inmediata»; conserva fases, borrado y auditoría |
| ADR 0028 | Sin cambios; las guardas del administrador siguen válidas |
| Privacidad | Actualizar política, conservación, inventario de datos y pantalla de confirmación. La exportación debe incluir el estado de la solicitud |
| Migraciones | Una nueva (dos con retención) |
| API | Rutas nuevas, OpenAPI, matriz de rutas (`backend/tests/support/endpoint-matrix.js`) y `25-exposicion-de-la-api.md` |
| Interfaz | Confirmación, estado, cancelación; coordinar con el traslado en curso a «Mi cuenta → Seguridad y privacidad» |

Pruebas nuevas, con reloj inyectable y base de pruebas aislada: no ejecutar antes del plazo; ejecutar después; cancelar; carrera cancelar contra ejecutar; doble solicitud; reautenticación fallida; sesión conservada y demás revocadas; reinicio a mitad; último administrador, incluidos dos con baja pendiente; la reanudación no toca `pending`; la ruta genérica y la administración no alteran una baja; retención vencida; rol no autorizado; reversión de la migración. Las pruebas actuales deben seguir pasando en modo `immediate`.

## 11. Riesgos

| Riesgo | Mitigación |
|---|---|
| Romper la entrega | No implementar antes de la entrega; interruptor por defecto en `immediate` |
| Ejecución accidental anticipada | No reutilizar `pending_deletion`; pruebas con reloj |
| La revisión se vuelve veto | Sin `rejected`; retención con vencimiento automático |
| Baja que nunca se ejecuta (servidor suspendido o fallos repetidos) | Ejecutar al arrancar; mostrar vencidas en el panel |
| Dos caminos de baja a la vez | La ruta antigua se cierra en modo `scheduled` |
| Restaurar un respaldo «resucita» cuentas eliminadas | Procedimiento para reaplicar bajas tras restaurar **[validar jurídicamente]** |
| El plazo se percibe como obstáculo al derecho | Informarlo antes de confirmar; evaluar la opción de eliminación inmediata |

## 12. Alternativas

| Alternativa | Alcance | Pros y contras |
|---|---|---|
| **0 · Mantener lo actual** | Sin cambios de flujo | Ya implementado; sin período de arrepentimiento. **Recomendada hasta la entrega** |
| **1 · Programada sin revisión** | Secciones 4, 6, 7 y 9 | Cumple cancelación sin riesgo de veto. **Recomendada después de la entrega** |
| 2 · Programada con retención | Además la sección 5 | Solo justificada con causales validadas |
| 3 · Aprobación administrativa obligatoria | La administración autoriza cada baja | **No recomendada**: convierte la revisión en veto y acumula solicitudes |

## 13. Límites del administrador de aseguradora

«Administrador de aseguradora» corresponde al rol técnico `insurer_manager`.

### 13.1 Verificación en el código

| Límite | Estado | Evidencia |
|---|---|---|
| Sin acceso global a usuarios | **Se cumple**: toda la administración de cuentas es de `platform_admin` | `organizations/organization.routes.js:48-90` |
| No elimina cuentas de asegurados | **Se cumple**: solo existe la baja propia, con la cuenta tomada de la sesión | `auth.controller.js:116-126` |
| Sin pólizas privadas, trámites, finanzas ni conversaciones | **Se cumple**: rutas exclusivas de `insured` | `policy.routes.js:42`, `claims.routes.js:11`, `finance.routes.js:11`, `intelligence.routes.js:44` |
| Sin documentos médicos o financieros privados | **Se cumple**: la ruta de documentos filtra por organización, y los privados no tienen organización (restricción en base) | `document.service.js:10-14`; `migrations/20261208000001-create-documents.js` (`documents_scope_ck`); `access-context.js:75-82` |
| Solo agregados sobre asegurados | **Se cumple** con umbral mínimo de 5 | `organizations/business.service.js:16-51`; `access-context.js:27` |
| Un asegurado puede tener varias aseguradoras | **Se cumple**: la aseguradora se anota por póliza; los asegurados no tienen membresía | `policy.model.js:8`; `migrations/20261211000002-protect-role-assignments.js` (`SG003`) |

No se halló incumplimiento. Observaciones: la verificación es estática; los recuentos publicados cada vez que cambia el grupo podrían permitir inferencias por diferencia (riesgo bajo, no evaluado). Un gestor pertenece a una sola organización, lo cual no limita a los asegurados. H2 es un problema del administrador de **plataforma**, no de la aseguradora.

### 13.2 Gestión futura de accesos institucionales de clientes propios (solo evaluación)

**No se recomienda implementarla ni diseñarla todavía.**

- No existe una relación verificada de «cliente propio». `insurer_organization_id` lo elige el asegurado al cargar su póliza (`policy.service.js:22-32,129`); la aseguradora no la confirma. Usarlo como base de permisos sería inseguro.
- Un asegurado puede relacionarse con varias aseguradoras. Cualquier acción debería afectar **solo esa relación**: nunca la cuenta, el inicio de sesión ni los datos de las otras.
- Haría falta antes: vinculación verificada y consentida por el asegurado, revocable por él, base legal **[validar jurídicamente]**, lista exacta de datos visibles y auditoría consultable por el titular.
- «Desvincular» no es «eliminar»: la aseguradora podría como máximo terminar su propio vínculo, sin tocar contenido privado.

## 14. Decisiones que debe tomar la responsable

| # | Decisión | Recomendación |
|---|---|---|
| D1 | ¿Se cambia la baja antes de la entrega? | No |
| D2 | ¿Se aprueba, para después, la baja programada (alternativa 1)? | Sí |
| D3 | ¿Plazo de cancelación de 7 días, sujeto a validación jurídica? | Sí, configurable |
| D4 | ¿Se ofrece además «eliminar de inmediato»? | Consultar jurídicamente; no en la primera versión |
| D5 | ¿Revisión administrativa con retención? | No, hasta tener causales validadas |
| D6 | Sesión durante el pendiente: A o B | A |
| D7 | Aviso final real (H1) antes de la entrega: validar Resend con un buzón de prueba controlado, usar otro proveedor, o declarar la brecha | Validar Resend (solo configuración, con autorización expresa) y consultar al profesor si basta |
| D8 | Corregir H2 (impedir cambiar el rol de una cuenta con datos privados, o exigir otro mecanismo) | Sí, como cambio aparte y acotado |
| D9 | Corregir H3 y H4 (solo `deletion`: sin rechazo administrativo ni alta genérica) | Sí; cambia respuestas del contrato actual, probar antes de integrar |
| D10 | Texto de conservación en la política visible (H5) | Redactar como borrador sintético, sin plazos inventados |
| D11 | ¿Quién hace la validación jurídica y cuándo? | Antes de cualquier dato real |
| D12 | ¿Se aprueba la bandeja de salida con reintento (sección 8.2) y cuándo? | Sí, después de la entrega: exige migración y no cabe con seguridad antes del 15/12 |
| D13 | ¿Caducidad de 72 horas del destinatario cifrado? | Sí, sujeta a validación jurídica |
| D14 | ¿Corregir ya que la auditoría marque como éxito un aviso no enviado? | Sí, cambio pequeño y aparte |

## 15. Fases de implementación (si se aprueba)

| Fase | Cuándo | Contenido | Criterio de cierre |
|---|---|---|---|
| 0 | Antes del 15/12 | Decisiones D1, D7 a D10 y D14. Solo correcciones acotadas que se aprueben; sin flujo nuevo | Pruebas existentes en verde |
| 1 | Después de la entrega | ADR nuevo, requisitos de cancelación | ADR aprobado |
| 2 | | Migración, modelo, servicio y ejecución programada, interruptor apagado | Pruebas de la sección 10 en la base de pruebas |
| 3 | | Rutas, OpenAPI e interfaz | Recorrido completo con cuentas sintéticas |
| 4 | | Aviso real y textos de privacidad | Evidencia de envío; textos revisados |
| 5 | Opcional | Retención administrativa | Causales validadas jurídicamente |
| 6 | | Activar `scheduled`, retirar la ruta inmediata | Decisión expresa y plan de reversión |

Reversión: volver a `immediate`; las solicitudes pendientes deben cancelarse o ejecutarse por decisión expresa, nunca en silencio.
