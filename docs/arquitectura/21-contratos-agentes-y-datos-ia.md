# 21 · Contratos de agentes, endpoints y datos de IA

Fases 3–6. Decisiones IA en `docs/adr/0022-ia-documental-agentes-y-knowledge.md`; las reglas deterministas de reclamos y finanzas siguen este contrato complementario. El detalle HTTP está en `backend/openapi/seguria.openapi.json` y los esquemas Zod en `modules/insurance-intelligence/`.

> **Desde el ADR 0034 (aceptado por la responsable el 2026-12-09; implementado en local, sin validar con DeepSeek)** los agentes no se invocan por rutas propias: se activan por eventos de negocio y sus resultados se leen con `InsightView` (`28-motor-interno-de-agentes.md`); las rutas por agente de este documento figuran como retiradas. Los contratos de entrada y salida de cada agente siguen vigentes.
>
> **Desde el ADR 0032** los ocho agentes se ejecutan en el motor compartido (`23-motor-de-agentes.md`): lo que sigue sobre una sola llamada y selección determinista describe la versión anterior. Se mantienen las entradas, las salidas validadas y las prohibiciones. Las respuestas añaden `activity`, `stopReason` (cómo terminó el bucle) y, en SeguroChat, `clarification` y `calculation`. Rutas nuevas: `GET` y `DELETE /api/ai/memory`, `DELETE /api/ai/memory/{memoryId}`.

## 1. Contratos de agentes

| Agente | Entrada | Salida validada | Evidencia que usa | Nunca |
|---|---|---|---|---|
| PolicyReader | `{policyId, versionId}`, `reprocess` | resumen y cláusulas (tipo, título, página, cita, monto, moneda) | texto redactado de la versión | conservar cláusulas sin cita literal |
| CoverageAI | versión y pregunta (5–500) | puntos citados, no encontrado, a confirmar | coberturas, límites, deducibles, copagos, esperas confirmadas | garantizar cobertura |
| ExclusionAI | versión y situación (5–800) | igual que CoverageAI | exclusiones, límites, esperas confirmadas | decidir si aplica |
| CostAdvisor | versión, moneda, monto, deducible, copago, tope | cálculo (código) y explicación citada | deducibles, copagos, límites, coberturas | calcular con IA ni convertir monedas |
| DocumentCheck | versión, tipo de trámite, documentos asociados | entregados, faltantes (código) y notas citadas | requisitos confirmados y metadatos | leer contenido o aprobar |
| SeguroChat | conversación y mensaje (3–800) | igual que CoverageAI, más `route` | cláusulas confirmadas y Knowledge visible | asesorar, vender o calcular |
| ClaimAssistant | `{claimId, question}` | orientación con puntos citados, faltantes y abstención | seguimiento propio, cláusulas confirmadas de póliza y Knowledge verificado | decidir elegibilidad, aprobar o garantizar indemnización |
| FinancialInsights | filtros de periodo/moneda | explicación de métricas validadas y citas de origen | agregados deterministas de gastos y abonos propios | calcular con el modelo, sumar CRC/USD o inventar tendencias |

Los ocho agentes se ejercitaron con DeepSeek real y datos sintéticos (evidencia en `docs/auditoria/calidad/2026-12-07-ia-real-deepseek.md`). La selección de fuente y los cálculos se realizan en servicios deterministas.

**Agentes de cálculo** (CostAdvisor, DocumentCheck, FinancialInsights): el código produce el resultado y el modelo solo lo explica. Sin evidencia o movimientos no se llama al modelo (`mode: none`). Si el proveedor falla, está ocupado o no hay presupuesto, responden `200` con `status: provider_error`, `errorCode` y `notice`.

**Errores:** `AI_UNAVAILABLE` 503; `AI_PROVIDER_ERROR`, `AI_INVALID_RESPONSE`, `AI_TRUNCATED` 502; `AI_TIMEOUT` 504; `AI_BUSY`, `RATE_LIMITED`, `AI_QUOTA_EXCEEDED`, `AI_BUDGET_EXHAUSTED` 429; `AI_INPUT_TOO_LARGE` 422. Límites y presupuesto: ADR 0024.

**Estados de respuesta:** `answered`, `insufficient_info`, `blocked_by_validator`, `provider_error`. **Modo:** `simulated`, `live` o `none` (no se llamó al modelo porque no había evidencia).

Prompts versionados en `prompts.js` (`<agente>.v2`).

## 2. Endpoints

| Ruta | Rol | Función |
|---|---|---|
| `GET/PUT /api/privacy/consents/ai_processing` | asegurado | Texto, estado y decisión |
| `GET /api/ai/interactions` | asegurado | Historial de metadatos (`GET /api/ai/agents` **retirado**, ADR 0034) |
| `GET/POST /api/ai/policies/:p/versions/:v/analysis`, `POST …/confirm` | asegurado | Procesar, consultar, confirmar |
| `GET /api/ai/policies/:p/versions/:v/pages/:n` | asegurado | Verificar una cita |
| ~~`POST /api/ai/{coverage,exclusions,cost-advisor,document-check}`~~ | — | **Retiradas** (ADR 0034): ver las rutas `…/insights`, `…/cost-estimate` y `/api/finance/insights` de más abajo y `28` §7 |
| `/api/claims` (GET/POST), `/api/claims/:id` (GET/PATCH), `.../requirements`, `.../documents`, `.../receipts` | asegurado titular | Seguimiento personal, requisitos, documentos privados, estados e historial de abonos |
| `GET/POST /api/finance/expenses`, `GET /api/finance/summary` | asegurado | Movimientos pagados, filtros y totales separados por CRC/USD |
| ~~`POST /api/ai/claims/:claimId/assistant`, `POST /api/ai/claims/:claimId/document-check`, `GET /api/ai/financial-insights`~~ | — | **Retiradas** (ADR 0034). Sustituidas por `GET/POST /api/claims/:id/insights(/refresh)` y `GET/POST /api/finance/insights` (orientación citada y explicaciones de métricas propias) |
| `GET/POST /api/policies/:p/versions/:v/insights(/refresh)`, `POST /api/policies/:p/cost-estimate`, `GET /api/policies/:p/cost-estimates`, `GET /api/documents/insights` | asegurado titular | Resultados de agentes activados por eventos de negocio (`InsightView`, `28` §7) |
| `GET /api/admin/ai-engine` | administrador | Panel «Motor de inteligencia artificial» (agregados sin contenido) |
| `GET/POST /api/ai/conversations`, `GET/DELETE …/:id`, `POST …/:id/messages` | asegurado | Asistente SegurIA |
| `GET /api/knowledge`, `GET /api/knowledge/:id` | asegurado | Lectura según visibilidad |
| `GET/POST /api/organizations/current/knowledge`, `POST …/:id/publish` | gestor | Contenido de su organización |
| `GET/POST /api/admin/knowledge`, `POST …/:id/publish` | administrador | Contenido de plataforma |

Gestor y administrador no tienen acceso a `/api/ai`. Recurso ajeno → `404`.

## 3. Diccionario de datos nuevo

> El diccionario completo y vigente está en `22-modelo-de-datos.md`.

| Tabla | Columnas principales | Reglas |
|---|---|---|
| `extracted_clauses` | `policy_version_id`, `clause_type`, `section_ref`, `page_number`, `title`, `extracted_value` (fragmento literal redactado), `amount`, `currency`, `confirmed_at` | CASCADE desde la versión; tipos y moneda por CHECK |
| `knowledge_sources` | `name`, `publisher`, `reference_url`, `organization_id`, `verified_at`, `verified_by` | Fuente obligatoria de cada artículo |
| `knowledge_articles` | `series_id`, `version_number`, `title`, `content`, `article_type`, `visibility`, `organization_id`, `policy_type`, `source_id`, `verified_at`, `status` | Único `(series_id, version_number)`; `platform` sin organización; publicado exige `verified_at` |
| `ai_interactions` | `user_id`, `agent`, `policy_id`, `policy_version_id`, `prompt_version`, `status`, `is_simulated`, `model`, tokens, `latency_ms`, `error_code`, `result_encrypted` | Sin prompts ni documentos |
| `ai_citations` | `ai_interaction_id`, `extracted_clause_id` **o** `knowledge_article_id`, `quoted_fragment` | Exactamente una fuente |
| `ai_budget` | `committed_nano` | Fila única; gasto comprometido en nano-USD |
| `ai_provider_attempts` | `operation_id`, `attempt`, `agent`, `model`, `thinking`, `status`, `outcome`, `reserved_nano`, `charged_nano`, tokens | Un registro por intento; sin usuario ni contenido |
| `ai_quota_usage` | `user_id`, `created_at` | Cuota de 24 h; CASCADE con el usuario |
| `chat_conversations` | `user_id`, `policy_id`, `policy_version_id` | Ligada a una versión |
| `chat_messages` | `conversation_id`, `role`, `content_encrypted`, `ai_interaction_id` | Contenido cifrado |
| `document_processing_jobs` (cambio) | único `(document_id, job_type)` | `policy_reading`: `processing` → `needs_review` → `succeeded`, o `failed` |

Migraciones IA previas `20261209000001`–`20261209000004`; fases 5–6 agregan `claim_trackings`, `claim_tracking_steps`, `claim_requirements`, `claim_receipts`, `claim_tracking_documents` y `personal_expenses` en las migraciones incrementales `20261209000005`–`20261209000006`. Las restricciones de propietario y moneda se refuerzan con claves foráneas compuestas. Los abonos viven solo en `claim_receipts` y no se duplican como gastos.

## 4. Trazabilidad de requisitos del anteproyecto

| Requisito | Cobertura |
|---|---|
| RF-07 / HU-07 resultados con versión y origen | Pantalla de análisis, página y cita |
| RF-13 / HU-13 fuentes verificadas | Knowledge con fuente, fecha y versión |
| RF-29 / HU-29 PolicyReader | Implementado |
| RF-30 / HU-30 CoverageAI | Implementado |
| RF-31 / HU-31 ExclusionAI | Implementado |
| RF-32 / HU-32 CostAdvisor | Implementado; los gastos pagados se registran separadamente y el cálculo no usa IA |
| RF-33 / HU-33 ClaimAssistant | Implementado (simulado y DeepSeek real con datos sintéticos): orientación, requisitos y citas verificadas; contactos del directorio autorizado adjuntados sin modelo; sin decisión de elegibilidad |
| RF-34 / HU-34 DocumentCheck | Implementado con metadatos de documentos privados asociados a requisitos del seguimiento |
| RF-35 / HU-35 FinancialInsights | Implementado (simulado y DeepSeek real con datos sintéticos) sobre agregados deterministas separados por moneda |
| RF-36 / HU-36 SeguroChat | Implementado |
| RNF-02, 03, 05, 10, 11, 12 | Autorización en servidor, consentimiento, timeout de 60 s, registro de ejecución, validación en backend, citas o abstención |
