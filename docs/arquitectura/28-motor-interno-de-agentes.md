# 28 · Motor interno de agentes

> **Actualización 2026-12-11 (ADR 0038):** M05 sí cuenta ahora con catálogo del asegurado en `/asegurado/agentes`; las referencias históricas de este documento a su eliminación o redirección describen el estado anterior y quedan reemplazadas. La clasificación funcional (cinco internos, dos híbridos guiados y SeguroChat conversacional) no cambia la arquitectura compartida ni los activadores descritos aquí. La propuesta académica RF/HU y la ficha funcional enlazan desde `docs/agentes/`.

Decisión en `docs/adr/0034-agentes-como-motores-internos.md`. Complementa `23-motor-de-agentes.md` (motor, herramientas, memoria), que no se reemplaza. **Estado (2026-12-09): ADR 0034 «Aceptado (autorizado por la responsable el 2026-12-09)»: motores internos activados por eventos, con ejecución posterior a la respuesta, persistente, acotada y recuperable. Implementado en local (rama Ana) y probado solo con `LLM_PROVIDER=simulated`; nada está validado con DeepSeek** (ver `23` encabezado y `docs/auditoria/calidad/2026-12-09-motor-interno-agentes.md`). Las secciones describen lo realmente implementado; las diferencias con el diseño inicial están en el §18.

## 1. Revisión del estado actual

- Backend CommonJS/Express 5/Sequelize/PostgreSQL. `insurance-intelligence/` contiene el motor (`agents/runtime.js`, `definitions.js`, `limits.js`, `meter.js`), las puertas a los agentes (`policy-reader.service.js`, `answer.service.js`, `advisor.service.js`, `chat.service.js`), el historial (`interaction.service.js`, `ai_interactions` + `ai_citations`, contenido cifrado) y las barreras (`assertCanRun`: rol, proveedor, cifrado, consentimiento, cuota).
- **Estado anterior a ADR 0034:** los agentes se activaban con `POST /api/ai/<agente>` y la interfaz los presentaba como catálogo (`GET /api/ai/agents`). Esa superficie API se retiró en favor de endpoints de negocio. **Estado actual tras ADR 0038:** la página M05 `AgentsPage.tsx` y la entrada «Agentes IA» existen; el catálogo accede a flujos de negocio ya existentes.
- Ya existen y se reutilizan: `agent_runs` (traza: agente, `stop_reason`, tokens, `latency_ms`, `is_simulated`, `steps` con herramientas), `agent_memories`, `ai_interactions.result_encrypted`, `ai_citations`, `ai_provider_attempts` (`charged_nano` por agente), `ai_budget`, `ai_quota_usage`, `document_processing_jobs` (lectura de póliza: intentos máx. 3, `stale` a 5 min), `extracted_clauses` con `superseded_at` (ADR 0033), `agents/sources.js` (huellas de fuentes), `buildAccessContext(auth)` para construir el contexto del titular.
- `reader.analyze` ya es idempotente por documento (`claimReadingJob`) y no repite la lectura si el análisis existe salvo `reprocess`.

## 1 bis. Arquitectura de los ocho motores

Los ocho agentes comparten un único motor (`agents/runtime.js`); lo que los diferencia es su definición (instrucciones versionadas, herramientas, límites, memoria) y el proceso de negocio que los activa. Los eventos de negocio mantienen las ejecuciones internas; las acciones explícitas y SeguroChat se inician desde el asegurado. M05 da acceso al catálogo y a esos recorridos sin reemplazar los eventos.

### Diagrama de interacción módulos de negocio <-> agentes

```mermaid
flowchart LR
  subgraph NEG["Módulos de negocio (sin dependencia de IA)"]
    POL["insurance-policies: pólizas y versiones"]
    CLM["claims-tracking: trámites y documentos"]
    FIN["insurance-finance: gastos"]
    CON["identity-access: consentimiento y baja"]
  end
  subgraph INT["insurance-intelligence"]
    OBX["agent-outbox.service: INSERT en agent_events (misma transacción)"]
    EVT["agent-events.service: emitSafely, tras el commit"]
    ORQ["orchestration: agent-jobs, guards, reconciler"]
    HND["handlers: un manejador por agente"]
    RUN["agents/runtime.js: motor compartido"]
    RES["results.service: agent_results"]
  end
  PRV["deepseek.service: única puerta al proveedor"]
  DB[("PostgreSQL: agent_events, agent_jobs, agent_results, agent_runs, ai_interactions, ai_budget")]
  POL --> OBX
  CLM --> OBX
  OBX --> DB
  POL --> EVT
  CLM --> EVT
  FIN --> EVT
  EVT --> ORQ
  ORQ <--> DB
  ORQ --> HND
  HND --> RUN
  RUN --> PRV
  RUN -- "herramientas de solo lectura" --> POL
  RUN -- "herramientas de solo lectura" --> CLM
  RUN -- "herramientas de solo lectura" --> FIN
  HND --> RES
  RES --> DB
  CON -- "cancelForUser, eraseOwn" --> ORQ
  CHAT["Mensaje del titular: SeguroChat"] --> RUN
```

Reglas de dirección: negocio nunca importa IA salvo las dos APIs públicas (`agent-outbox.service`, `agent-events.service`); los agentes leen negocio solo mediante herramientas de solo lectura (nunca escriben); el proveedor solo se alcanza desde `deepseek.service`.

### Activadores, cola persistente y recuperación (resumen)

- **Activadores:** lista cerrada de eventos (§5). Los automáticos con sujeto persistente (póliza creada o con versión nueva, análisis confirmado, trámite creado, documento asociado, cambio de estado) se registran en `agent_events` en la transacción del servicio de dominio; los explícitos (análisis solicitado, estimación, finanzas) se ejecutan en línea porque su entrada no se almacena. Ningún `GET` activa IA.
- **Cola persistente:** `agent_jobs` (PostgreSQL, `FOR UPDATE SKIP LOCKED`), idempotente por `(user_id, agent, idempotency_key)`, con lote acotado (`AGENT_JOBS_DRAIN_BATCH`), máximo 3 intentos y sin temporizadores ni demonio (§4).
- **Recuperación:** (1) reconciliador determinista de la bandeja y red de seguridad, al arrancar y al inicio de cada vaciado (ventana de 24 h, lotes de 20 y 10, solo titulares con consentimiento); (2) arrendamiento de 90 s con **token de cerco** (`lease_token`): un trabajo desplazado no escribe estado ni resultado; (3) `recover()` de huérfanos y `bootstrap()` al arrancar. Un evento ya no se pierde entre el commit y el encolado.
- **Herramientas:** catálogo cerrado de solo lectura por agente (§8); el modelo solo propone, el código ejecuta, valida argumentos con Zod y delimita por titular. **Memoria:** corta (`chat_messages`, SeguroChat) y episódica por titular y agente (`agent_memories`), aislada y borrable (ADR 0032).
- **Ciclo de decisiones:** en cada turno el modelo elige una herramienta, cerrar o abstenerse; el código aplica los límites (decisiones propias, tope global de 7, 10 llamadas, tokens, 60 s y USD) y `RECOVERY_LIMIT` (§13), valida citas literales, cifras y lenguaje, y decide qué se persiste (§8 y §7).
- **Seguridad:** propiedad en servidor (ajeno -> 404; gestor y administrador -> 403), consentimiento revalidado al encolar, al reclamar y por decisión, datos del PDF como dato y nunca instrucción, contenido cifrado en `ai_interactions`, panel de administración sin contenido, baja de cuenta con `eraseOwn` (§6, §10, §12).
- **Presupuesto:** reserva atómica por llamada en `ai_budget` más el libro externo (`AI_EXTERNAL_LEDGER_FILE`); tope total USD 0,10; reserva del 20 % que las activaciones automáticas no consumen; la reserva por ejecución no cambió (peor caso teórico USD 0,0894912) (§6 y `24` §6.3).
- **Trazabilidad:** cada trabajo guarda `run_id` (-> `agent_runs`: herramientas, tokens, `stop_reason`, `is_simulated`) e `interaction_id` (-> contenido cifrado y citas); el costo está en `ai_provider_attempts` (`charged_nano` por agente). El panel agrega sin contenido (§10).

## 2. Estructura de carpetas y archivos

```
backend/src/modules/insurance-intelligence/
  orchestration/                      NUEVO
    agent-jobs.service.js             API pública: emitSafely, runInline, view/views, drain, recover, bootstrap, cancelForUser, eraseOwn
    job-queue.js                      encolar, reclamar (SKIP LOCKED, token de cerco `lease_token`), arrendamiento, recuperar huérfanos, requeue, cancelar, eraseOwn
    outbox.js                         bandeja de salida transaccional: record (en la transacción del dominio), markProcessed, cancelPendingForUser, eraseOwn
    reconciler.js                     reconciliador determinista: bandeja -> trabajos y red de seguridad (acotado, 24 h, solo con consentimiento)
    triggers.js                       catálogo evento -> plan (agentes, sujeto, material de huella, ¿en línea?)
    input-hash.js                     huellas canónicas por agente
    guards.js                         consentimiento, cuota automática, reserva de presupuesto, cierre sin llamada
    objectives.js                     objetivos internos versionados (perfil de coberturas, de exclusiones, orientación del trámite)
    constants.js                      listas cerradas: agentes de trabajo, motivos de omisión, códigos de error permitidos, estados terminales
    job-context.js                    contexto de sistema para trabajos y estado del resultado
    results.service.js                persistir/sustituir resultados, leer el último vigente, convertirlo en `data` de cada `kind`
    handlers/                         un manejador por agente: plan() (sujeto, huella, omisión) y execute()
      index.js · common.js            registro de manejadores; resultados sin llamada o degradados
      policy-reader.handler.js        envuelve reader.analyze (misma ruta de código que el análisis explícito)
      profile.handler.js              fábrica común de coverage.handler.js y exclusion.handler.js (cláusulas vigentes)
      document-check.handler.js       advisor.checkClaimDocuments; sin faltantes -> sin llamada al modelo
      claim-assistant.handler.js      answers.askClaimAssistant con objetivo interno
      claim-context.js                carga del trámite y huellas de requisitos/documentos
      financial.handler.js            advisor.financialInsights
      cost.handler.js                 advisor.explainCost
    ai-engine-metrics.service.js      agregados reales para el panel de administración
  agent-job.model.js                  NUEVO (modelo Sequelize de agent_jobs)
  agent-result.model.js               NUEVO (modelo de agent_results)
  agent-events.service.js             NUEVO: API pública hacia otros módulos (emitSafely, getEngineOverview)
  agent-outbox.service.js             NUEVO: API pública ligera hacia los servicios de dominio (recordEvent, dentro de su transacción)
  agent-orchestration.service.js      NUEVO: API pública de ciclo de vida (cancelForUser, eraseOwn, bootstrap)
  business.routes.js · business.service.js · business.schema.js   NUEVO: lecturas y solicitudes de negocio (se montan en /api/policies, /api/claims, /api/finance, /api/documents)
  intelligence.routes.js              MODIFICADO: retira el catálogo y los POST por agente (§9)
backend/src/database/migrations/20261217000001-create-agent-jobs-and-results.js   NUEVO, reversible
backend/src/database/migrations/20261217000002-agent-events-outbox-and-lease-token.js   NUEVO, reversible (agent_events + agent_jobs.lease_token)
```

Responsabilidades: las **rutas** validan sesión, rol y Zod y emiten el evento; `agent-jobs.service` decide, encola y ejecuta; los **manejadores** adaptan el trabajo al servicio de agente existente (no duplican lógica); `results.service` es el único que lee y escribe `agent_results`.

## 3. Modelo de datos

Migración `20261217000001-create-agent-jobs-and-results.js`, patrón de `20261214000001-create-agent-runtime.js` (una transacción, SQL explícito, `down` reversible). Se replica el disparador que rechaza escrituras tras la baja de cuenta (RF-17) y se añade `eraseOwn` a la baja del titular, porque `users` se anonimiza y no se borra.

### `agent_jobs`

**La tabla no guarda la entrada del trabajo** (ni filtros, ni escenario, ni texto): solo sujeto, huella, estado y códigos. Si el trabajo no se puede reconstruir desde el sujeto (finanzas, estimación, `analysis_requested`), solo se ejecuta en línea (§4).

| Campo | Tipo | Restricciones y motivo |
|---|---|---|
| `id` | UUID | PK, `gen_random_uuid()` |
| `user_id` | UUID | NOT NULL, FK `users` ON DELETE CASCADE |
| `agent` | VARCHAR(24) | NOT NULL, CHECK en los siete agentes de trabajo (sin `seguro_chat`: es conversacional y se traza solo en `agent_runs`) |
| `trigger_event` | VARCHAR(40) | NOT NULL, CHECK en el catálogo del §5 |
| `trigger_mode` | VARCHAR(10) | NOT NULL, CHECK `('automatic','explicit')`; el tope automático cuenta solo `automatic` |
| `subject_type` | VARCHAR(20) | NOT NULL, CHECK `('policy_version','claim','finance_scope','policy')` |
| `subject_id` | UUID | NULL para `finance_scope` |
| `subject_key` | VARCHAR(64) | NOT NULL DEFAULT '' (huella del filtro en finanzas; escenario en estimación) |
| `policy_id`, `policy_version_id` | UUID | NULL, FK `ON DELETE CASCADE` (igual que `agent_runs`) |
| `agent_version` | VARCHAR(40) | NOT NULL (`policy-reader.v5`…): cambiar instrucciones invalida la caché |
| `input_hash` | CHAR(64) | NOT NULL, huella de la entrada (§6) |
| `idempotency_key` | CHAR(64) | NOT NULL; `sha256(agent ‖ agent_version ‖ subject_type ‖ subject_id ‖ subject_key ‖ input_hash)` |
| `status` | VARCHAR(10) | NOT NULL, CHECK `('queued','running','succeeded','skipped','failed')` |
| `skip_reason` | VARCHAR(30) | CHECK de lista cerrada: `CONSENT_REQUIRED`, `CONSENT_REVOKED`, `QUOTA`, `AUTO_LIMIT`, `BUDGET`, `NO_SOURCES`, `NO_DATA`, `NO_REQUIREMENTS`, `NOT_CONFIRMED`, `TERMINAL_STATE`, `RESULT_CURRENT`, `AI_DISABLED` |
| `attempts` | SMALLINT | NOT NULL DEFAULT 0, CHECK `0..max_attempts` |
| `max_attempts` | SMALLINT | NOT NULL DEFAULT 3 (`AGENT_JOBS_MAX_ATTEMPTS`) |
| `parent_job_id` | UUID | NULL, FK `agent_jobs` ON DELETE SET NULL (DocumentCheck -> ClaimAssistant) |
| `run_id` | UUID | NULL, FK `agent_runs` ON DELETE SET NULL (reutiliza la traza) |
| `interaction_id` | UUID | NULL, FK `ai_interactions` ON DELETE SET NULL |
| `error_code` | VARCHAR(40) | NULL, solo códigos de `AppError` o `JOB_ORPHANED`/`PROCESSING_ERROR`; nunca mensajes ni texto del proveedor |
| `locked_by` | UUID | NULL (identificador del proceso que lo reclamó) |
| `lease_token` | UUID | NULL. Token de cerco: se estrena en cada reclamo (`gen_random_uuid()`); todo cierre y toda escritura de resultado exige el token vigente. Se pone a NULL al cerrar o recuperar (migración 20261217000002) |
| `lease_expires_at` | TIMESTAMPTZ | CHECK `status <> 'running' OR lease_expires_at IS NOT NULL` |
| `started_at`, `finished_at` | TIMESTAMPTZ | NULL |
| `created_at`, `updated_at` | TIMESTAMPTZ | NOT NULL DEFAULT now() |

Restricciones e índices:

- `UNIQUE (user_id, agent, idempotency_key)`: un evento repetido (doble clic, reintento HTTP, evento duplicado) colapsa en el mismo trabajo con `INSERT … ON CONFLICT DO NOTHING RETURNING`.
- `CHECK (status IN ('succeeded','skipped','failed') OR finished_at IS NULL)`.
- Índice parcial `agent_jobs_pending_idx ON (created_at) WHERE status IN ('queued','running')` (cola y recuperación).
- `agent_jobs_user_idx (user_id, created_at DESC)` (tope automático y lectura de estado).
- `agent_jobs_subject_idx (subject_type, subject_id)`.

### `agent_results`

Índice de resultados vigentes. **El contenido y las citas no se duplican**: viven en `ai_interactions.result_encrypted` y `ai_citations`.

| Campo | Tipo | Notas |
|---|---|---|
| `id` | UUID PK | |
| `user_id` | UUID | NOT NULL, FK `users` CASCADE |
| `agent` | VARCHAR(24) | NOT NULL, CHECK como arriba |
| `subject_type`, `subject_id`, `subject_key` | igual que `agent_jobs` | |
| `result_key` | VARCHAR(64) | NOT NULL DEFAULT 'current'; en `cost_advisor` es la huella del escenario (varias estimaciones vigentes) |
| `policy_id`, `policy_version_id` | UUID | NULL, FK CASCADE |
| `interaction_id` | UUID | NOT NULL, FK `ai_interactions` **ON DELETE CASCADE** |
| `job_id` | UUID | NULL, FK `agent_jobs` ON DELETE SET NULL |
| `agent_version`, `input_hash` | | para `stale` y caché |
| `status` | VARCHAR(20) | CHECK `('answered','insufficient_info','provider_error','no_call')`; solo `answered`/`no_call` con contenido útil |
| `mode` | VARCHAR(10) | `live`/`simulated`/`none` |
| `superseded_at` | TIMESTAMPTZ | NULL = vigente |
| `created_at` | TIMESTAMPTZ | NOT NULL DEFAULT now() |

- Índice único parcial `agent_results_current_uk ON (user_id, agent, subject_type, subject_id, subject_key, result_key) WHERE superseded_at IS NULL`.
- `agent_results_interaction_idx (interaction_id)`.
- **Versionado.** Al registrar un resultado nuevo, en la misma transacción, el vigente se marca `superseded_at = now()` y se inserta el nuevo. No se borra nada: las citas del resultado antiguo siguen resolviendo a su cláusula (incluso sustituida, ADR 0033) y la exportación del titular (`/api/privacy/export`) las incluye junto con el resto de `ai_interactions`. La baja de cuenta borra `ai_interactions` (cascada a `agent_results` y `ai_citations`) y `agent_jobs`.
- Un resultado cuyo `policy_version_id` ya no tenga las mismas cláusulas vigentes se considera `stale` (§6); no se sustituye hasta que se solicite o se active un evento.

### `agent_events` (bandeja de salida transaccional)

Migración `20261217000002-agent-events-outbox-and-lease-token.js`. El servicio de dominio inserta la fila **en la misma transacción** que el cambio de negocio; si la transacción se revierte, el evento tampoco existe, y si se confirma, el evento no se pierde aunque el proceso cierre antes de encolar. Solo ids, tipo y huella: nunca contenido del titular.

| Campo | Tipo | Notas |
|---|---|---|
| `id` | UUID | PK |
| `user_id` | UUID | NOT NULL, FK `users` ON DELETE CASCADE; el disparador `agent_events_open_account` rechaza inserciones tras la baja (RF-17) |
| `event` | VARCHAR(40) | CHECK en `policy_created`, `policy_version_added`, `analysis_confirmed`, `claim_created`, `claim_document_attached`, `claim_status_changed` |
| `subject_type` | VARCHAR(20) | CHECK `('policy_version','claim')` |
| `subject_id` | UUID | NOT NULL |
| `policy_id` | UUID | NULL (sin FK: solo referencia) |
| `fingerprint` | CHAR(64) | NOT NULL; huella del evento y su detalle (p. ej. el nuevo estado del trámite) |
| `status` | VARCHAR(10) | CHECK `('pending','processed','failed','cancelled')` |
| `attempts` | SMALLINT | >= 0; el reconciliador deja de intentar a los 5 |
| `processed_at`, `created_at`, `updated_at` | TIMESTAMPTZ | `processed` exige `processed_at` |

`UNIQUE (user_id, event, subject_type, subject_id, fingerprint)` (idempotencia); índice parcial `agent_events_pending_idx ON (created_at) WHERE status = 'pending'`; `agent_events_user_idx (user_id, created_at DESC)`. Ciclo: `pending` -> `processed` (la vía directa o el reconciliador lo convirtieron en trabajos), `failed` (sujeto inexistente, 5 intentos o más de 24 h sin consentimiento) o `cancelled` (revocación del consentimiento). Lo cerrado se purga a los 7 días. Solo se escribe si `AGENT_JOBS_ENABLED`.

### Modelo entidad-relación de la orquestación

```mermaid
erDiagram
  users ||--o{ agent_events : "user_id"
  users ||--o{ agent_jobs : "user_id"
  users ||--o{ agent_results : "user_id"
  agent_jobs |o--o{ agent_jobs : "parent_job_id (cadena)"
  agent_runs |o--o{ agent_jobs : "run_id"
  ai_interactions |o--o{ agent_jobs : "interaction_id"
  ai_interactions ||--o{ agent_results : "interaction_id (cascada)"
  agent_jobs |o--o{ agent_results : "job_id"
  policies |o--o{ agent_jobs : "policy_id"
  policy_versions |o--o{ agent_jobs : "policy_version_id"
  agent_events {
    uuid id PK
    uuid user_id FK
    varchar event
    varchar subject_type
    uuid subject_id
    uuid policy_id
    char fingerprint
    varchar status
    smallint attempts
    timestamptz processed_at
  }
  agent_jobs {
    uuid id PK
    uuid user_id FK
    varchar agent
    varchar trigger_event
    varchar trigger_mode
    varchar subject_type
    uuid subject_id
    char input_hash
    char idempotency_key
    varchar status
    varchar skip_reason
    smallint attempts
    uuid parent_job_id FK
    uuid run_id FK
    uuid interaction_id FK
    uuid lease_token
    timestamptz lease_expires_at
  }
  agent_results {
    uuid id PK
    uuid user_id FK
    varchar agent
    varchar subject_type
    uuid subject_id
    varchar result_key
    uuid interaction_id FK
    uuid job_id FK
    char input_hash
    varchar status
    varchar mode
    timestamptz superseded_at
  }
```

Relación lógica (sin FK): un `agent_events` se convierte en uno o varios `agent_jobs` del mismo sujeto (`subject_type` + `subject_id`); un `agent_jobs` exitoso produce como mucho un `agent_results` vigente por `(agent, sujeto, result_key)`. El diccionario completo de columnas, restricciones e índices, generado del catálogo real, está en `22-modelo-de-datos.md`.

`down` (migración 1): `DROP TABLE agent_results; DROP TABLE agent_jobs;` (más el disparador y la función). `down` (migración 2): `DROP TABLE agent_events` y `ALTER TABLE agent_jobs DROP COLUMN lease_token`. No alteran `agent_runs`, `ai_interactions` ni ninguna tabla previa. No se añaden columnas a tablas existentes salvo `agent_jobs.lease_token` (tabla propia).

## 4. Ciclo de un trabajo

```mermaid
flowchart TD
  E["Servicio de dominio: cambio + INSERT en agent_events (misma transacción)"] --> M["Ruta tras el commit: emitSafely"]
  REC["Reconciliador: al arrancar y en cada vaciado"] -.-> G
  M --> P{¿Evento del catálogo?}
  P -- no --> X[no hace nada]
  P -- sí --> G{Guardas: IA activa · consentimiento · sujeto propio · fuentes}
  G -- falla --> S[trabajo skipped con motivo, o sin fila si es RESULT_CURRENT implícito]
  G -- ok --> H{¿Resultado vigente con la misma huella?}
  H -- sí --> S
  H -- no --> Q[INSERT queued ON CONFLICT DO NOTHING]
  Q --> D[setImmediate drain]
  D --> C[reclamar con SKIP LOCKED: running, attempts+1, lease 90 s]
  C --> R[revalidar consentimiento · cuota automática · reserva de presupuesto]
  R -- falla --> S
  R -- ok --> A[manejador -> servicio del agente -> runtime.js]
  A -- final/abstención --> OK[persistir resultado + succeeded + encadenar hijos]
  A -- error --> F[failed con error_code; 'running' siempre se cierra]
```

- **Emitir** (`emitSafely(ctx, event, payload)`): nunca lanza; captura el error, lo registra saneado y devuelve `{ queued, skipped: [motivos] }`. La operación de negocio ya está confirmada.
- **Vaciar** (`drain({ max })`): ejecuta secuencialmente, como máximo `AGENT_JOBS_DRAIN_BATCH` (3) trabajos y termina. Solo toma eventos **de cola** (automáticos y «actualizar»); nunca los en línea. Si el lote se agotó y aún quedan trabajos en cola, programa **una continuación acotada** (`setImmediate`); no es bucle ni temporizador (§18). Una instancia de vaciado por proceso (bandera en memoria); la concurrencia hacia el proveedor sigue acotada por `AI_MAX_CONCURRENCY`. Otro proceso podría vaciar a la vez: `SKIP LOCKED` evita el doble reclamo.
- **Reclamar:** `UPDATE agent_jobs SET status='running', attempts=attempts+1, locked_by=:pid, lease_expires_at=now()+interval '90 seconds', lease_token=gen_random_uuid(), started_at=coalesce(started_at,now()) WHERE id=(SELECT id FROM agent_jobs WHERE status='queued' ORDER BY created_at FOR UPDATE SKIP LOCKED LIMIT 1) RETURNING *`. El arrendamiento (90 s) supera el tope global de ejecución (60 s, `GLOBAL.durationMs`) con margen; no hace falta latido.
- **Recuperación de huérfanos** (`recover()`): `UPDATE … SET status = CASE WHEN attempts >= max_attempts THEN 'failed' ELSE 'queued' END, error_code='JOB_ORPHANED', lease_expires_at=NULL WHERE status='running' AND lease_expires_at < now()`. Se ejecuta en `bootstrap()` al arrancar el servidor (que además retoma lo encolado) y al comienzo de cada `drain`. El panel de administración solo lee: cuenta los huérfanos, no los recupera. Un trabajo en línea huérfano (su entrada vivía solo en memoria) pasa a `failed/JOB_ORPHANED`, igual que uno en línea que lleve más de 5 minutos en cola. Un huérfano pudo haber gastado: por eso cuenta como intento y el tope de 3 acota el gasto.
- **Bandeja de salida (outbox):** los servicios de dominio (`policy.service`, `claims.service`) llaman a `agent-outbox.service.recordEvent` **dentro de su transacción**; la ruta, tras el commit, llama a `emitSafely`, y si la conversión directa termina sin error marca el evento `processed` (`outbox.markProcessed`). Si el proceso cierra entre ambos pasos, el evento sigue `pending` y lo toma el reconciliador.
- **Reconciliador** (`reconcile()`, al arrancar y al inicio de cada vaciado, con un mínimo de 30 s entre pasadas por proceso; nunca lanza ni llama al modelo): (1) convierte hasta 20 eventos `pending` (de menos de 24 h, titular activo con consentimiento vigente) usando `registerAll`, con idempotencia y guardas normales; (2) red de seguridad de hasta 10 sujetos por tipo: análisis confirmado sin resultado vigente ni trabajo de Coverage/Exclusion, y trámite con cambio de estado sin trabajo posterior (tras una espera de 5 min que deja actuar a la vía directa), respetando `AGENT_AUTO_DAILY_LIMIT`. Caduca lo pendiente de más de 24 h y purga lo cerrado a los 7 días.
- **Fencing:** `claim` genera un `lease_token` nuevo; `finish`, `saveResult` (en la misma transacción que el cierre) y la comprobación `holdsLease` previa a la llamada exigen ese token. Si el arrendamiento venció y `recover()` reasignó el trabajo, el ejecutor original recibe `fenced`: no cambia el estado, no persiste resultado y no llama al modelo. Esto evita resultados dobles o desplazados.
- **`run_id` enlazado:** el cierre (`succeeded` o `failed`) guarda `run_id` e `interaction_id`; un trabajo sin llamada al modelo (resultado determinista) los deja nulos o solo con `interaction_id`.
- **Cadenas:** DocumentCheck y, al terminar (con `succeeded` o con un cierre determinista sin llamada), crea el trabajo de ClaimAssistant con `parent_job_id`. Coverage y Exclusion son independientes entre sí. Un hijo no se crea si el padre falló o se omitió por consentimiento, cuota o presupuesto.
- **En línea** (`runInline(ctx, event, payload)`): para `analysis_requested`, `cost_estimate_requested` y `finance_insights_requested` (el titular espera). «Actualizar» (`insights_refresh_requested`, `claim_insights_refresh_requested`) **encola** y responde 202; no es en línea. Usa la misma fila de trabajo y el mismo manejador, pero la ejecuta dentro de la solicitud y devuelve el resultado. Una sola ruta de código para ambos modos.
- **Revocación de consentimiento:** `ai-consent.service` llama a `cancelForUser(userId)`, que pasa a `skipped/CONSENT_REVOKED` los trabajos `queued` del titular. Un trabajo ya `running` se detiene por la revalidación previa a cada decisión del motor (comportamiento actual, ADR 0032).
- **Reintento:** explícito (el titular pulsa «Actualizar»/«Reintentar»): `requeue` reabre un trabajo `failed` o `skipped` solo si `attempts < max_attempts` (3). Una omisión transitoria (consentimiento, cuota, presupuesto, IA apagada) también se reabre con un evento automático posterior. El intento se devuelve si el proveedor no estuvo disponible sin gasto.
- **Modo simulado y pruebas:** `AGENT_JOBS_INLINE=true` hace que el vaciado se espere dentro de `emitSafely` (determinista, sin `setImmediate`). `AGENT_JOBS_ENABLED=false` desactiva la orquestación automática (las solicitudes explícitas siguen funcionando); valor por defecto `false` en `demo` y producción hasta que se autorice (`true` en desarrollo, pruebas y manual).

## 5. Eventos de negocio y agentes

| Evento (`trigger_event`) | Dónde se emite | Agentes | Modo | Sujeto |
|---|---|---|---|---|
| `policy_created` | `POST /api/policies` (tras commit) | PolicyReader | automático, detrás de consentimiento | `policy_version` |
| `policy_version_added` | `POST /api/policies/:id/versions` | PolicyReader | automático | `policy_version` |
| `analysis_requested` | `POST /api/ai/policies/:p/versions/:v/analysis` (incl. `reprocess`) | PolicyReader | explícito, en línea | `policy_version` |
| `analysis_confirmed` | `POST /api/ai/…/analysis/confirm` (`intelligence.routes`) y `POST /api/policies/:p/versions/:v/confirm` (`policy.routes`) | CoverageAI, ExclusionAI (perfil) | automático, en cola | `policy_version` |
| `insights_refresh_requested` | `POST /api/policies/:p/versions/:v/insights/refresh` | CoverageAI, ExclusionAI | explícito | `policy_version` |
| `claim_created` | `POST /api/claims` | DocumentCheck -> ClaimAssistant | automático | `claim` |
| `claim_document_attached` | `POST /api/claims/:id/documents` | DocumentCheck -> ClaimAssistant | automático | `claim` |
| `claim_status_changed` | `PATCH /api/claims/:id` solo si cambia el estado; `PATCH …/requirements/:rid` solo si cambia «cumplido» | DocumentCheck -> ClaimAssistant | automático | `claim` |
| `claim_insights_refresh_requested` | `POST /api/claims/:id/insights/refresh` | DocumentCheck -> ClaimAssistant | explícito | `claim` |
| `finance_insights_requested` | `POST /api/finance/insights` | FinancialInsights | explícito, en línea | `finance_scope` |
| `cost_estimate_requested` | ~~`POST /api/policies/:p/cost-estimate`~~ (retirada el 2026-12-15: sin ruta HTTP; el evento y su manejador se conservan hasta una migración que los retire) | CostAdvisor | explícito, en línea | `policy` |
| Mensaje del asistente | `POST /api/ai/conversations/:id/messages` | SeguroChat (delega como hoy) | explícito, en línea | no usa `agent_jobs` |

**Eventos que NUNCA activan IA:** cualquier `GET` (navegar, recargar, abrir una pantalla, listar), inicio y cierre de sesión, concesión o revocación de consentimiento (no hay análisis retroactivo en lote: el titular solicita), edición de alias, número, fechas o datos no contractuales de la póliza, edición de notas, montos o descripción de un trámite sin cambio de estado, alta o borrado de un gasto personal (el resultado se marca `stale`; el titular decide actualizar), lectura de notificaciones, recordatorios de n8n, acciones de gestor y administrador, borrado de memoria o conversación, verificación de una cita (`pages/:n`), carga de un documento que no es de póliza ni de trámite, y cualquier evento de otro titular.

**ClaimAssistant no se activa** en estados terminales del trámite (`TERMINAL_STATE`) ni sin póliza con versión vigente. **DocumentCheck** sin requisitos confirmados (`NO_REQUIREMENTS`) no llama al modelo.

### Sin llamadas artificiales a un LLM

El diseño añade una guarda `noCall` por agente: si el resultado se puede dar sin generar texto, se entrega con `mode: 'none'` y `status: 'no_call'`, sin cuota ni presupuesto. Ejemplos: DocumentCheck sin faltantes (la comprobación determinista dice «completo»), FinancialInsights sin gastos ni abonos (`NO_DATA`), Coverage/Exclusion sin cláusulas vigentes de sus tipos (`NO_SOURCES`, ya implementado en `execute.hasSources`), CostAdvisor cuando faltan parámetros de póliza (devuelve la solicitud de datos). CRUD, SQL y cálculos de importes **no** se presentan como agentes.

## 6. Control del gasto

1. **Lista cerrada** de eventos (§5).
2. **Huella de entrada** (`input-hash.js`, SHA-256 sobre JSON canónico, sin contenido de usuario):

   | Agente | Material de la huella |
   |---|---|
   | PolicyReader | `documents.sha256`, `versionId`, `agent_version`; el reanálisis explícito añade el contador de intentos del documento |
   | Coverage / Exclusion | huella de las cláusulas **vigentes** de sus tipos (`sources.js`: ids + `confirmed_at`), objetivo interno, `agent_version` |
   | DocumentCheck | `claimId`, estado, requisitos (id + cumplido), documentos asociados (id + categoría + `created_at`) |
   | ClaimAssistant | `claimId`, estado, último paso del historial, huella de requisitos, `id` del resultado de DocumentCheck |
   | FinancialInsights | filtro canónico + agregados por moneda y mes (recuento, suma, `max(updated_at)`) |
   | CostAdvisor | importe, moneda, escenario normalizado, huella de las cláusulas económicas |
3. **Caché vigente:** si existe `agent_results` sin sustituir con la misma `input_hash` y `agent_version`, no se encola. Para eventos automáticos no se crea fila (evita inflar la tabla); para solicitudes explícitas la respuesta incluye `cached: true`.
4. **Idempotencia:** `idempotency_key` única por titular y agente.
5. **Consentimiento** (`ai-consent.service`): se comprueba al encolar, al reclamar y antes de cada decisión del motor. Sin consentimiento: `skipped/CONSENT_REQUIRED`, la pantalla ofrece activar la IA y solicitar.
6. **Cuota:** el motor sigue consumiendo un cupo diario por ejecución (`ai_quota_usage`). Además, `AGENT_AUTO_DAILY_LIMIT` (propuesto 12) acota las activaciones **automáticas** por titular en 24 h (`agent_jobs.trigger_mode='automatic'` con `attempts>0`), para que subir muchas pólizas no agote el cupo del Asistente (`AUTO_LIMIT`).
7. **Presupuesto:** el motor ya reserva y reconcilia en `ai_budget`. Los trabajos automáticos se omiten (`BUDGET`) si el presupuesto restante cae bajo la reserva `AGENT_AUTO_BUDGET_RESERVE_PCT` (propuesto 20 %), de modo que el Asistente y las solicitudes explícitas conserven fondos. Un trabajo no puede reintentarse más de `max_attempts`. El tope efectivo descuenta el gasto del libro externo (`AI_EXTERNAL_LEDGER_FILE`; falla cerrado si es ilegible). La reserva por ejecución no cambió: cada llamada reserva su propio peor caso (peor caso teórico de una ejecución USD 0,0894912) y el tope de USD 0,10 nunca es el límite activo (`24` §6.3).
8. **Intentos:** máximo 3 por trabajo; el contador de documento de PolicyReader (ADR 0033) sigue vigente; si el proveedor no estuvo disponible sin gasto se devuelve el intento, como hoy.
9. El reintento tras un fallo transitorio es **explícito** (botón «Reintentar» -> `…/refresh`) o por recuperación de huérfanos. No hay reintentos con temporizador.

## 7. Resultados y lecturas

`results.service.js` ofrece `saveResult` (transacción: sustituye y registra), `current`, `readStored` y `toData`; las lecturas públicas son `view`/`views` de `agent-jobs.service.js`, que calculan `stale` recalculando la huella (consulta local) sin llamar al modelo ni encolar.

### Contrato común `InsightView`

Contrato exacto compartido entre los paquetes B y C/D. Ningún campo expone nombres técnicos de agente al cliente asegurado: el cliente usa `kind` (clave funcional estable), no `agent`.

```ts
type InsightStatus =
  | "ready"              // hay resultado vigente
  | "queued"             // encolado o en ejecución
  | "not_started"        // sin análisis; se puede solicitar
  | "waiting_user"       // requiere una acción del titular (ver reason)
  | "unavailable"        // IA no disponible, cuota o presupuesto (reason)
  | "failed";            // falló; se puede reintentar

type InsightReason =
  | "CONSENT_REQUIRED" | "NOT_CONFIRMED" | "QUOTA" | "BUDGET" | "AI_DISABLED"
  | "NO_SOURCES" | "NO_DATA" | "NO_REQUIREMENTS" | "TERMINAL_STATE"
  | "PROVIDER_ERROR" | "ATTEMPTS_EXCEEDED";

interface InsightView<T> {
  kind: "coverage" | "exclusions" | "document_check" | "claim_guidance" | "financial" | "cost";
  status: InsightStatus;
  reason: InsightReason | null;
  stale: boolean;                 // los datos cambiaron desde que se generó
  generatedAt: string | null;     // ISO
  mode: "live" | "simulated" | "none" | null;
  canRequest: boolean;            // el titular puede pulsar «solicitar/actualizar»
  data: T | null;                 // contenido ya validado
}
```

`T` según `kind`: `coverage` y `exclusions` -> `{ points: Point[]; notFound: string[]; needsConfirmation: string[]; disclaimer: string }` (misma forma `Point` con `citations` que hoy devuelve `answer.service`); `document_check` -> `{ items: {requirementId: string; label: string; status: "present"|"missing"|"unknown"; note?: string; citations: Citation[]}[]; missingCount: number; disclaimer: string }`; `claim_guidance` -> `{ points: Point[]; nextSteps: { text: string; referenceDate: string | null }[]; needsConfirmation: string[]; disclaimer: string }` (`referenceDate` solo si procede de datos del trámite, validado por código, nunca inventada por el modelo); `financial` -> la forma actual de `FinancialInsights` más `filters`; `cost` -> `{ calculation; scenario; explanation: Point[] | null; disclaimer }`.

### Endpoints de lectura y solicitud (paquete B; clasificación `insured`, `Cache-Control: no-store`)

| Método y ruta | Módulo de pantalla | Respuesta | ¿Llama al modelo? |
|---|---|---|---|
| `GET /api/policies/:policyId/versions/:versionId/insights` | Mis pólizas | `{ policyVersion:{id,versionNumber}, analysis:{status,confirmed,errorCode}, coverage: InsightView, exclusions: InsightView }` | No |
| `POST /api/policies/:policyId/versions/:versionId/insights/refresh` | Mis pólizas | `202 { coverage: InsightView, exclusions: InsightView }` (encola); exige análisis confirmado | Encola (explícito) |
| ~~`POST /api/policies/:policyId/cost-estimate`~~ **(retirada 2026-12-15)** | Mis pólizas | `200 { estimate: InsightView<cost>, cached: boolean }`; cuerpo `{ amount: string, currency: "CRC"\|"USD", scenario?: string(≤300), versionId?: uuid }` | Sí, en línea |
| ~~`GET /api/policies/:policyId/cost-estimates`~~ **(retirada 2026-12-15)** | Mis pólizas | `{ estimates: { id, createdAt, amount, currency, mode, calculation }[] }` (últimas 5) | No |
| `GET /api/claims/:claimId/insights` | Reembolsos | `{ documentCheck: InsightView, guidance: InsightView }` | No |
| `POST /api/claims/:claimId/insights/refresh` | Reembolsos | `202 { documentCheck, guidance }` | Encola (explícito) |
| `GET /api/documents/insights` | Mis documentos | `{ items: { documentId, context: {type:"policy"\|"claim", policyId?, versionId?, claimId?}, status: InsightStatus, reviewedAt: string\|null }[] }` (estado de revisión por documento, una consulta agregada) | No |
| `GET /api/finance/insights?from&to&currency&policyId` | Finanzas | `{ filters, insights: InsightView<financial> }` | No |
| `POST /api/finance/insights` | Finanzas | cuerpo = filtros; `200 { filters, insights, cached }` | Sí, en línea |

Reglas: `:policyId`, `:versionId` y `:claimId` se validan con `getOwnVersion`/`claims.get` (ajeno -> 404); `POST` consumen el límite `consumption` existente; los `GET` no usan `consumption` ni disparan nada. Errores nuevos: `409 ANALYSIS_NOT_READY` (refresh sin análisis confirmado), `403 AI_CONSENT_REQUIRED` en `POST` (los `GET` devuelven `waiting_user/CONSENT_REQUIRED`, nunca error), `429 AI_QUOTA_EXCEEDED`/`RATE_LIMITED` y `503 AI_UNAVAILABLE` como hoy. El servicio de lectura calcula `stale` recalculando la huella (consulta local, sin modelo).

### Contratos internos entre paquetes A y B

```js
// orchestration/agent-jobs.service.js (A)  --  única superficie que B importa
emitSafely(ctx, event, payload)  -> Promise<{ queued: number, skipped: string[] }>   // nunca lanza
runInline(ctx, event, payload)   -> Promise<{ views: InsightView[], cached: boolean }> // lanza AppError de negocio
// también en agent-jobs.service.js
view(ctx, { kind, subjectType, subjectId, subjectKey? }) -> Promise<InsightView>
views(ctx, subjects[])           -> Promise<InsightView[]>
// agent-events.service.js: emitSafely y getEngineOverview (lo que importan las rutas de otros módulos)
// payload por evento: { policyId?, versionId?, claimId?, filters?, estimate? } (solo ids y valores validados por Zod en B)
// ai-engine-metrics.service.js (A)
getEngineOverview(ctx, { days: 1|7|30 }) -> Promise<EngineOverview>   // contrato del §10
```

## 8. Matriz académica por agente

Común: modelo `deepseek-flash` (o simulador, rotulado), bucle de `runtime.js`, límites de `limits.js`/`meter.js`, consentimiento revalidado, propiedad en servidor, datos delimitados y validación de salida (citas, cifras, lenguaje).

| Agente | Objetivo | Entradas -> salidas | Herramientas | Memoria | Decide el LLM | Controla el código | Activador interno |
|---|---|---|---|---|---|---|---|
| PolicyReader | Extraer cláusulas verificables de una versión de póliza | Páginas redactadas -> resumen y cláusulas con cita literal (quedan pendientes) | `consultar_documento`, `recuperar_analisis_anterior`, `leer_paginas`, `buscar_clausulas`, `consultar_memoria` | Episódica por versión; análisis previo | Qué páginas leer, qué cláusulas identificar, cuándo cerrar o abstenerse | Cita literal verificada contra la página leída, importes con respaldo, no finaliza con páginas sin leer, confirmación humana | `policy_created`, `policy_version_added`, `analysis_requested` |
| CoverageAI | Perfilar las coberturas vigentes | Cláusulas vigentes -> puntos citados | `consultar_poliza`, `buscar_clausulas`, `consultar_conocimiento`, `consultar_memoria` | Episódica propia | Qué cláusulas buscar y cómo explicarlas | Solo cláusulas vigentes, citas, lenguaje prohibido, sin confirmar cobertura | `analysis_confirmed`, `insights_refresh_requested` |
| ExclusionAI | Perfilar exclusiones, límites y plazos | Cláusulas vigentes -> puntos citados | `consultar_poliza`, `buscar_clausulas`, `consultar_memoria` | Episódica propia | Qué buscar; abstenerse si no hay relación | Citas; no decide si una exclusión aplica | igual |
| CostAdvisor | Estimar un gasto y explicarlo | Importe, moneda, escenario -> cálculo + explicación | `consultar_poliza`, `consultar_parametros`, `calcular_estimacion`, `consultar_memoria` | Escenarios | Qué datos faltan y cómo explicar | El cálculo es determinista (`cost-calculation.service`); valida que la explicación no añada cifras; sin garantía de pago | `cost_estimate_requested` |
| DocumentCheck | Explicar qué requisitos documentales faltan | Requisitos + documentos asociados (solo categoría y fecha) -> notas por requisito | `consultar_requisitos`, `consultar_documentos_asociados`, `verificar_faltantes`, `consultar_memoria` | Verificaciones | Qué requisitos explicar y cómo | La lista de faltantes es la autoridad; no lee el contenido de documentos; no aprueba | `claim_created`, `claim_document_attached`, `claim_status_changed` |
| ClaimAssistant | Orientar sobre pasos y fechas del trámite | Estado del trámite, requisitos, verificación documental -> puntos, próximos pasos | `consultar_reclamacion`, `consultar_poliza`, `buscar_clausulas`, `consultar_conocimiento`, `consultar_memoria` | Por reclamación | Qué orientar y en qué orden | No cambia estados ni presenta reclamos; `referenceDate` solo de datos del trámite; sin promesas de plazo o pago | tras DocumentCheck (misma cadena) |
| FinancialInsights | Explicar los indicadores del titular | Agregados por moneda y mes -> resumen y observaciones con fuente | `obtener_indicadores`, `comparar_periodos`, `consultar_memoria` | Filtros e indicadores | Qué períodos comparar y cómo contarlo | Cifras contra lo calculado; sin mezclar monedas ni recomendar | `finance_insights_requested` |
| SeguroChat | Responder en conversación | Mensaje + historial -> respuesta citada | Consulta y `delegar_agente` | Corto plazo (`chat_messages`) y episódica | Consultar, delegar o abstenerse | Antes del modelo: intenciones sociales y de seguridad locales; límites de delegación | Mensaje del titular (único conversacional) |

CostAdvisor, DocumentCheck y FinancialInsights son híbridos: el modelo decide qué consultar y explica; la aritmética y la lista de faltantes **no son razonamiento generativo** y no se presentan como tal (`23` §10 bis).

### Modelo, persistencia y reparto modelo/código por agente

Responsabilidad diferenciada: cada agente responde a **una** pregunta de negocio y no invade a otro (PolicyReader extrae cláusulas; Coverage y Exclusion las explican por tema; CostAdvisor estima un gasto; DocumentCheck lista faltantes; ClaimAssistant orienta el trámite; FinancialInsights explica el gasto personal; SeguroChat conversa y delega).

| Agente | Modelo | Persistencia | Lo que decide el modelo | Lo que decide el código |
|---|---|---|---|---|
| PolicyReader | `deepseek-flash` (o simulador rotulado) | Cláusulas pendientes (`extracted_clauses`), `document_processing_jobs`, `agent_jobs`, `agent_runs`, `ai_interactions` | Qué páginas leer y qué cláusulas identificar | Cita literal contra la página leída, importes con respaldo, confirmación humana |
| CoverageAI | igual | `agent_results` (kind `coverage`) -> `ai_interactions` cifrado + `ai_citations` | Qué cláusulas buscar y cómo explicarlas | Solo cláusulas vigentes confirmadas; citas; lenguaje; sin confirmar cobertura |
| ExclusionAI | igual | `agent_results` (kind `exclusions`) | Qué buscar o abstenerse | Citas; no decide si una exclusión aplica |
| CostAdvisor | igual | `agent_results` (kind `cost`, un resultado vigente por escenario) | Qué datos faltan y cómo explicar | **Cálculo determinista**; la explicación no puede añadir cifras |
| DocumentCheck | igual | `agent_results` (kind `document_check`) | Cómo explicar cada faltante | **La lista de faltantes**; sin faltantes no llama al modelo |
| ClaimAssistant | igual | `agent_results` (kind `claim_guidance`) | Qué orientar y en qué orden | Sin cambiar estados; fechas solo del trámite; sin promesas |
| FinancialInsights | igual | `agent_results` (kind `financial`) | Qué períodos comparar y cómo contarlo | **Totales y comparaciones calculados**; sin mezclar monedas |
| SeguroChat | igual | `chat_messages`, `agent_memories`, `agent_runs` (no usa `agent_jobs` ni `agent_results`) | Consultar, delegar o abstenerse | Intenciones sociales y de seguridad locales; límites de delegación |

## 9. Endpoints `/api/ai/*`

| Endpoint | Decisión |
|---|---|
| `GET/POST /api/ai/conversations`, `GET/DELETE /api/ai/conversations/:id`, `POST …/messages` | **Se conservan** (SeguroChat) |
| `GET/DELETE /api/ai/memory`, `DELETE /api/ai/memory/:id` | **Se conservan** (se muestran en Privacidad) |
| `GET /api/ai/interactions` | **Se conserva**; el cliente lo presenta como «Historial de uso de IA» en Privacidad, con etiquetas de usuario y sin ids ni nombres técnicos |
| `GET/POST /api/ai/policies/:p/versions/:v/analysis`, `…/analysis/confirm`, `…/pages/:n` | **Se conservan** (flujo de análisis, ADR 0002/0033; el `POST` pasa a ejecutarse como `analysis_requested`) |
| `GET /api/ai/agents` | **Se retira** (catálogo) |
| `POST /api/ai/coverage`, `/exclusions` | **Se retiran**; sustituidos por `…/insights` |
| `POST /api/ai/cost-advisor` | **Se reubicó** en `POST /api/policies/:p/cost-estimate`, retirada el 2026-12-15; hoy: `cost-calculations` y `…/explanation` |
| `POST /api/ai/document-check`, `POST /api/ai/claims/:id/document-check`, `POST /api/ai/claims/:id/assistant` | **Se retiran**; sustituidos por `/api/claims/:id/insights(/refresh)` |
| `GET /api/ai/financial-insights` | **Se reubica** en `GET/POST /api/finance/insights` |

Compatibilidad: `backend/tests/support/endpoint-matrix.js` clasifica cada ruta y una ruta sin clasificar rompe las pruebas. **Ya aplicado** (117 rutas; las seis con `model: true` son `POST …/messages`, `POST …/analysis`, `POST …/insights/refresh`, `POST …/cost-estimate`, `POST /api/claims/:id/insights/refresh` y `POST /api/finance/insights`; `GET /api/admin/ai-engine` es `platform_admin`). Texto de diseño original: eliminar las filas retiradas (líneas de `POST /api/ai/{claims…,cost-advisor,coverage,document-check,exclusions}` y `GET /api/ai/{financial-insights,agents}`) y añadir las nuevas con `access: ['insured']`; las que ejecutan o encolan IA llevan `model: true` (`POST …/insights/refresh`, `POST …/cost-estimate`, `POST /api/finance/insights`); las de solo lectura, sin `model`. Añadir `GET /api/admin/ai-engine` con `access: ['platform_admin']`. OpenAPI (`backend/openapi/seguria.openapi.json`): actualizar paths, `InsightView`, errores nuevos y marcar retiradas. Pruebas de exposición (`api-exposure.test.js`, `authorization*.test.js`) verifican 403 para gestor y administrador en las rutas de asegurado.

## 10. Panel «Motor de inteligencia artificial»

Sobre el panel técnico existente: `platform.service.js` (`getSystemOverview`, ya expone `aiConsumption`) y `PlatformAdminPage.tsx`. Nueva ruta en `adminRouter` (`organization.routes.js`): **`GET /api/admin/ai-engine?days=1|7|30`** (solo `platform_admin`, `no-store`), implementada en `orchestration/ai-engine-metrics.service.js` y llamada desde `platform.service.js` (un módulo usa solo el servicio público de otro). Lee exclusivamente datos reales; un agente sin ejecuciones muestra ceros, nunca cifras inventadas.

Fuentes: `agent_runs` (ejecuciones, `stop_reason`, `error_code`, `latency_ms`, tokens, `is_simulated`, herramientas de `steps` con `jsonb_array_elements` filtrando `kind='tool'`), `agent_jobs` (estados, `skip_reason`, `trigger_event`, huérfanos recuperados), `ai_provider_attempts` (costo `charged_nano` por `agent`; **verificar** que el proveedor simulado no genere filas con costo), `ai_budget` y `env.AI_BUDGET_USD`.

```ts
interface EngineOverview {
  windowDays: 1 | 7 | 30;
  provider: { configured: "deepseek" | "simulated" | "disabled"; mode: "live" | "simulated" | "disabled" };
  budget: { limitUsd: string; committedUsd: string; remainingUsd: string; autoReservePct: number };
  queue: { queued: number; running: number; orphanedRecovered: number; oldestQueuedAgeSec: number | null };
  agents: {
    agent: string;                                  // id técnico: el panel es de administración
    label: string;                                  // «PolicyReader»…
    kind: "model" | "hybrid";
    runs: number; succeeded: number; failed: number; successRate: number | null;
    origin: { live: number; simulated: number };    // real / simulado
    durationMs: { p50: number | null; p95: number | null };
    tokens: { input: number; output: number };
    costUsd: string;
    stopReasons: Record<string, number>;            // final, abstention, step_limit, tool_limit, ...
    errorCodes: { code: string; count: number }[]; // lista blanca de códigos, sin mensajes
    tools: { tool: string; calls: number; failed: number }[];
    jobs: { byStatus: Record<string, number>; skipReasons: Record<string, number>; byTrigger: Record<string, number> };
  }[];
  privacy: string;  // «Sin contenido de documentos, conversaciones, memoria ni prompts.»
}
```

Reglas de privacidad: ninguna consulta selecciona `result_encrypted`, `content_encrypted`, `chat_messages`, `steps` más allá de `kind='tool'` + `tool` + `ok`, ni identificadores de titular (solo conteos); `errorCodes` se filtra contra una lista blanca de códigos `AppError`; el texto `privacy` se mantiene y se amplía.

## 11. n8n (sin activar workflows)

Los tres workflows solo disparan endpoints firmados (HMAC, ±300 s, anti-repetición, idempotencia) y no contienen reglas ni llaman a DeepSeek (`automation/n8n-workflows/README.md`). **No se añade un cuarto workflow ni un endpoint de vaciado de la cola** (n8n pasaría a iniciar IA).

| Workflow | Papel en este diseño |
|---|---|
| 01 procesamiento de pólizas (cada 15 min) | **Sigue sin iniciar PolicyReader.** Notifica cuando termina una lectura (`listFinishedReadingJobs` sobre `document_processing_jobs`); como PolicyReader seguirá usando `claimReadingJob/finishReadingJob`, no requiere cambios. Gana valor: las lecturas automáticas terminan sin que el titular esté mirando y el aviso «revise y confirme» llega por correo |
| 02 recordatorios de trámites (diario 08:00) | Sin cambios de workflow. **Opcional, fase posterior:** el servicio que genera el aviso podría indicar «tiene próximos pasos en SegurIA» si existe un `claim_guidance` vigente (lectura de `agent_results`, sin llamar al modelo). El correo no incluye el contenido generado, solo un enlace a la pantalla (privacidad por defecto) |
| 03 recordatorios de renovación (diario 08:15) | Sin cambios |

La idempotencia de los avisos y el registro de ejecuciones (ADR 0026) no cambian. La idempotencia del motor es propia (`agent_jobs.idempotency_key`), independiente de la firma HMAC.

## 12. Perfil gestor

**Sin cambios, justificado.** `/api/ai` y los endpoints nuevos son `requireRole('insured')` con `ownerScope`; el gestor no tiene acceso y no se crean endpoints que expongan `individual_policy` o `personal_private` (AGENTS.md). Los agentes ya consumen SegurIA Knowledge solo publicado y visible, que el gestor administra por sus rutas existentes. El panel del administrador agrega conteos sin identificar titulares. Ampliar algo para el gestor (por ejemplo estadísticas de uso por aseguradora) excede el alcance y exigiría su propio ADR con umbral de cohorte (`canPublishAggregate`).

## 13. Análisis de `RECOVERY_LIMIT` (sin modificarlo)

Referencias: `agents/limits.js` (`RECOVERY_LIMIT = 3`, `AGENT_LIMITS` 4 decisiones y `GLOBAL.decisions = 7`, `PROTOCOL_LIMIT = 3`, `REPEAT_LIMIT = 2`), `agents/runtime.js` `recover()` (línea ~138), `productive()` (línea ~135), `turnsLeft()`.

**Mecanismo.** Las decisiones de corrección (consulta repetida contestada y error de protocolo) incrementan `state.free` mientras `free < 3` (`recover`). `productive()` resta `free` de `state.decisions`, de modo que esas correcciones no consumen el tope propio del agente. No son gratuitas para el global: `shared.decisions` sí las cuenta (`runtime.js`, tras cada `decide`), así como los topes de 10 llamadas, tokens y USD 0,10.

**Problema exacto.**

1. **Son tres contadores con un solo cupo.** Los errores de protocolo (hasta 3 antes de `invalid_decisions`) y las repeticiones (hasta 2 antes del cierre forzado) pueden sumar 5 correcciones. Solo las 3 primeras son «libres»; la 4.ª y la 5.ª consumen decisiones productivas sin que el modelo reciba aviso. Resultado: el mismo comportamiento del modelo da más o menos pasos útiles según el orden de los errores.
2. **El valor está acoplado a otras constantes, no es independiente.** `4 propias + 3 libres = 7 = GLOBAL.decisions`. Para PolicyReader (`6` propias) `6 + 3 = 9 > 7`: el tope global manda y las correcciones libres **no** amplían su presupuesto real. `turnsLeft` toma `min(propio, global − profundidad − decisiones usadas)`, y la parte «libre» solo ayuda si el global tiene holgura.
3. **Con delegación el beneficio es ilusorio.** `state.free` es por ejecución (cada especialista parte de 0), pero `shared.decisions` es compartido: SeguroChat (2–3 decisiones) más un especialista con 3 correcciones libres agotan el global de 7 antes de usar su tope propio. Las correcciones libres de un especialista pueden dejar sin turno de cierre al orquestador (se reserva `depth` para ello, pero el margen es 1).
4. **No es un tope duro de recuperación:** superado el límite, la corrección sigue ocurriendo y pasa a contar como productiva (comportamiento «blando»), lo que no está documentado en `23` §4 bis (que dice «máximo 3 por ejecución»). La documentación y el código difieren en ese punto; el informe debe describirlo como «hasta 3 sin costo propio; más cuentan contra el agente».
5. **Efecto sobre trabajos automáticos:** al no existir un humano que reformule, una ejecución que agota correcciones termina en `invalid_decisions` o `step_limit` y el trabajo queda `succeeded` con resultado «información insuficiente» (no es un fallo de proveedor). Conviene medirlo en el panel (`stopReasons`).

**Alternativas** (ninguna aplicada):

| Opción | Efecto | Riesgo |
|---|---|---|
| A. Mantener 3 y documentar el comportamiento blando | Sin cambios de código; coherente con 4 + 3 = 7 | La 4.ª y 5.ª corrección consumen pasos útiles |
| B. Contadores separados (repeticiones y protocolo) con tope propio | Comportamiento predecible por causa | Más estado y pruebas |
| C. Hacer duro el límite: tras 3 correcciones, forzar turno de cierre | Acota gasto y latencia | Más cierres tempranos «insuficiente» |
| D. Subir `GLOBAL.decisions` a 8 | Da margen real a PolicyReader y delegación | Aumenta gasto y rompe el medidor (10 llamadas) |
| E. Límites por agente | Ajuste fino | Mayor complejidad, más superficie de prueba |

**Recomendación:** A hasta tener evidencia con el proveedor real (la validación autorizada, `24` §6) y medir con el panel la frecuencia de `invalid_decisions`/`step_limit` por agente; si es relevante, B+C en un ADR aparte. El diseño de este documento no depende del valor.

## 14. Riesgos

| Riesgo | Mitigación |
|---|---|
| Gasto por activaciones automáticas | §6: huella, caché, cuota automática, reserva de presupuesto, interruptor `AGENT_JOBS_ENABLED=false` por defecto fuera de desarrollo |
| «Segundo plano» frente a `CLAUDE.md` | Autorizado expresamente por la responsable el 2026-12-09 (ADR 0034, punto 7): posterior a la respuesta, persistente, acotada y recuperable; sin demonios ni temporizadores; plan B en línea |
| Evento perdido entre commit y encolado | Bandeja transaccional `agent_events` (misma transacción) y reconciliador al arrancar y por vaciado; caduca a las 24 h; «Solicitar» explícito como último recurso |
| Doble vaciado o doble reclamo | `SKIP LOCKED`, `UNIQUE (user_id, agent, idempotency_key)`, un vaciado por proceso |
| Trabajo `running` huérfano o desplazado | Arrendamiento 90 s con token de cerco, recuperación al arrancar/vaciar, tope de 3 intentos; un trabajo desplazado no escribe |
| Citas rotas al sustituir resultados | Resultados anteriores se conservan; cláusulas sustituidas se conservan (ADR 0033); exportación con `clause` |
| Fuga de datos en el panel | Sin columnas cifradas ni identificadores; lista blanca de códigos |
| Salto de consentimiento por trabajos encolados | Revalidación al reclamar y por decisión; `cancelForUser` al revocar |
| Baja de cuenta con filas nuevas | `eraseOwn` + disparador de escritura tras la baja; prueba de `account-deletion` |
| Resultado desactualizado mostrado como vigente | `stale` calculado por huella en cada lectura |
| Variación del proveedor real | Solo hay validación con simulador; ninguna cifra de calidad ni de gasto se afirma |

## 15. Variables nuevas (solo en `*.example` y `config/env.js`)

`AGENT_JOBS_ENABLED` (bool; por defecto `true` en desarrollo y pruebas, `false` en demo y producción), `AGENT_JOBS_INLINE` (bool, pruebas), `AGENT_JOBS_MAX_ATTEMPTS` (3), `AGENT_JOBS_LEASE_SECONDS` (90), `AGENT_JOBS_DRAIN_BATCH` (3), `AGENT_AUTO_DAILY_LIMIT` (12), `AGENT_AUTO_BUDGET_RESERVE_PCT` (20). No se leen ni se imprimen `.env` reales. Ninguna dependencia nueva.

## 16. Paquetes de trabajo (histórico del diseño; ya ejecutados)

Descripción de cómo se repartió el trabajo. Rutas reales que difieren: el panel vive en `frontend/src/components/platform/AiEngine*.tsx` (no `components/admin`) y la sección de la póliza en `frontend/src/components/insights/` (`PolicyInsights`, `CostEstimate`, `ClaimInsights`, `FinanceInsights`, `DocumentReviewStatus`, `InsightPanel`, `RefreshControls`).

Orden de integración: A y F en paralelo con el contrato del §7; B y E(backend) cuando A publique la API pública (pueden empezar con un doble de prueba); C y D contra los contratos del §7 y §10 (con datos simulados de `InsightView` hasta que B esté).

**A · Backend núcleo, migración y eventos.** `backend/src/database/migrations/20261217000001-create-agent-jobs-and-results.js`; `backend/src/database/models/index.js` (registro de modelos); `insurance-intelligence/agent-job.model.js`, `agent-result.model.js`; todo `orchestration/` salvo `ai-engine-metrics.service.js`; ajustes mínimos a `policy-reader.service.js` (exportar la lectura reutilizable), `advisor.service.js` y `answer.service.js` (exponer el núcleo sin `assertCanRun` duplicado); `agents/definitions.js`/`ids.js` solo si cambian versiones de instrucciones (los objetivos de perfil viven en `orchestration/objectives.js`); `identity-access/ai-consent.service.js` (llamar a `cancelForUser`); `identity-access/privacy.service.js` o el registro de `eraseOwn` (borrado de `agent_jobs` y `agent_results`); `config/env.js` y `backend/.env.example`. No toca rutas ni `app.js`.

**B · Backend integraciones, rutas, OpenAPI y matriz.** `insurance-intelligence/business.routes.js`, `business.schema.js`, `orchestration/ai-engine-metrics.service.js`; `intelligence.routes.js` (retiros del §9); emisión de eventos en `insurance-policies/policy.routes.js`, `claims-tracking/claims.routes.js` e `insurance-finance/finance.routes.js` (solo llamadas a `emitSafely` tras el servicio); `app.js` (montajes adicionales: `app.use('/api/policies', insightsRouter)` etc.); `organizations/organization.routes.js` y `platform-administration/platform.service.js` (ruta y agregado `ai-engine`); `backend/openapi/seguria.openapi.json`; `backend/tests/support/endpoint-matrix.js`; `automation/n8n-workflows/README.md` solo si se acepta el opcional del §11 (sin cambiar JSON de workflows).

**C · Frontend asegurado.** `frontend/src/components/private/navigation.ts` (retirar «Agentes IA»), `routes/AppRoutes.tsx` y `routes/roleRoutes.ts` (retirar `/asegurado/agentes`, redirigir a `/asegurado/polizas`), `pages/private/AgentsPage.tsx` (eliminar), `PoliciesPage.tsx`, `PolicyAnalysisPage.tsx` (coberturas, exclusiones y estimación de gasto dentro de la póliza), `DocumentsPage.tsx` (estado de revisión), `ClaimsPage.tsx` (verificación documental y orientación), `FinancePage.tsx` (análisis financiero), `CopilotPage.tsx` (Asistente), `PrivacyCenterPage.tsx` (memoria e historial), `services/intelligenceService.ts`, `claimsService.ts`, `financeService.ts`, `insuranceService.ts`, `frontend/src/types/insights.ts` y componentes nuevos en `frontend/src/components/insights/`. Requisitos: lenguaje de usted; sin nombres técnicos (PolicyReader, CoverageAI…) ni ids; etiquetas de usuario («Análisis de su póliza», «Qué le falta entregar», «Orientación sobre su trámite»); estados `InsightStatus` con acciones accesibles; modo simulado rotulado; sin llamadas a rutas retiradas.

**D · Frontend administración.** `frontend/src/pages/private/PlatformAdminPage.tsx` (sección «Motor de inteligencia artificial»), `services/platformService.ts`, `types/platform.ts` (o el archivo de tipos existente del panel) y `components/admin/AiEngine*.tsx`. Solo consume `GET /api/admin/ai-engine`.

**E · Pruebas.** Archivos nuevos: `backend/tests/integration/agent-jobs.test.js` (idempotencia, huérfanos, concurrencia, intentos, encadenado, revocación, cuota/presupuesto, ciclo de eventos con `LLM_PROVIDER=simulated`), `insights-routes.test.js` (contratos de `InsightView`, aislamiento, `stale`, no llamada en `GET`), `ai-engine-admin.test.js` (agregados reales y ausencia de contenido), `backend/tests/unit/agent-jobs-migration.test.js` (up/down); actualizar `intelligence.test.js`, `agents-memory.test.js`, `claims-finance.test.js`, `account-deletion.test.js`, `privacy.test.js`, `api-exposure.test.js` en lo que use rutas retiradas; pruebas frontend `*.test.tsx` de C y D. Sin llamadas reales a DeepSeek.

**F · Documentación.** `docs/arquitectura/23-motor-de-agentes.md` (referencia al 28 y a eventos), `21`, `22-modelo-de-datos.md`, `24`, `25-exposicion-de-la-api.md`, `docs/arquitectura/10-plan-implementacion.md`, índice de ADR, `README.md` y la sección de n8n; informe académico (matriz del §8 y análisis del §13). No se modifican ADR previos.

### Verificación de disjunción

Solo B toca `app.js`, `intelligence.routes.js`, las tres `*.routes.js` de dominio, OpenAPI y `endpoint-matrix.js`. Solo A toca migración, modelos, `orchestration/` (excepto `ai-engine-metrics.service.js`), `env.js` y el consentimiento. C y D no comparten archivos (`PlatformAdminPage.tsx` solo en D; `PrivacyCenterPage.tsx` solo en C). E solo escribe pruebas; si necesita un cambio de producción lo pide al paquete dueño. F solo documentación.

## 17. Pasos de implementación (histórico)

1. A: migración y modelos; prueba de `up`/`down`. 2. A: `job-queue` (reclamar, arrendamiento, recuperar) con pruebas de concurrencia. 3. A: `input-hash`, `guards`, `results.service`. 4. A: manejadores, empezando por PolicyReader (reutiliza `reader.analyze`). 5. B: rutas de lectura y `emitSafely` en las rutas; retirada de endpoints y matriz. 6. C/D en paralelo desde el paso 1 con datos simulados. 7. E: integración de extremo a extremo con simulador. 8. Revisión (agente revisor) y, aparte, la validación real que la responsable autorice.

## 18. Estado de implementación y desviaciones respecto del diseño inicial

> **Nota de vigencia:** la tabla de esta sección registra decisiones y estado del corte anterior a M05; sus filas de interfaz/catálogo son históricas. Para el estado actual, prevalecen ADR 0038 y `docs/arquitectura/10-plan-implementacion.md`.

| Punto | Diseño inicial | Implementado |
|---|---|---|
| Entrada del trabajo | no precisada | `agent_jobs` **no guarda entrada**; se reconstruye desde el sujeto (`payloadFromJob`) |
| Qué ejecuta la cola | todo evento no en línea | **solo** eventos automáticos y «actualizar» (póliza, análisis confirmado, trámite). Finanzas, estimación y `analysis_requested` solo en línea |
| Reintento | explícito o por recuperación de huérfanos | explícito (`requeue`, máx. 3 intentos); un huérfano en línea pasa a `failed` |
| Interruptor | `AGENT_JOBS_ENABLED` | apaga **lo automático**; lo explícito sigue. Por defecto `false` en demo y producción |
| Vaciado | un lote y termina | un lote y, si quedan trabajos, **una continuación acotada** (`setImmediate`). Autorizado por la responsable el 2026-12-09 (ADR 0034, punto 7) |
| Eventos | `emitSafely` tras el commit | **bandeja transaccional `agent_events`** (misma transacción) más reconciliador; `emitSafely` sigue como vía directa y marca el evento procesado |
| Arrendamiento | lease de 90 s | lease de 90 s con **`lease_token` (fencing)**: un trabajo desplazado no escribe estado ni resultado |
| Traza | `run_id` | `run_id` e `interaction_id` guardados al cerrar el trabajo |
| Arranque | `recover()` | `bootstrap()`: recupera huérfanos y retoma lo encolado (desde `src/index.js`) |
| Coverage / Exclusion | al confirmar el análisis | igual: se activan con `analysis_confirmed`, nunca en `needs_review` |
| Rutas retiradas | §9 | `GET /api/ai/agents`, `GET /api/ai/financial-insights`, `POST /api/ai/{coverage,exclusions,cost-advisor,document-check}`, `POST /api/ai/claims/:id/{assistant,document-check}` |
| Rutas nuevas | §7 y §10 | `GET/POST …/insights(/refresh)` (póliza y trámite), `GET /api/documents/insights`, `GET/POST /api/finance/insights`, `GET /api/admin/ai-engine` |
| Interfaz | página «Agentes IA» eliminada | `/asegurado/agentes` redirige a «Mis pólizas» |
| Validación | simulada | **solo simulada**; ninguna ejecución real de esta orquestación |

Qué no hace el motor: no hay colas externas, planificador, demonio ni cuarto workflow de n8n; ningún `GET` activa IA; el gestor no tiene acceso. Los resultados de calidad y de gasto con el proveedor real siguen sin medirse.

## 19. Correspondencia con RF, RNF e historias de usuario

> **Corte histórico y reemplazo:** la advertencia de confirmación académica que sigue fue escrita antes de la decisión funcional de ADR 0038. Para la versión propuesta de los requisitos, usar `docs/agentes/anteproyecto-propuesta-rf-hu-m05.md`; el profesor aún debe revisarla. Esta nota no cambia el PDF original.

Fuente: `docs/anteproyecto/SegurIA_RF_RNF_HU_extraccion.md` (extracción local del anteproyecto; existe en el repositorio de trabajo, excluida de Git). Los números son los del anteproyecto; no se agregó ninguno. El anteproyecto no asigna módulo a cada RF/HU.

**Nota del corte anterior a ADR 0038 (2026-12-09), reemplazada:** ese análisis consideraba pendiente confirmar con el profesor si «ejecutar» exigía una acción directa y describía solo los flujos disponibles entonces. La decisión vigente es presentar los ocho agentes en M05, conservar sus disparadores internos y ofrecer acciones guiadas/conversacionales donde corresponde. El texto propuesto para la siguiente versión está en `docs/agentes/anteproyecto-propuesta-rf-hu-m05.md`; permanece sujeto a revisión académica y no modifica el PDF original.

| RF / HU | Agente | Entrega exigida por la HU | Cómo se atiende ahora | Evidencia (simulada) |
|---|---|---|---|---|
| RF-29 / HU-29 | PolicyReader | Resumen y cláusulas citadas | `policy_created`, `policy_version_added` (cola) y `analysis_requested` (en línea) | `agent-handlers.test.js`, `agent-jobs-service.test.js`, `insights-routes.test.js` (proveedor simulado) |
| RF-30 / HU-30 | CoverageAI | Cobertura documentada o incertidumbre | `analysis_confirmed`; «Actualizar» | igual |
| RF-31 / HU-31 | ExclusionAI | Exclusiones y límites citados | `analysis_confirmed`; «Actualizar» | igual |
| RF-32 / HU-32 | CostAdvisor | Cálculo determinista explicado por IA | `POST …/cost-calculations` y `…/explanation`; cálculo determinista | igual |
| RF-33 / HU-33 | ClaimAssistant | Pasos orientativos y contactos | encadenado tras DocumentCheck. «Contactos»: al leer la orientación se adjuntan los del directorio autorizado de la aseguradora de la póliza propia, sin pasar por el modelo (ADR 0036) | `catalogs.test.js` e igual |
| RF-34 / HU-34 | DocumentCheck | Lista de faltantes, sin aprobación | eventos de trámite y documento; lista de faltantes del código | igual |
| RF-35 / HU-35 | FinancialInsights | Totales calculados y explicación | `POST /api/finance/insights` (en línea) | igual |
| RF-36 / HU-36 | SeguroChat | Respuesta con referencias o abstención | mensaje del titular (sin cambios) | igual |
| RF-07 / HU-07 (Intelligence) | CoverageAI, ExclusionAI | los resultados aparecen en la póliza sin pedirlos | igual |
| RF-26 / HU-26 (estado de DeepSeek y Resend) | — | el panel «Motor de inteligencia artificial» complementa, sin sustituir, la vista de integraciones | igual |
| RF-17 / HU-17 (baja) | — | `eraseOwn` borra `agent_jobs` y `agent_results` | `agent-jobs-consent-and-erasure.test.js`, `account-deletion.test.js` |
| RNF-02 | todos | propiedad en servidor; 404 ante recurso ajeno; gestor y administrador, 403 | `endpoint-matrix.js` y pruebas de exposición |
| RNF-03 | todos | consentimiento revalidado al encolar, al reclamar y por decisión; revocación cancela lo encolado | `agent-jobs-consent-and-erasure.test.js` |
| RNF-05 | todos | tope de 60 s por ejecución; **latencia real sin medir** | no medida con DeepSeek |
| RNF-10 | todos | `agent_runs` y `agent_jobs` (agente, versión, fecha, estado, códigos); sin secretos | `agent-runtime.test.js`, `ai-engine-metrics.test.js` |
| RNF-11 | rutas nuevas | Zod en `business.schema.js` | `business-routes.test.js`, `insights-routes.test.js` |
| RNF-12 | todos | citas verificadas o abstención; cálculos deterministas | evaluación simulada (`24`); **sin validación con DeepSeek** |
| RNF-14 | — | sin cambios (parcial) | — |

**Actualización 2026-12-09 (ADR 0035).** RF-29 a RF-35 se ejecutan mediante procesos internos de negocio; con proveedor real, solo si `AI_REAL_EXECUTION` lo autoriza. Sin autorización el trabajo queda pendiente y visible. RF-36 requiere el mensaje del titular. Nada de esto representa una aprobación del profesor ni modifica el anteproyecto.

Las pruebas citadas existen en `backend/tests/`; este cierre documental **no las ejecutó**. Solo usan el proveedor simulado.
