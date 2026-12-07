# 21 · Contratos de agentes, endpoints y datos de IA

Fases 3 y 4. Decisiones en `docs/adr/0022-ia-documental-agentes-y-knowledge.md`. El detalle HTTP está en `backend/openapi/seguria.openapi.json` y los esquemas Zod en `modules/insurance-intelligence/`.

## 1. Contratos de agentes

| Agente | Entrada | Salida validada | Evidencia que usa | Nunca |
|---|---|---|---|---|
| PolicyReader | `{policyId, versionId}`, `reprocess` | resumen y cláusulas (tipo, título, página, cita, monto, moneda) | texto redactado de la versión | conservar cláusulas sin cita literal |
| CoverageAI | versión y pregunta (5–500) | puntos citados, no encontrado, a confirmar | coberturas, límites, deducibles, copagos, esperas confirmadas | garantizar cobertura |
| ExclusionAI | versión y situación (5–800) | igual que CoverageAI | exclusiones, límites, esperas confirmadas | decidir si aplica |
| CostAdvisor | versión, moneda, monto, deducible, copago, tope | cálculo (código) y explicación citada | deducibles, copagos, límites, coberturas | calcular con IA ni convertir monedas |
| DocumentCheck | versión, tipo de trámite, documentos asociados | entregados, faltantes (código) y notas citadas | requisitos confirmados y metadatos | leer contenido o aprobar |
| SeguroChat | conversación y mensaje (3–800) | igual que CoverageAI, más `route` | cláusulas confirmadas y Knowledge visible | asesorar, vender o calcular |

ClaimAssistant y FinancialInsights dependen de las fases 5 y 6: el catálogo los muestra como no disponibles.

**Estados de respuesta:** `answered`, `insufficient_info`, `blocked_by_validator`, `provider_error`. **Modo:** `simulated`, `live` o `none` (no se llamó al modelo porque no había evidencia).

Prompts versionados en `prompts.js` (`<agente>.v1`).

## 2. Endpoints

| Ruta | Rol | Función |
|---|---|---|
| `GET/PUT /api/privacy/consents/ai_processing` | asegurado | Texto, estado y decisión |
| `GET /api/ai/agents`, `GET /api/ai/interactions` | asegurado | Catálogo e historial de metadatos |
| `GET/POST /api/ai/policies/:p/versions/:v/analysis`, `POST …/confirm` | asegurado | Procesar, consultar, confirmar |
| `GET /api/ai/policies/:p/versions/:v/pages/:n` | asegurado | Verificar una cita |
| `POST /api/ai/{coverage,exclusions,cost-advisor,document-check}` | asegurado | Agentes |
| `GET/POST /api/ai/conversations`, `GET/DELETE …/:id`, `POST …/:id/messages` | asegurado | Copilot |
| `GET /api/knowledge`, `GET /api/knowledge/:id` | asegurado | Lectura según visibilidad |
| `GET/POST /api/organizations/current/knowledge`, `POST …/:id/publish` | gestor | Contenido de su organización |
| `GET/POST /api/admin/knowledge`, `POST …/:id/publish` | administrador | Contenido de plataforma |

Gestor y administrador no tienen acceso a `/api/ai`. Recurso ajeno → `404`.

## 3. Diccionario de datos nuevo

| Tabla | Columnas principales | Reglas |
|---|---|---|
| `extracted_clauses` | `policy_version_id`, `clause_type`, `section_ref`, `page_number`, `title`, `extracted_value` (fragmento literal redactado), `amount`, `currency`, `confirmed_at` | CASCADE desde la versión; tipos y moneda por CHECK |
| `knowledge_sources` | `name`, `publisher`, `reference_url`, `organization_id`, `verified_at`, `verified_by` | Fuente obligatoria de cada artículo |
| `knowledge_articles` | `series_id`, `version_number`, `title`, `content`, `article_type`, `visibility`, `organization_id`, `policy_type`, `source_id`, `verified_at`, `status` | Único `(series_id, version_number)`; `platform` sin organización; publicado exige `verified_at` |
| `ai_interactions` | `user_id`, `agent`, `policy_id`, `policy_version_id`, `prompt_version`, `status`, `is_simulated`, `model`, tokens, `latency_ms`, `error_code`, `result_encrypted` | Sin prompts ni documentos |
| `ai_citations` | `ai_interaction_id`, `extracted_clause_id` **o** `knowledge_article_id`, `quoted_fragment` | Exactamente una fuente |
| `chat_conversations` | `user_id`, `policy_id`, `policy_version_id` | Ligada a una versión |
| `chat_messages` | `conversation_id`, `role`, `content_encrypted`, `ai_interaction_id` | Contenido cifrado |
| `document_processing_jobs` (cambio) | único `(document_id, job_type)` | `policy_reading`: `processing` → `needs_review` → `succeeded`, o `failed` |

Migraciones `20261209000001`–`20261209000004`, reversibles.

## 4. Trazabilidad de requisitos del anteproyecto

| Requisito | Cobertura |
|---|---|
| RF-07 / HU-07 resultados con versión y origen | Pantalla de análisis, página y cita |
| RF-13 / HU-13 fuentes verificadas | Knowledge con fuente, fecha y versión |
| RF-29 / HU-29 PolicyReader | Implementado |
| RF-30 / HU-30 CoverageAI | Implementado |
| RF-31 / HU-31 ExclusionAI | Implementado |
| RF-32 / HU-32 CostAdvisor | Implementado sin persistir gastos (fase 6) |
| RF-34 / HU-34 DocumentCheck | Parcial: sin seguimiento de trámites (fase 5) |
| RF-36 / HU-36 SeguroChat | Implementado |
| RF-33, RF-35 | Pendientes (fases 5 y 6) |
| RNF-02, 03, 05, 10, 11, 12 | Autorización en servidor, consentimiento, timeout de 60 s, registro de ejecución, validación en backend, citas o abstención |
