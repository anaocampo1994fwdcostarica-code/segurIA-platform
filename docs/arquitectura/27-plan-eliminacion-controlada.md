# 27 · Plan técnico: eliminación controlada de cuentas

- **Estado: plan. Nada está implementado.** Se implementa más adelante, antes de la presentación definitiva y no antes del 9 de diciembre de 2026.
- Fecha: 2026-12-08 · Rama revisada: `Ana` (HEAD `654eb7e`; el árbol puede tener cambios sin confirmar).
- Base: [26 · Propuesta de baja programada](26-propuesta-baja-de-cuenta-programada.md) (en adelante «26 §n»). Aquí solo se indica lo que se concreta o se corrige.
- Lo marcado **[validar jurídicamente]** no está aprobado. Este documento no es una opinión legal.
- Verificación estática: no se ejecutaron pruebas, bases ni servicios.

## 1. Punto de partida

### 1.1 Decisiones (D según 26 §14)

| Decisión | Situación | Efecto en el plan |
|---|---|---|
| D2 eliminación programada y cancelable | Aprobada como dirección | Lotes 6 a 8 y 11 |
| D6 cuenta utilizable durante la espera | Aprobada como dirección (opción A de 26 §4.2) | Lote 6 |
| D8 no dejar datos personales inaccesibles por cambio de rol | Aprobada como dirección | Lote 1 |
| D9 autenticación y confirmación, sin rechazos arbitrarios | Aprobada como dirección | Lotes 2 y 7 |
| D10 información veraz de conservación | Aprobada como dirección | Lote 9 |
| D12 cola protegida de avisos con reintentos | Aprobada como dirección | Lote 5 |
| Ejecución automática por el sistema al vencer el plazo autorizado | Aprobada como dirección futura (cierra Q1) | §2, lote 6 |
| Aplica a los tres roles | Aprobada como dirección futura (cierra Q2) | §3.3 |
| Protección del último administrador necesario (organización y plataforma) | Aprobada como dirección futura; la resolución para organizaciones está por confirmar (Q11) | §3.4, lotes 6 a 8 |
| Notificación al solicitar y confirmación final | Aprobada como dirección futura | §9, lotes 5 a 8 |
| Sin vetos administrativos arbitrarios | Aprobada como dirección futura | §2, §7, lote 2 |
| D14 auditoría que distinga enviado, pendiente, deshabilitado y fallido | Aprobada como dirección | Lotes 3 y 5 |
| D3 plazo de 7 días | **[validar jurídicamente]** | Parámetro |
| D4 circunstancias de eliminación inmediata | **[validar jurídicamente]** | No se construye (§3.5) |
| D5 causales de conservación o retención | **[validar jurídicamente]** | No se construye (lote 12) |
| D13 correo cifrado durante 72 h | **[validar jurídicamente]** | Parámetro |
| D11 validación jurídica | Obligatoria antes de datos reales | Condición de salida a datos reales |
| D7 validación de Resend | Solo se aprueba **prepararla**; consumir Resend no está autorizado | Lote 10 |

Esto sustituye el calendario de 26 §1 y §15 (D1): la implementación ya no queda «para después de la entrega», sino antes de la presentación definitiva. La fecha de esa presentación no está verificada.

### 1.2 Correcciones a la propuesta 26

1. **Sin acción ordinaria de eliminación inmediata para el asegurado.** 26 §7 proponía `ACCOUNT_DELETION_MODE` con `immediate` por defecto de forma indefinida. Ahora `immediate` es solo un estado transitorio de construcción (§3).
2. **Rutas nuevas bajo `/api/auth`.** 26 §7 proponía `/api/account/deletion-request`. No funcionaría: las cookies de sesión y CSRF tienen `Path=/api/auth` (`backend/src/modules/identity-access/auth-cookies.js`, `COOKIE_PATH`), así que el navegador no las enviaría y toda solicitud fallaría con `CSRF_INVALID`.
3. **El administrador de aseguradora no puede eliminar cuentas de asegurados.** Hoy se cumple (26 §13.1); se fija con pruebas negativas. Tampoco se crea ninguna ruta que elimine una cuenta por identificador, para ningún rol.
4. **Retención administrativa fuera de la primera versión:** sin estado `on_hold` ni columnas hasta validar causales.

### 1.3 Hechos verificados que condicionan el diseño

| Hecho | Evidencia (`backend/src/` salvo indicación) |
|---|---|
| La ruta actual borra de inmediato para los tres roles | `modules/identity-access/auth.routes.js` (`/account/delete`) |
| Toda cuenta `pending_deletion` se ejecuta al arrancar y cada 10 minutos | `index.js` (`resumeDeletions`) |
| El cambio de rol no mira si hay datos privados | `modules/identity-access/access-assignment.service.js` (`assignAccess`) |
| La administración puede rechazar una baja y la interfaz ofrece «Rechazar» | `modules/identity-access/privacy.service.js` (`ADMIN_TRANSITIONS`, `transitionRequest`); `frontend/src/pages/private/PlatformAdminPage.tsx` |
| `POST /api/privacy/requests` acepta `deletion` sin contraseña | `modules/identity-access/privacy.schema.js` |
| El aviso `disabled` o `simulated` se audita como `success` | `modules/identity-access/account-deletion.service.js` (`completeDeletion`) |
| `not_sent` mezcla destinatario bloqueado y fallo del proveedor | `modules/notifications/notifications.service.js` (`sendAccountDeletionNotice`) |
| `audit_logs.outcome` solo admite `success`, `denied`, `failure` | `database/migrations/20261210000001-create-audit-logs.js` |
| Motivos de revocación de sesión cerrados | `database/migrations/20261204000001-create-auth-sessions.js` |
| El último ADR es 0032 y el último riesgo R132 | `docs/adr/`, `docs/gobernanza/registro-de-riesgos.md` |
| Plataforma: la baja del último `platform_admin` activo se rechaza (409), con bloqueo consultivo | `modules/identity-access/account-deletion.service.js` (`assertAnotherAdmin`) |
| Plataforma: la API no cambia a un administrador ni permite cambiar el propio acceso; la base limita al rol de aplicación | `access-assignment.service.js`; migraciones `20261211000002`, `20261213000002`; ADR 0028 |
| Organización: **ninguna** protección del último gestor al darse de baja | `account-deletion.service.js` (`closeAccount`); `modules/organizations/organization.service.js` (`eraseOwn`) |
| Organización: `platform_admin` puede mover o degradar al último gestor, y desactivar la organización, sin comprobación | `access-assignment.service.js` (`assignAccess`); `organization.service.js` (`setOrganizationStatus`) |
| No existe un subrol de administrador: todo `insurer_manager` administra su organización y pertenece solo a una | `database/migrations/20261206000001-create-organization-memberships.js` |

## 2. Ejecución definitiva: automática (decidida, Q1 cerrada)

El **sistema** ejecuta al vencer el plazo autorizado. Ese proceso, aprobado en ADR y auditado, es el «procedimiento autorizado de SegurIA»; no hay intervención humana por solicitud.

- El titular puede cancelar en cualquier momento anterior a la ejecución.
- La administración ve (solo metadatos) las solicitudes vencidas, pospuestas o fallidas; no puede aprobar, rechazar, cancelar, adelantar ni retener.
- La única causa de aplazamiento distinta de un fallo técnico es la regla objetiva de §3.4.
- Se descarta la ejecución accionada por `platform_admin`: sin respaldo automático equivalía a un veto.
- La duración del plazo sigue **[validar jurídicamente]**.

## 3. Interruptor y transición

### 3.1 Variables (`backend/src/config/env.js` y plantillas `*.example`)

| Variable | Valores | Uso |
|---|---|---|
| `ACCOUNT_DELETION_MODE` | `immediate` · `scheduled` | Camino de baja vigente |
| `ACCOUNT_DELETION_GRACE_MINUTES` | por defecto 10080 (7 días) **[validar jurídicamente]** | Plazo de cancelación |
| `ACCOUNT_DELETION_EXECUTOR` | `on` · `off` | Pausa operativa del ejecutor sin reabrir la baja inmediata; no detiene la reanudación de cuentas que ya están en `pending_deletion` |
| `ACCOUNT_DELETION_NOTICE_TTL_HOURS` | por defecto 72 **[validar jurídicamente]** | Vida máxima del correo cifrado y de los reintentos |
| `ACCOUNT_DELETION_REPLACEMENT_MAX_DAYS` | propuesta 30 (Q11) **[validar jurídicamente]** | Aplazamiento máximo por último gestor (§3.4) |

- El plazo se congela en `execute_after` al solicitar: cambiar la variable no altera solicitudes existentes.
- Un plazo corto solo se admite con datos sintéticos, para poder demostrar el ciclo completo (§12). Fijar un mínimo y validar el rango al arrancar (falla cerrado).

### 3.2 Transición

| Etapa | `MODE` | Ruta actual `POST /api/auth/account/delete` | Rutas nuevas |
|---|---|---|---|
| Construcción (lotes 6 a 10) | `immediate` por defecto; `scheduled` solo en pruebas y manual | Sin cambios | `POST` responde 409 `DELETION_MODE_IMMEDIATE`; `GET` informa el modo |
| Activación (lote 11) | `scheduled` por defecto; `env.js` rechaza `immediate` con `APP_ENV=demo` | 410 `ACCOUNT_DELETION_SCHEDULED_ONLY`, sin leer la contraseña ni borrar | Activas |
| Limpieza (posterior) | Se retira la variable | Se retira la ruta; se conservan las fases 2 y 3 | Únicas |

Mientras no se complete el lote 11, el asegurado **sigue teniendo** la acción inmediata: debe declararse así.

Orden de despliegue: migraciones → backend en `immediate` → interfaz capaz de ambos modos → cambiar a `scheduled`.

### 3.3 Los tres roles (decidido, Q2 cerrada)

La baja programada aplica a asegurados, gestores y administradores de plataforma: un solo camino y un solo contrato. Gestores y administradores no tienen exportación previa (26 H6): Q7.

### 3.4 Protección del último administrador necesario

Qué protege hoy el código (§1.3): solo a la plataforma, y solo en la baja. **La organización no está protegida.**

Es «necesario» el último `platform_admin` activo, y el último `insurer_manager` activo (con membresía) de una organización **activa**. Una organización inactiva no está operando y no exige gestor.

| | Plataforma | Organización |
|---|---|---|
| Al solicitar | Se exige otro administrador activo **sin baja abierta**; si no, 409 `LAST_PLATFORM_ADMIN` (comportamiento actual, ampliado) | La solicitud **se acepta**. Si no hay otro gestor activo sin baja abierta, se informa al titular antes de confirmar y el panel muestra «requiere reemplazo» |
| Al ejecutar | Se exige otro administrador `active` | Se exige otro gestor `active` en la organización, aunque tenga su propia baja pendiente: así el primero se ejecuta y solo el último queda protegido |
| Si no se cumple | Sigue `pending` con código `last_admin`; resolución operativa | Se aplaza, con fecha límite `execute_after + ACCOUNT_DELETION_REPLACEMENT_MAX_DAYS` |
| Salida | El dueño de las tablas concede `platform_admin` a otra cuenta (no se concede por API, ADR 0028; ver `docs/despliegue/supabase-demo.md`) | Asignar un gestor de reemplazo; el ciclo siguiente ejecuta |

**Para que no sea un veto ni deje solicitudes huérfanas (organización, propuesta a confirmar en Q11):**

1. Mientras está aplazada sigue `pending`: el titular la puede cancelar, ve el motivo y la fecha límite, y la cuenta funciona.
2. Si al llegar la fecha límite nadie asignó reemplazo, el sistema **desactiva la organización** y ejecuta la baja, en la misma transacción de inicio. La organización deja de operar en lugar de quedar operando sin administrador; es reversible (reactivar y asignar gestor) y no borra su contenido.
3. Ningún `platform_admin` puede prolongar el aplazamiento.

El efecto de desactivar una organización sobre lo que ven los asegurados no está verificado y debe revisarse antes de implementar. Sin el paso 2, no actuar equivaldría a un veto.

En la plataforma no existe un equivalente a desactivar: el impedimento es objetivo, se explica y tiene salida operativa. La segunda de dos solicitudes de administradores se rechaza al solicitar, por lo que una baja ya aceptada solo quedaría detenida si una operación directa en la base retira o inhabilita a los demás.

**Concurrencia:** un único bloqueo consultivo de gestores (`seguria.org_manager`), tomado por la ejecución y por `assignAccess`. Es necesario porque `assignAccess` no bloquea hoy la organización de origen: sin él, mover al otro gestor mientras se ejecuta una baja dejaría la organización sin ninguno. La baja de gestores es poco frecuente; no se justifica un bloqueo por organización.

La protección cubre la **eliminación**. Que `platform_admin` mueva o degrade al último gestor no se bloquea en este plan (Q12). En modo `immediate` (hasta el lote 11) el último gestor sigue sin protección.

### 3.5 Eliminación inmediata en circunstancias especiales (D4)

No se construye ruta, botón ni parámetro. El servicio deja una única función de inicio de ejecución, que un procedimiento futuro podría invocar cuando las circunstancias estén validadas **[validar jurídicamente]**, con su propio ADR, autorización y auditoría.

## 4. Archivos previstos

```
backend/src/
  config/env.js                                    variables de §3.1
  database/migrations/
    20261216000001-create-account-deletion-notices.js    cola (lote 5)
    20261216000002-create-account-deletion-requests.js   solicitudes (lote 6)
  database/models.js                               registrar los dos modelos
  shared/crypto/recipient-crypto.js                cifrado del destinatario, etiqueta propia y AAD
  modules/identity-access/
    account-deletion.service.js                    núcleo de borrado actual (fases 1 a 3)
    account-deletion-request.model.js              modelo nuevo
    account-deletion-schedule.service.js           solicitar, consultar, cancelar, ejecutar vencidas
    auth.routes.js, auth.controller.js, auth.schema.js   rutas nuevas
    access-assignment.service.js                   guarda D8 y bloqueo de gestores
    privacy.service.js                             D9 y estado en la exportación
  modules/organizations/organization.service.js    listar gestores; desactivar dentro de una transacción dada
  modules/notifications/
    account-deletion-notice.model.js               modelo nuevo
    deletion-notice-queue.service.js               encolar, reclamar, enviar, caducar
    notifications.service.js                       resultado detallado del aviso
  modules/<dominios>/*.service.js                  hasOwn(userId, transaction) junto a eraseOwn
  index.js                                         ejecutor y trabajador de avisos
frontend/src/                                      lote 8 (nombres a confirmar con la UI vigente)
  pages/private/DeleteAccountPage.tsx, PlatformAdminPage.tsx
  components/auth/SecurityPrivacySection.tsx, aviso persistente nuevo
  services/authService.ts, types/auth.ts, pages/public/AccountDeletedPage.tsx
```

Los dos nombres de migración son orientativos: deben ordenar después de `20261215000001`.

## 5. Modelo de datos y migraciones

D8, D9 y D14 (lotes 1 a 3) **no requieren migración**.

### 5.1 `account_deletion_requests`

Como 26 §6, con estos cambios:

- `status`: CHECK `('pending','executing','completed','cancelled')`; sin `on_hold` ni columnas de retención.
- Índice único parcial `(user_id) WHERE status IN ('pending','executing')`; índice `(status, execute_after)`.
- CHECK de coherencia: `cancelled_at` solo en `cancelled`; `execution_started_at` en `executing` y `completed`; `completed_at` solo en `completed`.
- Aplazamiento (§3.4): `deferred_since` y `defer_deadline` TIMESTAMPTZ; `deferred_since` marca cualquier aplazamiento y `defer_deadline` solo existe para `last_org_manager` (la plataforma no tiene fecha límite); la causa va en `last_error_code` (`last_org_manager`, `last_admin`).
- Disparador `account_deletion_requests_open_account` con `reject_closed_account('user_id')`.
- Reversión: se detiene si hay filas `pending` o `executing`. Con filas terminadas, borrarlas elimina evidencia: exige autorización expresa.
- La revocación de las demás sesiones **borra** sesiones y refresh tokens como hace `closeAccount`, conservando la actual. No necesita un motivo nuevo ni migración (resuelve la duda de 26 §6).

### 5.2 `account_deletion_notices`

Como 26 §8.2, con estos ajustes:

| Campo | Tipo y restricción |
|---|---|
| `id` | UUID PK |
| `privacy_request_id` | UUID NOT NULL, FK RESTRICT |
| `kind` | CHECK `('request','completion')`; UNIQUE `(privacy_request_id, kind)` |
| `recipient_encrypted` | TEXT NULL; CHECK: presente solo si `kind='completion'` y está en `pending` o `sending` |
| `status` | CHECK `('pending','sending','accepted','failed','expired','superseded')` |
| `attempts` | SMALLINT NOT NULL DEFAULT 0 |
| `next_attempt_at`, `lease_until` | TIMESTAMPTZ |
| `expires_at` | TIMESTAMPTZ NOT NULL |
| `provider_message_id` | VARCHAR(64) |
| `last_error_code` | VARCHAR(40), solo códigos |
| `created_at`, `updated_at` | TIMESTAMPTZ NOT NULL |

- Índice `(status, next_attempt_at)`. Sin `user_id`, sin `SG001`.
- `delivered` queda fuera de la primera versión: exige activar el webhook (R129).
- Reversión: se detiene si hay filas con `recipient_encrypted`.

### 5.3 En ambas

Actualizar en el mismo lote `docs/arquitectura/22-modelo-de-datos.md`, `backend/scripts/data-dictionary-annotations.js` y `backend/src/database/setup/verify-demo-supabase.sql` (tablas y disparadores): hay pruebas que exigen la coincidencia. Comprobar permisos del rol de aplicación en cada entorno. El impacto en los scripts de recuperación no está verificado.

## 6. Máquina de estados y concurrencia

### 6.1 Estados

| De | A | Disparador | Condición |
|---|---|---|---|
| (ninguno) | `pending` | Titular | Reautenticación y frase; sin otra abierta; no es el último administrador de plataforma |
| `pending` | `cancelled` | Titular | Sesión válida (también si está aplazada) |
| `pending` | `executing` | Sistema | `execute_after <= now()`, ejecutor `on` y §3.4 cumplida (o fecha límite vencida, desactivando la organización) |
| `pending` | `pending` (aplazada) | Sistema | Último gestor o último administrador: anota causa y fechas |
| `executing` | `completed` | Sistema | Fase 3 confirmada |
| `executing` | `executing` | Sistema | Fallo: suma `attempts`, anota `last_error_code`, reintenta |

`cancelled` y `completed` son finales. No existe `rejected`. Durante `pending`, `users.status` sigue en `active` (motivo en 26 §4.1).

Estado de la solicitud en `privacy_requests`: nace o se reutiliza en `in_review`; pasa a `cancelled` o `completed` en la **misma transacción** que la fila nueva.

### 6.2 Orden de bloqueos (todas las operaciones)

```
bloqueo consultivo de administradores (solo platform_admin)
 -> bloqueo consultivo de gestores (ejecución de un insurer_manager y assignAccess)
 -> users (FOR UPDATE)
 -> organization_memberships -> organizations
 -> account_deletion_requests
 -> privacy_requests
 -> refresh_tokens / auth_sessions / tokens
```

Es compatible con `closeAccount`, `transitionRequest` y el restablecimiento de contraseña, que ya empiezan por `users`. `assignAccess` deberá tomar el bloqueo de gestores antes de bloquear `users`.

| Carrera | Resultado esperado |
|---|---|
| Dos solicitudes a la vez | El bloqueo de `users` serializa; la segunda recibe 409 `DELETION_ALREADY_PENDING` (el índice único es la red) |
| Cancelar contra ejecutar | Gana quien bloquea primero. Si ganó la ejecución: 409 `DELETION_NOT_CANCELLABLE`, o 401 si las sesiones ya se borraron |
| Dos ejecutores o reinicio | `FOR UPDATE SKIP LOCKED` y revalidación de estado; el segundo no hace nada |
| Usuario ocupado | Se omite y se reintenta en el ciclo siguiente |
| Dos administradores solicitan | Bloqueo consultivo y recuento que excluye a quienes tienen baja abierta |
| Dos gestores de la misma organización vencen a la vez | El bloqueo serializa: uno se ejecuta y el otro se aplaza |
| Ejecución contra cambio de acceso del otro gestor | El bloqueo de gestores serializa; se recuenta después de obtenerlo |
| Cancelar contra fecha límite del aplazamiento | Gana quien bloquea `users`; si gana la cancelación, la organización no se desactiva |
| Caída tras pasar a `executing` | `resumePendingDeletions` ya la completa; la fase 3 marca `completed` |
| Interbloqueo `40P01` | Reintento único actual |

### 6.3 Ejecutor

- Selecciona sin bloqueo las vencidas y abre **una transacción por solicitud**: bloquea, revalida, pasa a `executing`, pone `pending_deletion`, revoca todo y audita. Después llama a `completeDeletion`.
- Extraer de `closeAccount` la parte de cierre (sin la comparación de contraseña) para usarla en ambos caminos.
- Corre al arrancar y periódicamente, sin solaparse; reloj inyectable. Un fallo en una solicitud no detiene las demás.
- No lo dispara n8n (ADR 0011).
- `execute_after` es «no antes de». Si el alojamiento suspende el servidor se retrasa (comportamiento de Render no verificado). Fijar un retraso máximo aceptable (Q5) y mostrar vencidas.
- Último gestor o último administrador: se aplica §3.4. Cada ciclo reevalúa las aplazadas.
- Cuentas `suspended` o `locked` durante la espera: ningún servicio revisado asigna hoy esos estados. Si se añaden, hay que decidir cómo cancela el titular; la guarda `users_admin_guard` solo permite a un administrador pasar de `active` a `pending_deletion`.

### 6.4 Cancelación

Exige sesión válida, origen de confianza y límite de peticiones; no pide contraseña (26 §4.2). Recuperar la contraseña o iniciar sesión no cancela. Tras cancelar puede solicitarse de nuevo, con un plazo nuevo.

## 7. API, compatibilidad y autorización

| Método y ruta | Quién | Respuestas |
|---|---|---|
| `GET /api/auth/account/deletion-request` | Titular, cualquier rol | 200 `{mode, graceMinutes, replacementNeeded, request \| null}`; la solicitud incluye fechas, aplazamiento (motivo y límite) y estado de su aviso; 401, 503 |
| `POST /api/auth/account/deletion-request` | Titular | 202 `{status:'scheduled', executeAfter, replacementNeeded, notice}` con `notice`: `sent`, `queued`, `disabled`, `simulated` o `not_sent`; 400, 401, 403, 409, 429, 503 |
| `POST /api/auth/account/deletion-request/cancel` | Titular | 200; 401, 403, 404, 409 |
| `GET /api/admin/account-deletions` | `platform_admin` | 200 paginado: id, id seudónimo, rol, estado, fechas, intentos, código de error, aplazamiento con identificador de organización y estado de ambos avisos. Sin nombre ni correo |

- `POST` de solicitud: origen, Bearer, cookie de la misma sesión, CSRF, `password` y la frase actual, esquema estricto y 5 fallos por usuario cada 15 minutos. Cancelar: origen y Bearer, sin cookie ni CSRF (la regla «sin cookie o CSRF, 403» del lote 7 no aplica a cancelar); la cuenta sale siempre de la sesión.
- Rechazos admitidos (lista cerrada, D9): entrada inválida, sin sesión, contraseña errónea, ya hay una pendiente, último administrador de plataforma, límite de intentos, servicio no disponible y modo `immediate`. Ser el último gestor no es motivo de rechazo.
- Se mantiene el formato `{error, message}`.
- Administración: solo lectura. No hay `PATCH`, `DELETE` ni ejecución por identificador. Asignar un gestor de reemplazo usa la ruta de acceso existente.

| Actor | Solicitar o cancelar la propia | Afectar la de otro | Ver |
|---|---|---|---|
| Asegurado | Sí | No (404) | La suya |
| Gestor de aseguradora | Sí (la suya) | No (403 en rutas de administración) | La suya |
| `platform_admin` | Sí (la suya) | No | Metadatos de todas |
| n8n y automatizaciones | No | No | No |

Cambios de contrato existentes: lote 2 (respuestas de `deletion`), lote 5 (`notice: 'queued'`) y lote 11 (410). Actualizar `backend/openapi/seguria.openapi.json`, `backend/tests/support/endpoint-matrix.js`, `backend/tests/unit/openapi.test.js` y `docs/arquitectura/25-exposicion-de-la-api.md`. La exportación del asegurado añade el estado de la solicitud (campo aditivo).

## 8. Auditoría

| Acción | `outcome` | `detail_code` | Lote |
|---|---|---|---|
| `account.deletion.notice` (confirmación final) | `success` **solo** si fue aceptado por el proveedor | `sent` | 3 |
| | `failure` | `disabled`, `simulated`, `blocked`, `failed`, `expired` | 3 y 5 |
| `account.deletion.notice_queued` | `success` (quedó en cola, no enviado) | `pending` | 5 |
| `account.deletion.request_notice` (aviso de solicitud) | igual criterio | los anteriores y `superseded` | 6 |
| `account.deletion.request_notice_queued` | `success` (en cola) | `pending` | 6 |
| `account.deletion.deferred` (una vez por causa) | `success` | `last_org_manager`, `last_admin` | 6 |
| `organization.status_changed` por fecha límite | `success` | `deactivated`, sin actor humano | 6 |
| `account.deletion.scheduled` | `success` | | 6 |
| `account.deletion.cancelled` | `success` | | 6 |
| `account.deletion.started` | `success` o `failure` | `system` | 6 |
| `access.user_updated` rechazado | `denied` | `private_data` | 1 |

- Se evita ampliar el CHECK de `outcome`: no hace falta migración. «Pendiente» se distingue por una acción propia.
- `sent` significa **aceptado**, no entregado.
- Las transiciones se auditan dentro de la transacción. Sin correos, nombres ni texto libre.
- Actualizar el catálogo `ACTIONS` y las etiquetas de `frontend/src/components/admin/auditLabels.ts` y `services/platformService.ts`.
- Las filas antiguas con `success` y `disabled` no se corrigen: la auditoría es de solo inserción. Documentarlo.

## 9. Notificaciones y cola

Dos correos, ambos por la misma cola, además del aviso en la aplicación:

| | Aviso de solicitud (`request`) | Confirmación final (`completion`) |
|---|---|---|
| Se encola | En la transacción que registra la solicitud | En la transacción que anonimiza |
| Destinatario | No se copia: se resuelve al enviar desde la cuenta, que sigue activa (`identity-access`) | Copia cifrada temporal |
| Contenido | Texto genérico con la fecha prevista, cómo cancelar y enlace al inicio de sesión, sin token | Texto actual |
| Caduca | Lo primero entre el TTL y `execute_after` | Al cumplirse el TTL |
| Si deja de tener sentido | `superseded` al cancelar o al eliminarse la cuenta antes del envío | No aplica |
| Idempotencia | `account-deletion-request/<id>` | `account-deletion/<id>` |

Un aviso que falle nunca impide solicitar, cancelar ni ejecutar. El aviso de solicitud tampoco se encola con `disabled`, `simulated` o destinatario bloqueado: solo se audita. Las reglas de cifrado de los puntos 1 a 3 aplican solo a la confirmación final.

1. En la transacción que anonimiza, encolar **solo si** el proveedor podría enviar a esa dirección (`canEmail`) y hay clave de cifrado. Con `disabled`, `simulated` o destinatario bloqueado no se guarda el correo: solo se audita.
2. Sin clave: no se guarda en claro; un intento único y se declara. Un fallo al cifrar o encolar nunca impide la eliminación (cifrar antes y capturar el error sin envenenar la transacción).
3. Cifrado AES-256-GCM, derivación HKDF con etiqueta propia y el `id` de la fila como dato autenticado. Reutiliza el patrón de `shared/crypto/field-crypto.js`, no sus funciones (su etiqueta y su error son de IA).
4. Trabajador: reclamar con `SKIP LOCKED` y arrendamiento; enviar fuera de la transacción; reintentar solo errores `recoverable` (1 min, 10 min, 1 h, 6 h, 24 h) con la clave de idempotencia de su tipo; nunca después de `expires_at`.
5. Borrar el destinatario al ser aceptado, al fallar definitivamente o al vencer. La purga corre aunque el proveedor esté deshabilitado y el ejecutor en `off`.
6. Tras el commit se hace un primer intento inmediato: la respuesta actual puede seguir devolviendo `sent`; si queda pendiente, `queued`.
7. En la aplicación: aviso persistente para los tres roles (26 §8), que no sustituye al correo ni se presenta como enviado. Correo al cancelar: no incluido (Q13).
8. Con la restricción actual de Resend, ambos correos solo saldrían hacia `EMAIL_TEST_RECIPIENT`.
9. Límites: un tiempo agotado puede duplicar el correo si expira la idempotencia de Resend (vigencia **no verificada**); la entrega no se conoce; los respaldos pueden contener el dato cifrado.

### Preparación de Resend (D7, sin consumirlo)

Preparar un guion en `docs/despliegue/` con precondiciones (autorización expresa, cuenta y destinatario sintéticos de prueba), pasos, evidencia a guardar sin secretos y cierre (`close` apaga Resend y vacía la clave). Revisar si `backend/src/config/run-manual-resend-validation.js` y las condiciones de `env.js` para `APP_ENV=manual` sirven para el aviso de baja (hoy preparan un aviso de renovación). El guion cubre el aviso de solicitud y la confirmación final. Probar todo con `fetch` simulado. **No ejecutar el envío.**

## 10. Lotes de trabajo

Orden: 1 → 2 → 3 (independientes entre sí) → 4 → 5 → 6 → 7 → 8 → 9 → 10 → 11. El 12 queda bloqueado. Cada lote: rama `fix/*` o `feature/*` desde `develop`, aprobación previa, pruebas y revisión.

| Lote | Contenido | Depende de | Tamaño | Migración |
|---|---|---|---|---|
| 1 | D8: guarda del cambio de rol | | S | No |
| 2 | D9: la administración no altera bajas; sin alta genérica de `deletion` | | S | No |
| 3 | D14: auditoría honesta del aviso | | S | No |
| 4 | ADR 0033, criterios de HU-17 y respuestas pendientes de §14 | Q11, Q12 | S | No |
| 5 | Cola de avisos con ambos tipos (D12, D13 parametrizado); conecta la confirmación final | 3, 4 | M | Sí |
| 6 | Tabla, servicio, cancelación, ejecutor, protección del último administrador y aviso de solicitud, con interruptor en `immediate` | 4, 5 | L | Sí |
| 7 | API, autorización y OpenAPI | 6 | M | No |
| 8 | Interfaz | 7 | M | No |
| 9 | Información de conservación (D10) | 4, 5 | S | No |
| 10 | Preparación de la validación de Resend (D7) | 5 | S | No |
| 11 | Activación de `scheduled` y cierre de la ruta inmediata | 6, 7, 8, 9 | S | No |
| 12 | Retención (D5) y circunstancias inmediatas (D4) | Validación jurídica | | Sí |

Si el tiempo no alcanza: los lotes 1 a 3 y 5 aportan valor por sí solos. Los lotes 6 a 11 no deben activarse a medias.

### Lote 1 · D8

- Cada dominio privado expone `hasOwn(userId, transaction)`: pólizas, documentos propios, trámites, gastos, conversaciones, interacciones de IA, memoria y ejecuciones de agentes, y avisos. No cuentan consentimientos, solicitudes de privacidad, preferencias ni cupo (Q4).
- En `assignAccess`, tras bloquear `users`: si el rol actual es `insured` y el nuevo no, y hay datos, 409 `ACCOUNT_HAS_PRIVATE_DATA`, sin decir cuáles ni cuántos. No ofrece forzar ni borra nada.
- Riesgo residual: una escritura autorizada antes del cambio y que llegue durante el bloqueo podría confirmarse después. Documentarlo; una guarda en base sería otra decisión.
- Interfaz: mensaje claro en el panel de plataforma.
- **Aceptación:** una prueba por categoría bloquea; sin datos se permite; gestor a asegurado no cambia; el rechazo no revoca sesiones ni modifica membresías; la respuesta no revela contenido.
- **Reversión:** revertir el cambio de código.

### Lote 2 · D9

- `transitionRequest` rechaza **toda** transición de tipo `deletion` con 409 `DELETION_IS_SELF_SERVICE`.
- `POST /api/privacy/requests` con `deletion` responde 409 con el mismo código.
- Las filas `deletion` antiguas en `received` siguen cancelables por su titular; las que estén `in_review` o `rejected` se revisan solo con consultas de lectura autorizadas y no se modifican.
- Interfaz: retirar «Rechazar» e «Iniciar revisión» para `deletion`.
- Actualizar `privacy.test.js` (hoy crea y cancela una `deletion` genérica), OpenAPI y textos.
- **Aceptación:** ningún rol puede rechazar, completar ni mover una baja; la baja actual sigue funcionando; los demás tipos no cambian.
- **Reversión:** revertir el cambio de código.

### Lote 3 · D14

- El servicio de correo devuelve internamente `sent`, `disabled`, `simulated`, `blocked` o `failed`; la API conserva sus valores actuales (`blocked` y `failed` siguen como `not_sent`).
- Aplicar la tabla de §8 sin la fila de cola.
- **Aceptación:** una prueba por cada resultado, sin llamadas reales; `success` solo con `sent`.
- **Reversión:** revertir el cambio de código.

### Lote 4 · Decisión documental

- **Aceptación:** ADR 0033 aceptado e indexado en `09-decisiones-arquitectonicas.md`; reemplaza en parte al 0027 sin editarlo; recoge las decisiones ya aprobadas (§1.1) y la respuesta a Q11 y Q12.

### Lote 5 · Cola de avisos

- §5.2 y §9. Se inserta en `eraseAndAnonymize`, así sirve en ambos modos.
- Valor `queued` en backend, OpenAPI y `frontend` (tipo y `AccountDeletedPage`).
- Añadir la clave de cifrado a las plantillas y a la guía de despliegue donde falte (26 §8.2).
- **Aceptación:** aceptado, fallo recuperable y definitivo, tiempo agotado, caída tras el commit, caducidad, dos trabajadores, sin clave, destinatario ausente en todo estado terminal y en toda fila `request`, nunca en registros ni auditoría; unicidad por solicitud y tipo.
- **Reversión:** desactivar el trabajador, purgar destinatarios (autorizado) y revertir la migración.

### Lote 6 · Núcleo programado

- §3.4, §5.1, §6 y el aviso de solicitud de §9. Variables de §3.1 con `MODE=immediate` por defecto.
- **Aceptación:** con reloj inyectable no ejecuta antes y sí después; cancelar; todas las carreras de §6.2; sesión actual conservada y demás revocadas; `resumePendingDeletions` no toca `pending`; `ACCOUNT_DELETION_EXECUTOR=off` no ejecuta; migración reversible sin filas abiertas; las pruebas actuales de baja siguen en verde.
- **Aceptación (último administrador):** el único gestor puede solicitar y cancelar; con reemplazo se ejecuta; sin él se aplaza y, vencido el límite, se desactiva la organización y se ejecuta; dos gestores concurrentes; ejecución contra `assignAccess`; organización inactiva no aplaza; el último `platform_admin` sigue recibiendo 409 y nunca se elimina.
- **Aceptación (aviso de solicitud):** se encola con la solicitud y no si esta se revierte; cancelar antes del envío lo deja `superseded`; su fallo no afecta a la solicitud; sin llamadas reales.
- **Reversión:** `immediate` y ejecutor `off`; revertir la migración solo sin solicitudes abiertas.

### Lote 7 · API

- §7.
- **Aceptación:** matriz de roles completa; sin sesión 401; sin cookie o CSRF 403; ajeno 404; 429; prueba de que la cookie llega a las rutas nuevas; pruebas negativas del gestor de aseguradora; `replacementNeeded`, aplazamiento y cada valor de `notice` cubiertos; contrato y exposición actualizados.
- **Reversión:** retirar las rutas; en `immediate` no aceptan solicitudes.

### Lote 8 · Interfaz

- Confirmación que explica plazo, que lo creado durante la espera también se borrará, qué se conserva y cómo cancelar; aviso persistente con fecha y botón de cancelar en los tres roles; vista de vencidas y «requiere reemplazo» en el panel de plataforma, con la consecuencia y la fecha límite; el último gestor la conoce antes de confirmar. El resultado del aviso de solicitud se muestra sin prometer entrega. El plazo se toma de la API.
- Funciona en ambos modos. Responsive desde 390 px, teclado y contraste AA.
- **Aceptación:** recorrido con cuentas sintéticas de los tres roles; ningún texto promete un correo que no salió; la interfaz no ofrece eliminación inmediata en `scheduled`.
- **Reversión:** la interfaz sigue el modo que informa la API.

### Lote 9 · Conservación (D10)

- Actualizar `docs/legal/politica-de-privacidad.md`, `conservacion-y-eliminacion.md`, `docs/gobernanza/inventario-de-datos.md`, la pantalla y los documentos sintéticos que cargan `seeders-manual` y la demo (contenido remoto no verificado).
- Declarar lo que hace el código: qué se borra y qué se conserva (tabla del ADR 0027), que es seudonimización, que no hay plazos aprobados ni purga de auditoría, la retención de 90 días de `integration_logs`, el correo cifrado temporal y los límites de respaldos, proveedor y exportaciones.
- Publicar como versión nueva; el efecto sobre consentimientos ya otorgados no está verificado.
- **Aceptación:** cada afirmación tiene respaldo en el código o está marcada como pendiente; el plazo mostrado coincide con la configuración; sin plazos legales inventados.

### Lote 10 · Resend

- §9, «Preparación de Resend».
- **Aceptación:** guion revisado y pruebas simuladas en verde; ninguna llamada real; el requisito de notificación real sigue declarado como **no cumplido**.

### Lote 11 · Activación

- Segunda etapa de §3.2. Migrar las pruebas de la ruta antigua (`account-deletion.test.js`, `agents-memory.test.js`) sin perder cobertura de las fases 2 y 3.
- **Aceptación:** decisión expresa; ruta antigua en 410 sin efectos; `env.js` rechaza `immediate` en demo; ciclo completo demostrado con plazo corto y datos sintéticos.
- **Reversión:** poner `ACCOUNT_DELETION_EXECUTOR=off` (no reabrir la baja inmediata). Volver a `immediate` contradice la restricción aprobada y exige decisión expresa. Las pendientes se ejecutan o cancelan por decisión explícita, nunca en silencio.

## 11. Pruebas

Además de la aceptación por lote y 26 §10: Jest y Supertest sobre la base de pruebas aislada, `fetch` simulado, reloj inyectable y datos sintéticos; unitarias de cifrado y de validación de variables; límites de módulos (`module-boundaries.test.js`); verificación de la demo y diccionario de datos; frontend con Testing Library. No se ha comprobado que las pruebas actuales pasen hoy.

## 12. Trazabilidad académica

| Fuente | Cobertura | Lotes | Pendiente |
|---|---|---|---|
| RF-17 | Solicitar eliminación, todos los roles | 6, 7, 11 | |
| Dirección aprobada: ejecución automática, cancelable, sin veto | §2 y §6 | 2, 6, 7 | Plazo **[validar jurídicamente]** |
| Dirección aprobada: último administrador necesario | §3.4 | 6 a 8 | Q11, Q12 |
| Dirección aprobada: aviso al solicitar y confirmación final | §9 | 5 a 8 | Envío real no autorizado |
| HU-17: reautenticación, registro, tratamiento, aviso final | Contraseña y frase; dos registros y auditoría; borrado actual; cola | 2, 5, 7 | Añadir criterios de plazo y cancelación (decisión de alcance) |
| HU-17: no autorizado sin revelar datos | Matriz de §7 | 1, 7 | |
| RF-25, HU-25 | Auditoría de §8 | 3, 6 | |
| Profesor: opción visible en el perfil y confirmación de identidad | Interfaz y reautenticación | 7, 8 | |
| Profesor: eliminar o anonimizar y explicar el motivo | Fases actuales e información veraz | 9 | Validación jurídica |
| Profesor: notificación real | Cola y guion | 5, 10 | **No cumple** hasta autorizar y validar un envío; hoy solo hacia el destinatario de prueba |
| Profesor: registro en la base y backend más frontend | Sí | 6 a 8 | |
| Profesor: cuánto tiempo se conservan | Texto | 9 | Sin plazos aprobados: cumplimiento a confirmar |

Referencia local no versionada: `.claude/skills/verificar-avance-proyecto-fwd/original-profesor.txt`, sección 3.8. Pide eliminación «al terminar»: con 7 días solo puede demostrarse con plazo corto en entorno sintético. Consultar si acepta la baja programada (Q6).

| RNF | Aplicación |
|---|---|
| RNF-02 | Titular desde la sesión; matriz por rol |
| RNF-03 | Eliminación verificable; correo mínimo, cifrado y temporal |
| RNF-06, RNF-14 | Reintentos; reaplicar bajas tras restaurar un respaldo |
| RNF-07 | Interfaz del lote 8 |
| RNF-08 | Capas, OpenAPI, ramas |
| RNF-09, RNF-11 | Pruebas y validación estricta |
| RNF-10 | Auditoría sin datos sensibles |

**ADR 0033 · Eliminación controlada de cuentas** (a escribir en el lote 4): decisión de §2 y §3 (incluida la protección de §3.4), estados, cola, avisos y auditoría; alternativas de 26 §12; qué reemplaza del 0027 («la baja es inmediata») y qué conserva. Sin cambios al 0028.

| Riesgo propuesto | Severidad | Mitigación |
|---|---|---|
| R133 baja vencida sin ejecutar (servidor suspendido o fallos repetidos) | Media | Ejecutar al arrancar, panel de vencidas, retraso máximo |
| R134 sesión y contraseña robadas piden la baja sin que el titular lo sepa por correo | Media | Aviso de solicitud (cuando el envío esté habilitado), aviso persistente, plazo y cancelación |
| R135 restaurar un respaldo revive cuentas o solicitudes | Media | Procedimiento de reaplicación tras restaurar **[validar jurídicamente]** |
| R136 dos caminos de baja durante la transición | Media | 410 en la ruta antigua y barrera en `env.js` |
| R137 correo cifrado temporal y pérdida o rotación de la clave | Baja | Caducidad, purga, etiqueta propia |
| R138 activación incompleta antes de la presentación | Alta | Interruptor, lotes 6 a 11 indivisibles al activar |
| R139 el plazo se percibe como obstáculo al derecho | Media | Informarlo antes; validar D3 y D4 |
| R140 el aplazamiento por último gestor retrasa el derecho o desactiva una organización | Media | Límite fijo, cancelable, panel de reemplazo; validar plazo |
| R141 baja de administrador detenida sin reemplazo tras una operación directa en la base | Baja | Panel de vencidas y procedimiento operativo |

Registrar además lo que cambie en R102 a R104.

## 13. Documentación por actualizar

ADR 0033 e índice; `08-arquitectura.md` si describe el flujo (no verificado); `10-plan-implementacion.md`; `22-modelo-de-datos.md`; `25-exposicion-de-la-api.md`; OpenAPI; `docs/legal/` y `docs/gobernanza/` (inventario y riesgos); guías de `docs/despliegue/` y plantillas `*.example`; `backend/README.md` y `README.md` (variables); estado en el documento 26 con enlace a este plan.

## 14. Preguntas

### Cerradas (dirección arquitectónica futura aprobada)

| # | Pregunta | Respuesta |
|---|---|---|
| Q1 | ¿Quién ejecuta definitivamente? | El sistema, al vencer el plazo autorizado; cancelable antes (§2) |
| Q2 | ¿Aplica a gestores y administradores? | Sí, a los tres roles, con protección del último administrador (§3.3, §3.4) |

### Abiertas

| # | Pregunta | Recomendación | Bloquea |
|---|---|---|---|
| Q3 | ¿Plazo de 7 días (D3), causales de retención (D5), eliminación inmediata (D4) y 72 h (D13)? **[validar jurídicamente]** | Parametrizar; no construir D4 ni D5 | Datos reales; 12 |
| Q4 | ¿Para D8 cuentan también consentimientos, solicitudes de privacidad y preferencias? Con el cambio de rol dejan de ser accesibles, pero todo asegurado tiene consentimientos y ninguno podría pasar a gestor | No contarlos y documentarlo | 1 |
| Q5 | ¿Retraso máximo aceptable de ejecución y quién vigila las vencidas? | 24 h, la responsable | 11 |
| Q6 | ¿El profesor acepta la baja programada con demostración de plazo corto, y basta un envío al buzón de prueba? | Consultar pronto | 11 |
| Q7 | ¿Gestores y administradores necesitan exportación antes de la baja? | Evaluar jurídicamente | Datos reales |
| Q8 | ¿Quién hace la validación jurídica (D11) y cuándo? | Antes de cualquier dato real | Datos reales |
| Q9 | ¿Se autoriza en su momento el envío de validación con Resend? | Pedirlo tras el lote 10 | Notificación real |
| Q10 | ¿Fecha de la presentación definitiva y de congelamiento? | Fijarla antes de empezar el lote 6 | Calendario |
| Q11 | Si nadie reemplaza al último gestor, ¿se desactiva la organización al vencer el límite? ¿Cuál es el límite? **[validar jurídicamente]** | Sí; 30 días | 4, 6 |
| Q12 | ¿Debe impedirse también que un cambio de acceso deje sin gestor a una organización activa? | No bloquear; advertir en el panel | 4 |
| Q13 | ¿Se envía además un correo al cancelar? | Sí en una fase posterior: ayuda a detectar cancelaciones ajenas | |

Dependencias nuevas de paquetes: ninguna prevista (cifrado y temporizadores de Node, `fetch` nativo).
