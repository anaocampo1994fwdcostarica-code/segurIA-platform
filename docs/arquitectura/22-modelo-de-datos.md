# Modelo de datos: diagrama entidad-relación y diccionario

> Generado por `backend/scripts/generate-data-dictionary.js` desde el catálogo de PostgreSQL tras
> aplicar las migraciones. No editar a mano. Sustituye al DER preliminar de `08-arquitectura.md` y
> al diccionario parcial de `21-contratos-agentes-y-datos-ia.md`.

Esquema `public`: 55 tablas. Las tablas de control de migraciones viven en `seguria_meta`,
sin acceso para el rol de la aplicación.

## 1. Clasificación, propiedad y conservación

No hay plazos de conservación aprobados: la política para datos reales sigue pendiente de validación
jurídica (ADR 0017 y 0027). Solo se usan datos sintéticos.

| Tabla | Dominio | Clasificación | Propietario y aislamiento | Cifrado o protección | Al dar de baja |
| --- | --- | --- | --- | --- | --- |
| `agent_events` | Inteligencia artificial | Personal | Titular (`AccessContext`; recurso ajeno → 404) | Sin contenido: solo ids, tipo de evento y huella | Se borra |
| `agent_jobs` | Inteligencia artificial | Personal | Titular (`AccessContext`; recurso ajeno → 404) | Sin contenido: solo estados, huellas y códigos de error | Se borra |
| `agent_memories` | Inteligencia artificial | Personal (puede incluir salud) | Titular (`AccessContext`; recurso ajeno → 404) | Contenido cifrado | Se borra |
| `agent_results` | Inteligencia artificial | Personal | Titular (`AccessContext`; recurso ajeno → 404) | Sin contenido; apunta a un resultado cifrado | Se borra |
| `agent_runs` | Inteligencia artificial | Personal | Titular (`AccessContext`; recurso ajeno → 404) | Sin contenido ni razonamiento | Se borra |
| `ai_budget` | Inteligencia artificial | Interno | Sistema | Control de acceso de la aplicación | No aplica |
| `ai_citations` | Inteligencia artificial | Hereda de la fuente | Titular (`AccessContext`; recurso ajeno → 404) | Control de acceso de la aplicación | Se borra |
| `ai_interactions` | Inteligencia artificial | Personal (puede incluir salud) | Titular (`AccessContext`; recurso ajeno → 404) | Resultado cifrado | Se borra |
| `ai_provider_attempts` | Inteligencia artificial | Interno | Sistema | Sin datos personales | No aplica |
| `ai_quota_usage` | Inteligencia artificial | Personal | Titular (`AccessContext`; recurso ajeno → 404) | Control de acceso de la aplicación | Se borra |
| `assistance_contacts` | Conocimiento y asistencia | Institucional | Organización (gestor de la propia) | Control de acceso de la aplicación | Se conserva |
| `assistance_providers` | Conocimiento y asistencia | Institucional | Organización (gestor de la propia) | Control de acceso de la aplicación | Se conserva |
| `audit_logs` | Privacidad y auditoría | Interno seudonimizado | Solo `platform_admin` | Solo inserción; sin contenido privado | Se conserva |
| `auth_sessions` | Identidad, roles y consentimiento | Personal | Sistema | Control de acceso de la aplicación | Se borra |
| `automation_runs` | Notificaciones y automatizaciones | Interno | Sistema | Solo conteos y códigos; firma con hash | No aplica |
| `benefit_usages` | Documentos y pólizas | `personal_private` | Titular (`AccessContext`; recurso ajeno → 404) | Clave compuesta con póliza y titular; borrado lógico y clave de idempotencia | Se borra |
| `catalog_items` | Conocimiento y asistencia | Público o institucional | Global: `platform_admin`; de organización: su gestor | La aplicación no borra filas: se desactivan | Se conserva |
| `chat_conversations` | Inteligencia artificial | Personal | Titular (`AccessContext`; recurso ajeno → 404) | Control de acceso de la aplicación | Se borra |
| `chat_messages` | Inteligencia artificial | Personal (puede incluir salud) | Titular (`AccessContext`; recurso ajeno → 404) | Contenido cifrado | Se borra |
| `claim_expedient_versions` | Trámites y finanzas | `personal_private` | Titular (`AccessContext`; recurso ajeno → 404) | Clave compuesta con propietario y hash SHA-256 | Se borra |
| `claim_receipts` | Trámites y finanzas | Financiera | Titular (`AccessContext`; recurso ajeno → 404) | Claves compuestas con propietario y moneda | Se borra |
| `claim_requirement_evidence` | Trámites y finanzas | `personal_private` | Titular (`AccessContext`; recurso ajeno → 404) | Claves compuestas con titular y documento original | Se borra |
| `claim_requirements` | Trámites y finanzas | Personal | Titular (`AccessContext`; recurso ajeno → 404) | Control de acceso de la aplicación | Se borra |
| `claim_tracking_documents` | Trámites y finanzas | `personal_private` | Titular (`AccessContext`; recurso ajeno → 404) | Clave compuesta con propietario | Se borra |
| `claim_tracking_steps` | Trámites y finanzas | Personal | Titular (`AccessContext`; recurso ajeno → 404) | Control de acceso de la aplicación | Se borra |
| `claim_trackings` | Trámites y finanzas | Personal y financiera | Titular (`AccessContext`; recurso ajeno → 404) | Control de acceso de la aplicación | Se borra |
| `document_consolidations` | Documentos y pólizas | `personal_private` | Titular (`AccessContext`; recurso ajeno → 404) | Clave compuesta con propietario y hash SHA-256 | Se borra |
| `document_processing_jobs` | Documentos y pólizas | Interno | Hereda del documento | Control de acceso de la aplicación | Se borran los de documentos privados |
| `documents` | Documentos y pólizas | `institutional_document`, `individual_policy`, `personal_private` | Titular u organización | SHA-256; archivo fuera del repositorio | Se borran los privados y sus archivos |
| `email_verification_tokens` | Identidad, roles y consentimiento | Secreto derivado | Sistema | Solo hash SHA-256 | Se borra |
| `extracted_clauses` | Documentos y pólizas | `individual_policy` | Titular (`AccessContext`; recurso ajeno → 404) | Control de acceso de la aplicación | Se borra |
| `insurance_products` | Documentos y pólizas | Institucional | Organización (gestor de la propia) | Control de acceso de la aplicación | Se conserva |
| `integration_logs` | Privacidad y auditoría | Interno técnico | Solo `platform_admin` | Sin usuarios, destinatarios ni contenido; la aplicación no la modifica | Purga automática a los 90 días |
| `knowledge_articles` | Conocimiento y asistencia | Institucional | Organización o plataforma | Control de acceso de la aplicación | Se conserva |
| `knowledge_sources` | Conocimiento y asistencia | Institucional | Organización o plataforma | Control de acceso de la aplicación | Se conserva |
| `legal_document_versions` | Identidad, roles y consentimiento | Público | Sistema | Hash del contenido | No aplica |
| `legal_documents` | Identidad, roles y consentimiento | Público | Sistema | Control de acceso de la aplicación | No aplica |
| `notification_preferences` | Notificaciones y automatizaciones | Personal | Titular (`AccessContext`; recurso ajeno → 404) | Control de acceso de la aplicación | Se borra |
| `notifications` | Notificaciones y automatizaciones | Personal | Titular (`AccessContext`; recurso ajeno → 404) | Textos genéricos | Se borra |
| `organization_memberships` | Organizaciones | Personal | Administra `platform_admin`; el gestor lee la propia | Una organización por usuario | Se borra |
| `organizations` | Organizaciones | Institucional | Administra `platform_admin`; el gestor lee la propia | Control de acceso de la aplicación | No aplica |
| `password_reset_tokens` | Identidad, roles y consentimiento | Secreto derivado | Sistema | Solo hash | Se borra |
| `personal_expenses` | Trámites y finanzas | Financiera | Titular (`AccessContext`; recurso ajeno → 404) | Montos decimales exactos | Se borra |
| `policies` | Documentos y pólizas | `individual_policy` | Titular (`AccessContext`; recurso ajeno → 404) | Número cifrado y HMAC | Se borra |
| `policy_benefits` | Documentos y pólizas | `individual_policy` o `personal_private` | Titular (`AccessContext`; recurso ajeno → 404) | Cita verificada por página; claves compuestas con titular | Se borra |
| `policy_contract_clauses` | Documentos y pólizas | `individual_policy` o `personal_private` | Titular (`AccessContext`; recurso ajeno → 404) | Cita comprobada por página antes de confirmar; las propuestas no se resuelven hasta confirmación humana | Se borra |
| `policy_contract_documents` | Documentos y pólizas | `individual_policy` o `personal_private` | Titular (`AccessContext`; recurso ajeno → 404) | Claves compuestas con titular; hash SHA-256 del original | Se borra |
| `policy_versions` | Documentos y pólizas | `individual_policy` | Titular (`AccessContext`; recurso ajeno → 404) | Documento con SHA-256 | Se borra |
| `privacy_requests` | Privacidad y auditoría | Personal | Titular; `platform_admin` lista y gestiona metadatos | Sin texto libre | Se conserva |
| `product_terms_versions` | Documentos y pólizas | Institucional | Organización (gestor de la propia) | Control de acceso de la aplicación | Se conserva |
| `refresh_tokens` | Identidad, roles y consentimiento | Secreto derivado | Sistema | Solo hash | Se borra |
| `roles` | Identidad, roles y consentimiento | Interno | Sistema | Solo lectura para la aplicación | No aplica |
| `user_consents` | Identidad, roles y consentimiento | Personal | Titular (`AccessContext`; recurso ajeno → 404) | Control de acceso de la aplicación | Se conserva |
| `user_roles` | Identidad, roles y consentimiento | Interno | Sistema | Un rol por usuario (restricción única) | Se conserva ligado a la cuenta anonimizada |
| `users` | Identidad, roles y consentimiento | Personal | Sistema | Contraseña con bcrypt (12) | Se anonimiza |

## 2. Diagramas entidad-relación por dominio

Cada diagrama muestra las tablas del dominio con sus columnas y las relaciones que parten de ellas;
las tablas de otros dominios aparecen solo por nombre.

### Identidad, roles y consentimiento

```mermaid
erDiagram
  users ||--o{ auth_sessions : "user_id"
  users ||--o{ email_verification_tokens : "user_id"
  legal_documents ||--o{ legal_document_versions : "legal_document_id"
  users ||--o{ password_reset_tokens : "user_id"
  auth_sessions ||--o{ refresh_tokens : "session_id"
  refresh_tokens |o--o| refresh_tokens : "replaced_by_id, session_id"
  legal_document_versions ||--o{ user_consents : "legal_document_version_id"
  users ||--o{ user_consents : "user_id"
  roles ||--o{ user_roles : "role_code"
  users ||--o| user_roles : "user_id"
  user_roles ||--o| users : "id, role"
  auth_sessions {
    uuid id PK
    uuid user_id FK
    timestamp_with_time_zone created_at
    timestamp_with_time_zone last_used_at
    timestamp_with_time_zone idle_expires_at
    timestamp_with_time_zone absolute_expires_at
    timestamp_with_time_zone revoked_at
    character_varying revoked_reason
  }
  email_verification_tokens {
    uuid id PK
    uuid user_id FK
    character_varying token_hash
    timestamp_with_time_zone expires_at
    timestamp_with_time_zone used_at
    timestamp_with_time_zone invalidated_at
    timestamp_with_time_zone created_at
  }
  legal_document_versions {
    uuid id PK
    uuid legal_document_id FK
    character_varying version
    text content
    character_varying content_hash
    character_varying status
    timestamp_with_time_zone published_at
    timestamp_with_time_zone effective_from
    timestamp_with_time_zone effective_to
    timestamp_with_time_zone created_at
    timestamp_with_time_zone updated_at
  }
  legal_documents {
    uuid id PK
    character_varying document_type
    character_varying slug
    character_varying audience
    character_varying status
    timestamp_with_time_zone created_at
    timestamp_with_time_zone updated_at
  }
  password_reset_tokens {
    uuid id PK
    uuid user_id FK
    character token_hash
    timestamp_with_time_zone expires_at
    timestamp_with_time_zone used_at
    timestamp_with_time_zone invalidated_at
    timestamp_with_time_zone created_at
  }
  refresh_tokens {
    uuid id PK
    uuid session_id FK
    character token_hash
    timestamp_with_time_zone created_at
    timestamp_with_time_zone rotated_at
    uuid replaced_by_id FK
  }
  roles {
    character_varying code PK
  }
  user_consents {
    uuid id PK
    uuid user_id FK
    uuid legal_document_version_id FK
    character_varying purpose
    character_varying decision
    timestamp_with_time_zone granted_at
    timestamp_with_time_zone revoked_at
    timestamp_with_time_zone created_at
    timestamp_with_time_zone updated_at
  }
  user_roles {
    uuid user_id PK, FK
    character_varying role_code PK, FK
    timestamp_with_time_zone created_at
    timestamp_with_time_zone updated_at
  }
  users {
    uuid id PK, FK
    character_varying email
    character_varying full_name
    character_varying password_hash
    character_varying role FK
    character_varying status
    timestamp_with_time_zone email_verified_at
    timestamp_with_time_zone created_at
    timestamp_with_time_zone updated_at
    integer memory_generation
  }
```

### Organizaciones

```mermaid
erDiagram
  organizations ||--o{ organization_memberships : "organization_id"
  users ||--o| organization_memberships : "user_id"
  organization_memberships {
    uuid id PK
    uuid user_id FK
    uuid organization_id FK
    timestamp_with_time_zone created_at
    timestamp_with_time_zone updated_at
  }
  organizations {
    uuid id PK
    character_varying name
    character_varying legal_id
    boolean is_active
    timestamp_with_time_zone created_at
    timestamp_with_time_zone updated_at
  }
```

### Documentos y pólizas

```mermaid
erDiagram
  policy_benefits ||--o{ benefit_usages : "benefit_id, policy_id, owner_user_id"
  documents ||--o| document_consolidations : "document_id, user_id"
  documents ||--o{ document_processing_jobs : "document_id"
  organizations |o--o{ documents : "organization_id"
  users |o--o{ documents : "owner_user_id"
  users ||--o{ documents : "uploaded_by_user_id"
  policy_versions ||--o{ extracted_clauses : "policy_version_id"
  catalog_items |o--o{ insurance_products : "category_item_id"
  organizations ||--o{ insurance_products : "organization_id"
  organizations |o--o{ policies : "insurer_organization_id"
  users ||--o{ policies : "owner_user_id"
  insurance_products |o--o{ policies : "insurance_product_id, insurer_organization_id"
  users ||--o{ policy_benefits : "recorded_by_user_id"
  policy_contract_documents ||--o{ policy_benefits : "source_contract_document_id, policy_id, owner_user_id"
  users ||--o{ policy_contract_clauses : "recorded_by_user_id"
  policy_contract_documents ||--o{ policy_contract_clauses : "source_contract_document_id, policy_id, owner_user_id"
  users |o--o{ policy_contract_documents : "confirmed_by_user_id"
  documents ||--o{ policy_contract_documents : "document_id, owner_user_id"
  policy_versions |o--o| policy_contract_documents : "legacy_version_id"
  policy_contract_documents |o--o{ policy_contract_documents : "modifies_document_id"
  policies ||--o{ policy_contract_documents : "policy_id, owner_user_id"
  documents ||--o{ policy_versions : "document_id"
  policies ||--o{ policy_versions : "policy_id"
  documents ||--o{ product_terms_versions : "document_id"
  insurance_products ||--o{ product_terms_versions : "insurance_product_id"
  benefit_usages {
    uuid id PK
    uuid benefit_id FK
    uuid policy_id FK
    uuid owner_user_id FK
    uuid client_key
    date used_on
    numeric quantity
    numeric amount_paid
    character currency
    timestamp_with_time_zone deleted_at
    timestamp_with_time_zone created_at
    timestamp_with_time_zone updated_at
    text provider_encrypted
    text notes_encrypted
  }
  document_consolidations {
    uuid id PK
    uuid user_id FK
    uuid document_id FK
    uuid generation_key
    jsonb manifest
    integer page_count
    character sha256
    timestamp_with_time_zone created_at
    uuid series_id
    integer version_number
  }
  document_processing_jobs {
    uuid id PK
    uuid document_id FK
    character_varying job_type
    character_varying status
    integer attempts
    integer page_count
    integer character_count
    character_varying last_error_code
    timestamp_with_time_zone next_retry_at
    timestamp_with_time_zone created_at
    timestamp_with_time_zone updated_at
  }
  documents {
    uuid id PK
    character_varying classification
    uuid organization_id FK
    uuid owner_user_id FK
    character_varying category
    character_varying storage_key
    character_varying original_filename
    character_varying mime_type
    bigint size_bytes
    character_varying sha256
    uuid uploaded_by_user_id FK
    character_varying status
    timestamp_with_time_zone created_at
    timestamp_with_time_zone updated_at
    character_varying display_name
    character_varying doc_category
  }
  extracted_clauses {
    uuid id PK
    uuid policy_version_id FK
    character_varying clause_type
    character_varying section_ref
    integer page_number
    character_varying title
    text extracted_value
    numeric amount
    character_varying currency
    timestamp_with_time_zone confirmed_at
    timestamp_with_time_zone created_at
    timestamp_with_time_zone updated_at
    timestamp_with_time_zone superseded_at
  }
  insurance_products {
    uuid id PK
    uuid organization_id FK
    character_varying policy_type
    character_varying name
    character_varying product_code
    boolean is_active
    timestamp_with_time_zone created_at
    timestamp_with_time_zone updated_at
    uuid category_item_id FK
  }
  policies {
    uuid id PK
    uuid owner_user_id FK
    uuid insurer_organization_id FK
    uuid insurance_product_id FK
    character_varying policy_type
    text policy_number_encrypted
    character_varying policy_number_hash
    date start_date
    date end_date
    date renewal_date
    numeric premium_amount
    character_varying currency
    character_varying payment_frequency
    character_varying notes
    timestamp_with_time_zone created_at
    timestamp_with_time_zone updated_at
  }
  policy_benefits {
    uuid id PK
    uuid policy_id FK
    uuid owner_user_id FK
    uuid source_contract_document_id FK
    character_varying benefit_key
    character_varying name
    character_varying service
    character_varying plan
    character_varying selection_state
    numeric limit_amount
    numeric sublimit_amount
    character currency
    character_varying unit
    character_varying frequency
    numeric deductible_amount
    numeric copay_amount
    numeric coinsurance_percent
    date effective_from
    date effective_to
    integer source_page
    character_varying source_quote
    character_varying evidence_status
    uuid recorded_by_user_id FK
    timestamp_with_time_zone created_at
    timestamp_with_time_zone updated_at
    numeric coverage_percent
  }
  policy_contract_clauses {
    uuid id PK
    uuid policy_id FK
    uuid owner_user_id FK
    uuid source_contract_document_id FK
    character_varying clause_key
    character_varying clause_type
    character_varying title
    character_varying section_ref
    integer source_page
    character_varying source_quote
    date effective_from
    date effective_to
    character_varying evidence_status
    uuid recorded_by_user_id FK
    timestamp_with_time_zone created_at
    timestamp_with_time_zone updated_at
    character_varying source_type
    uuid analysis_run_id
  }
  policy_contract_documents {
    uuid id PK
    uuid policy_id FK
    uuid owner_user_id FK
    uuid document_id FK
    uuid legacy_version_id FK
    character_varying document_type
    character_varying version_label
    date issued_on
    date effective_from
    date effective_to
    timestamp_with_time_zone incorporated_at
    character_varying source_type
    character_varying extraction_status
    character_varying confirmation_status
    uuid modifies_document_id FK
    character_varying relation_note
    jsonb affected_clause_ids
    timestamp_with_time_zone created_at
    timestamp_with_time_zone updated_at
    integer confirmation_page
    character_varying confirmation_quote
    uuid confirmed_by_user_id FK
    timestamp_with_time_zone confirmed_at
    jsonb affected_benefit_keys
  }
  policy_versions {
    uuid id PK
    uuid policy_id FK
    integer version_number
    uuid document_id FK
    date effective_from
    character_varying status
    timestamp_with_time_zone created_at
    timestamp_with_time_zone updated_at
  }
  product_terms_versions {
    uuid id PK
    uuid insurance_product_id FK
    integer version_number
    uuid document_id FK
    date effective_from
    character_varying status
    timestamp_with_time_zone created_at
    timestamp_with_time_zone updated_at
  }
```

### Trámites y finanzas

```mermaid
erDiagram
  claim_trackings ||--o{ claim_expedient_versions : "claim_tracking_id, user_id"
  documents ||--o| claim_expedient_versions : "document_id, user_id"
  claim_trackings ||--o{ claim_receipts : "claim_tracking_id"
  claim_trackings ||--o{ claim_receipts : "claim_tracking_id, recorded_by_user_id, currency"
  claim_trackings ||--o{ claim_receipts : "claim_tracking_id, recorded_by_user_id"
  claim_trackings ||--o{ claim_requirement_evidence : "claim_tracking_id, user_id"
  documents ||--o{ claim_requirement_evidence : "document_id, user_id"
  claim_requirements ||--o{ claim_requirement_evidence : "requirement_id, claim_tracking_id"
  claim_trackings ||--o{ claim_requirements : "claim_tracking_id"
  extracted_clauses |o--o{ claim_requirements : "source_clause_id"
  users ||--o{ claim_tracking_documents : "attached_by_user_id"
  claim_trackings ||--o{ claim_tracking_documents : "claim_tracking_id, attached_by_user_id"
  documents ||--o{ claim_tracking_documents : "document_id, attached_by_user_id"
  catalog_items |o--o{ claim_tracking_documents : "document_type_item_id"
  users ||--o{ claim_tracking_steps : "actor_user_id"
  policies ||--o{ claim_trackings : "policy_id, user_id"
  users ||--o{ claim_trackings : "user_id"
  claim_trackings |o--o{ personal_expenses : "claim_tracking_id, user_id, policy_id"
  policies |o--o{ personal_expenses : "policy_id, user_id"
  users ||--o{ personal_expenses : "user_id"
  claim_expedient_versions {
    uuid id PK
    uuid claim_tracking_id FK
    uuid user_id FK
    uuid document_id FK
    integer version_number
    uuid generation_key
    jsonb manifest
    character sha256
    timestamp_with_time_zone created_at
  }
  claim_receipts {
    uuid id PK
    uuid claim_tracking_id FK
    numeric amount
    character_varying currency FK
    date received_on
    character_varying reference
    uuid recorded_by_user_id FK
    timestamp_with_time_zone created_at
    timestamp_with_time_zone updated_at
  }
  claim_requirement_evidence {
    uuid id PK
    uuid claim_tracking_id FK
    uuid requirement_id FK
    uuid document_id FK
    uuid user_id FK
    character_varying review_status
    character_varying evidence_note
    timestamp_with_time_zone reviewed_at
    timestamp_with_time_zone retired_at
    timestamp_with_time_zone created_at
    timestamp_with_time_zone updated_at
  }
  claim_requirements {
    uuid id PK
    uuid claim_tracking_id FK
    uuid source_clause_id FK
    character_varying title
    character_varying description
    boolean is_fulfilled
    timestamp_with_time_zone fulfilled_at
    timestamp_with_time_zone created_at
    timestamp_with_time_zone updated_at
  }
  claim_tracking_documents {
    uuid id PK
    uuid claim_tracking_id FK
    uuid document_id FK
    uuid attached_by_user_id FK
    timestamp_with_time_zone created_at
    timestamp_with_time_zone updated_at
    uuid document_type_item_id FK
    integer position
    boolean included_in_expedient
  }
  claim_tracking_steps {
    uuid id PK
    uuid claim_tracking_id
    uuid actor_user_id FK
    character_varying from_status
    character_varying to_status
    character_varying note
    timestamp_with_time_zone occurred_at
    timestamp_with_time_zone created_at
    timestamp_with_time_zone updated_at
  }
  claim_trackings {
    uuid id PK
    uuid user_id FK
    uuid policy_id FK
    character_varying claim_type
    character_varying insurance_type
    character_varying title
    character_varying description
    character_varying status
    date event_date
    timestamp_with_time_zone submitted_at
    date next_deadline
    numeric amount_requested
    numeric amount_approved
    numeric amount_received
    character_varying currency
    character_varying external_reference
    timestamp_with_time_zone created_at
    timestamp_with_time_zone updated_at
    character_varying care_type
    character_varying provider_name
    numeric amount_paid_provider
    date submitted_on
  }
  personal_expenses {
    uuid id PK
    uuid user_id FK
    uuid policy_id FK
    uuid claim_tracking_id FK
    character_varying expense_type
    character_varying description
    numeric amount
    character_varying currency
    date incurred_on
    timestamp_with_time_zone created_at
    timestamp_with_time_zone updated_at
  }
```

### Inteligencia artificial

```mermaid
erDiagram
  users ||--o{ agent_events : "user_id"
  ai_interactions |o--o{ agent_jobs : "interaction_id"
  agent_jobs |o--o{ agent_jobs : "parent_job_id"
  policies |o--o{ agent_jobs : "policy_id"
  policy_versions |o--o{ agent_jobs : "policy_version_id"
  agent_runs |o--o{ agent_jobs : "run_id"
  users ||--o{ agent_jobs : "user_id"
  claim_trackings |o--o{ agent_memories : "claim_tracking_id"
  chat_conversations |o--o{ agent_memories : "conversation_id"
  policies |o--o{ agent_memories : "policy_id"
  policy_versions |o--o{ agent_memories : "policy_version_id"
  agent_runs |o--o{ agent_memories : "run_id"
  users ||--o{ agent_memories : "user_id"
  ai_interactions ||--o{ agent_results : "interaction_id"
  agent_jobs |o--o{ agent_results : "job_id"
  policies |o--o{ agent_results : "policy_id"
  policy_versions |o--o{ agent_results : "policy_version_id"
  users ||--o{ agent_results : "user_id"
  policies |o--o{ agent_runs : "policy_id"
  policy_versions |o--o{ agent_runs : "policy_version_id"
  users ||--o{ agent_runs : "user_id"
  ai_interactions ||--o{ ai_citations : "ai_interaction_id"
  extracted_clauses |o--o{ ai_citations : "extracted_clause_id"
  knowledge_articles |o--o{ ai_citations : "knowledge_article_id"
  policies |o--o{ ai_interactions : "policy_id"
  policy_versions |o--o{ ai_interactions : "policy_version_id"
  users ||--o{ ai_interactions : "user_id"
  users ||--o{ ai_quota_usage : "user_id"
  policies ||--o{ chat_conversations : "policy_id"
  policy_versions ||--o{ chat_conversations : "policy_version_id"
  users ||--o{ chat_conversations : "user_id"
  ai_interactions |o--o{ chat_messages : "ai_interaction_id"
  chat_conversations ||--o{ chat_messages : "conversation_id"
  agent_events {
    uuid id PK
    uuid user_id FK
    character_varying event
    character_varying subject_type
    uuid subject_id
    uuid policy_id
    character fingerprint
    character_varying status
    smallint attempts
    timestamp_with_time_zone processed_at
    timestamp_with_time_zone created_at
    timestamp_with_time_zone updated_at
  }
  agent_jobs {
    uuid id PK
    uuid user_id FK
    character_varying agent
    character_varying trigger_event
    character_varying trigger_mode
    character_varying subject_type
    uuid subject_id
    character_varying subject_key
    uuid policy_id FK
    uuid policy_version_id FK
    character_varying agent_version
    character input_hash
    character idempotency_key
    character_varying status
    character_varying skip_reason
    smallint attempts
    smallint max_attempts
    uuid parent_job_id FK
    uuid run_id FK
    uuid interaction_id FK
    character_varying error_code
    uuid locked_by
    timestamp_with_time_zone lease_expires_at
    timestamp_with_time_zone started_at
    timestamp_with_time_zone finished_at
    timestamp_with_time_zone created_at
    timestamp_with_time_zone updated_at
    uuid lease_token
  }
  agent_memories {
    uuid id PK
    uuid user_id FK
    character_varying agent
    character_varying memory_type
    uuid policy_id FK
    uuid policy_version_id FK
    uuid claim_tracking_id FK
    uuid conversation_id FK
    uuid run_id FK
    text content_encrypted
    character_varying source_fingerprint
    timestamp_with_time_zone expires_at
    timestamp_with_time_zone invalidated_at
    timestamp_with_time_zone created_at
    timestamp_with_time_zone updated_at
  }
  agent_results {
    uuid id PK
    uuid user_id FK
    character_varying agent
    character_varying subject_type
    uuid subject_id
    character_varying subject_key
    character_varying result_key
    uuid policy_id FK
    uuid policy_version_id FK
    uuid interaction_id FK
    uuid job_id FK
    character_varying agent_version
    character input_hash
    character_varying status
    character_varying mode
    timestamp_with_time_zone superseded_at
    timestamp_with_time_zone created_at
  }
  agent_runs {
    uuid id PK
    uuid user_id FK
    uuid parent_run_id
    character_varying agent
    uuid policy_id FK
    uuid policy_version_id FK
    character_varying stop_reason
    character_varying error_code
    character_varying prompt_version
    boolean is_simulated
    character_varying model
    smallint decisions
    smallint tool_calls
    jsonb steps
    integer input_tokens
    integer output_tokens
    integer latency_ms
    timestamp_with_time_zone created_at
    timestamp_with_time_zone updated_at
  }
  ai_budget {
    smallint id PK
    bigint committed_nano
    timestamp_with_time_zone updated_at
  }
  ai_citations {
    uuid id PK
    uuid ai_interaction_id FK
    uuid extracted_clause_id FK
    uuid knowledge_article_id FK
    character_varying quoted_fragment
    timestamp_with_time_zone created_at
    timestamp_with_time_zone updated_at
    character_varying source_type
    uuid source_id
  }
  ai_interactions {
    uuid id PK
    uuid user_id FK
    character_varying agent
    uuid policy_id FK
    uuid policy_version_id FK
    character_varying prompt_version
    character_varying status
    boolean is_simulated
    character_varying model
    integer input_tokens
    integer output_tokens
    integer latency_ms
    character_varying error_code
    text result_encrypted
    timestamp_with_time_zone created_at
    timestamp_with_time_zone updated_at
  }
  ai_provider_attempts {
    uuid id PK
    uuid operation_id
    smallint attempt
    character_varying agent
    character_varying model
    boolean thinking
    character_varying status
    character_varying outcome
    bigint reserved_nano
    bigint charged_nano
    integer input_tokens
    integer cached_input_tokens
    integer output_tokens
    integer reasoning_tokens
    timestamp_with_time_zone created_at
    timestamp_with_time_zone settled_at
  }
  ai_quota_usage {
    uuid id PK
    uuid user_id FK
    timestamp_with_time_zone created_at
  }
  chat_conversations {
    uuid id PK
    uuid user_id FK
    uuid policy_id FK
    uuid policy_version_id FK
    timestamp_with_time_zone created_at
    timestamp_with_time_zone updated_at
  }
  chat_messages {
    uuid id PK
    uuid conversation_id FK
    character_varying role
    text content_encrypted
    uuid ai_interaction_id FK
    timestamp_with_time_zone created_at
    timestamp_with_time_zone updated_at
  }
```

### Conocimiento y asistencia

```mermaid
erDiagram
  assistance_providers ||--o{ assistance_contacts : "provider_id, organization_id, data_origin"
  organizations ||--o{ assistance_contacts : "organization_id"
  assistance_providers ||--o{ assistance_contacts : "provider_id"
  users ||--o{ assistance_contacts : "verified_by_user_id"
  organizations ||--o{ assistance_providers : "organization_id"
  users ||--o{ assistance_providers : "verified_by_user_id"
  users |o--o{ catalog_items : "created_by"
  organizations |o--o{ catalog_items : "organization_id"
  catalog_items |o--o{ catalog_items : "parent_id"
  users |o--o{ catalog_items : "updated_by"
  organizations |o--o{ knowledge_articles : "organization_id"
  knowledge_sources ||--o{ knowledge_articles : "source_id"
  organizations |o--o{ knowledge_sources : "organization_id"
  users |o--o{ knowledge_sources : "verified_by"
  assistance_contacts {
    uuid id PK
    uuid provider_id FK
    uuid organization_id FK
    character_varying data_origin FK
    character_varying name
    character_varying role
    character_varying phone
    character_varying email
    character_varying source_name
    character_varying source_url
    date source_updated_at
    timestamp_with_time_zone verified_at
    uuid verified_by_user_id FK
    boolean is_active
    timestamp_with_time_zone created_at
    timestamp_with_time_zone updated_at
  }
  assistance_providers {
    uuid id PK
    uuid organization_id FK
    character_varying data_origin
    character_varying name
    character_varying category
    character_varying specialty
    jsonb services
    character_varying location
    character_varying service_area
    character_varying source_name
    character_varying source_url
    date source_updated_at
    timestamp_with_time_zone verified_at
    uuid verified_by_user_id FK
    date effective_from
    date effective_until
    character_varying visibility
    character_varying status
    timestamp_with_time_zone created_at
    timestamp_with_time_zone updated_at
    character_varying policy_type
    jsonb details
  }
  catalog_items {
    uuid id PK
    character_varying catalog_code
    uuid organization_id FK
    uuid parent_id FK
    character_varying code
    character_varying label
    text value
    integer sort_order
    boolean is_active
    character_varying source_name
    character_varying source_url
    date source_updated_at
    uuid created_by FK
    uuid updated_by FK
    timestamp_with_time_zone created_at
    timestamp_with_time_zone updated_at
  }
  knowledge_articles {
    uuid id PK
    uuid series_id
    integer version_number
    character_varying title
    text content
    character_varying article_type
    character_varying visibility
    uuid organization_id FK
    character_varying policy_type
    uuid source_id FK
    timestamp_with_time_zone verified_at
    character_varying status
    timestamp_with_time_zone created_at
    timestamp_with_time_zone updated_at
  }
  knowledge_sources {
    uuid id PK
    character_varying name
    character_varying publisher
    character_varying reference_url
    uuid organization_id FK
    timestamp_with_time_zone verified_at
    uuid verified_by FK
    timestamp_with_time_zone created_at
    timestamp_with_time_zone updated_at
  }
```

### Notificaciones y automatizaciones

```mermaid
erDiagram
  users ||--o{ notification_preferences : "user_id"
  users ||--o{ notifications : "user_id"
  automation_runs {
    uuid id PK
    character_varying workflow
    character_varying status
    character signature_hash
    character_varying correlation_id
    character_varying error_code
    integer selected
    integer created
    integer duplicates
    integer emails_sent
    integer emails_failed
    integer emails_skipped
    character_varying email_mode
    timestamp_with_time_zone started_at
    timestamp_with_time_zone finished_at
    integer duration_ms
  }
  notification_preferences {
    uuid id PK
    uuid user_id FK
    character_varying type
    boolean email_enabled
    timestamp_with_time_zone created_at
    timestamp_with_time_zone updated_at
  }
  notifications {
    uuid id PK
    uuid user_id FK
    character_varying channel
    character_varying type
    character_varying title
    character_varying body
    character_varying dedupe_key
    timestamp_with_time_zone sent_at
    timestamp_with_time_zone read_at
    timestamp_with_time_zone last_attempt_at
    smallint attempts
    timestamp_with_time_zone created_at
    timestamp_with_time_zone updated_at
    character_varying provider_message_id
    character_varying delivery_status
    character_varying delivery_error_code
    timestamp_with_time_zone delivery_updated_at
  }
```

### Privacidad y auditoría

```mermaid
erDiagram
  users |o--o{ privacy_requests : "handled_by_user_id"
  users ||--o{ privacy_requests : "user_id"
  audit_logs {
    uuid id PK
    timestamp_with_time_zone occurred_at
    uuid actor_user_id
    character_varying actor_role
    character_varying action
    character_varying outcome
    character_varying resource_type
    uuid resource_id
    uuid organization_id
    uuid correlation_id
    character_varying detail_code
  }
  integration_logs {
    uuid id PK
    character_varying service
    character_varying operation
    character_varying mode
    character_varying outcome
    character_varying error_code
    uuid correlation_id
    timestamp_with_time_zone created_at
  }
  privacy_requests {
    uuid id PK
    uuid user_id FK
    character_varying request_type
    character_varying status
    uuid handled_by_user_id FK
    timestamp_with_time_zone resolved_at
    timestamp_with_time_zone created_at
    timestamp_with_time_zone updated_at
  }
```

## 3. Diccionario de datos

### agent_events

Bandeja de salida (outbox) de eventos de negocio que activan agentes, escrita en la transacción del cambio.

| Columna | Tipo | Nulo | Valor por defecto | Clave |
| --- | --- | --- | --- | --- |
| id | uuid | no | gen_random_uuid() | PK |
| user_id | uuid | no |  | FK → users; UNIQUE (compuesta) |
| event | character varying(40) | no |  | UNIQUE (compuesta) |
| subject_type | character varying(20) | no |  | UNIQUE (compuesta) |
| subject_id | uuid | no |  | UNIQUE (compuesta) |
| policy_id | uuid | sí |  |  |
| fingerprint | character(64) | no |  | UNIQUE (compuesta) |
| status | character varying(10) | no | 'pending'::character varying |  |
| attempts | smallint | no | 0 |  |
| processed_at | timestamp with time zone | sí |  |  |
| created_at | timestamp with time zone | no | now() |  |
| updated_at | timestamp with time zone | no | now() |  |

Restricciones:

- `agent_events_attempts_ck`: `CHECK ((attempts >= 0))`
- `agent_events_event_ck`: `CHECK (((event)::text = ANY ((ARRAY['policy_created'::character varying, 'policy_version_added'::character varying, 'analysis_confirmed'::character varying, 'claim_created'::character varying, 'claim_document_attached'::character varying, 'claim_status_changed'::character varying])::text[])))`
- `agent_events_processed_ck`: `CHECK ((((status)::text <> 'processed'::text) OR (processed_at IS NOT NULL)))`
- `agent_events_status_ck`: `CHECK (((status)::text = ANY ((ARRAY['pending'::character varying, 'processed'::character varying, 'failed'::character varying, 'cancelled'::character varying])::text[])))`
- `agent_events_subject_ck`: `CHECK (((subject_type)::text = ANY ((ARRAY['policy_version'::character varying, 'claim'::character varying])::text[])))`
- `agent_events_user_id_fkey`: `FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE`
- `agent_events_pkey`: `PRIMARY KEY (id)`
- `agent_events_idempotency_uk`: `UNIQUE (user_id, event, subject_type, subject_id, fingerprint)`

Índices:

- `agent_events_idempotency_uk`: `UNIQUE agent_events USING btree (user_id, event, subject_type, subject_id, fingerprint)`
- `agent_events_pending_idx`: `agent_events USING btree (created_at) WHERE ((status)::text = 'pending'::text)`
- `agent_events_pkey`: `UNIQUE agent_events USING btree (id)`
- `agent_events_user_idx`: `agent_events USING btree (user_id, created_at DESC)`

Disparadores:

- `agent_events_open_account` → `reject_closed_account()`

### agent_jobs

Cola persistente de trabajos de agentes activados por eventos de negocio (ADR 0034).

| Columna | Tipo | Nulo | Valor por defecto | Clave |
| --- | --- | --- | --- | --- |
| id | uuid | no | gen_random_uuid() | PK |
| user_id | uuid | no |  | FK → users; UNIQUE (compuesta) |
| agent | character varying(24) | no |  | UNIQUE (compuesta) |
| trigger_event | character varying(40) | no |  |  |
| trigger_mode | character varying(10) | no |  |  |
| subject_type | character varying(20) | no |  |  |
| subject_id | uuid | sí |  |  |
| subject_key | character varying(64) | no | ''::character varying |  |
| policy_id | uuid | sí |  | FK → policies |
| policy_version_id | uuid | sí |  | FK → policy_versions |
| agent_version | character varying(40) | no |  |  |
| input_hash | character(64) | no |  |  |
| idempotency_key | character(64) | no |  | UNIQUE (compuesta) |
| status | character varying(10) | no |  |  |
| skip_reason | character varying(30) | sí |  |  |
| attempts | smallint | no | 0 |  |
| max_attempts | smallint | no | 3 |  |
| parent_job_id | uuid | sí |  | FK → agent_jobs |
| run_id | uuid | sí |  | FK → agent_runs |
| interaction_id | uuid | sí |  | FK → ai_interactions |
| error_code | character varying(40) | sí |  |  |
| locked_by | uuid | sí |  |  |
| lease_expires_at | timestamp with time zone | sí |  |  |
| started_at | timestamp with time zone | sí |  |  |
| finished_at | timestamp with time zone | sí |  |  |
| created_at | timestamp with time zone | no | now() |  |
| updated_at | timestamp with time zone | no | now() |  |
| lease_token | uuid | sí |  |  |

Restricciones:

- `agent_jobs_agent_ck`: `CHECK (((agent)::text = ANY ((ARRAY['policy_reader'::character varying, 'coverage_ai'::character varying, 'exclusion_ai'::character varying, 'cost_advisor'::character varying, 'document_check'::character varying, 'claim_assistant'::character varying, 'financial_insights'::character varying])::text[])))`
- `agent_jobs_attempts_ck`: `CHECK (((attempts >= 0) AND (attempts <= max_attempts)))`
- `agent_jobs_event_ck`: `CHECK (((trigger_event)::text = ANY ((ARRAY['policy_created'::character varying, 'policy_version_added'::character varying, 'analysis_requested'::character varying, 'analysis_confirmed'::character varying, 'insights_refresh_requested'::character varying, 'claim_created'::character varying, 'claim_document_attached'::character varying, 'claim_status_changed'::character varying, 'claim_insights_refresh_requested'::character varying, 'finance_insights_requested'::character varying, 'cost_estimate_requested'::character varying])::text[])))`
- `agent_jobs_finished_ck`: `CHECK ((((status)::text = ANY ((ARRAY['succeeded'::character varying, 'skipped'::character varying, 'failed'::character varying])::text[])) OR (finished_at IS NULL)))`
- `agent_jobs_lease_ck`: `CHECK ((((status)::text <> 'running'::text) OR (lease_expires_at IS NOT NULL)))`
- `agent_jobs_max_attempts_ck`: `CHECK (((max_attempts >= 1) AND (max_attempts <= 10)))`
- `agent_jobs_mode_ck`: `CHECK (((trigger_mode)::text = ANY ((ARRAY['automatic'::character varying, 'explicit'::character varying])::text[])))`
- `agent_jobs_skip_ck`: `CHECK (((skip_reason)::text = ANY ((ARRAY['CONSENT_REQUIRED'::character varying, 'CONSENT_REVOKED'::character varying, 'QUOTA'::character varying, 'AUTO_LIMIT'::character varying, 'BUDGET'::character varying, 'NO_SOURCES'::character varying, 'NO_DATA'::character varying, 'NO_REQUIREMENTS'::character varying, 'NOT_CONFIRMED'::character varying, 'TERMINAL_STATE'::character varying, 'RESULT_CURRENT'::character varying, 'AI_DISABLED'::character varying, 'AWAITING_AUTHORIZATION'::character varying])::text[])))`
- `agent_jobs_skip_reason_ck`: `CHECK ((((status)::text <> 'skipped'::text) OR (skip_reason IS NOT NULL)))`
- `agent_jobs_status_ck`: `CHECK (((status)::text = ANY ((ARRAY['queued'::character varying, 'running'::character varying, 'succeeded'::character varying, 'skipped'::character varying, 'failed'::character varying])::text[])))`
- `agent_jobs_subject_ck`: `CHECK (((subject_type)::text = ANY ((ARRAY['policy_version'::character varying, 'claim'::character varying, 'finance_scope'::character varying, 'policy'::character varying])::text[])))`
- `agent_jobs_subject_id_ck`: `CHECK (((subject_id IS NOT NULL) OR ((subject_type)::text = 'finance_scope'::text)))`
- `agent_jobs_interaction_id_fkey`: `FOREIGN KEY (interaction_id) REFERENCES ai_interactions(id) ON DELETE SET NULL`
- `agent_jobs_parent_job_id_fkey`: `FOREIGN KEY (parent_job_id) REFERENCES agent_jobs(id) ON DELETE SET NULL`
- `agent_jobs_policy_id_fkey`: `FOREIGN KEY (policy_id) REFERENCES policies(id) ON DELETE CASCADE`
- `agent_jobs_policy_version_id_fkey`: `FOREIGN KEY (policy_version_id) REFERENCES policy_versions(id) ON DELETE CASCADE`
- `agent_jobs_run_id_fkey`: `FOREIGN KEY (run_id) REFERENCES agent_runs(id) ON DELETE SET NULL`
- `agent_jobs_user_id_fkey`: `FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE`
- `agent_jobs_pkey`: `PRIMARY KEY (id)`
- `agent_jobs_idempotency_uk`: `UNIQUE (user_id, agent, idempotency_key)`

Índices:

- `agent_jobs_idempotency_uk`: `UNIQUE agent_jobs USING btree (user_id, agent, idempotency_key)`
- `agent_jobs_interaction_id_idx`: `agent_jobs USING btree (interaction_id)`
- `agent_jobs_parent_job_id_idx`: `agent_jobs USING btree (parent_job_id)`
- `agent_jobs_pending_idx`: `agent_jobs USING btree (created_at) WHERE ((status)::text = ANY ((ARRAY['queued'::character varying, 'running'::character varying])::text[]))`
- `agent_jobs_pkey`: `UNIQUE agent_jobs USING btree (id)`
- `agent_jobs_policy_id_idx`: `agent_jobs USING btree (policy_id)`
- `agent_jobs_policy_version_id_idx`: `agent_jobs USING btree (policy_version_id)`
- `agent_jobs_run_id_idx`: `agent_jobs USING btree (run_id)`
- `agent_jobs_subject_idx`: `agent_jobs USING btree (subject_type, subject_id)`
- `agent_jobs_user_idx`: `agent_jobs USING btree (user_id, created_at DESC)`

Disparadores:

- `agent_jobs_open_account` → `reject_closed_account()`

### agent_memories

Memoria episódica de los agentes, con expiración de 90 días e invalidación.

| Columna | Tipo | Nulo | Valor por defecto | Clave |
| --- | --- | --- | --- | --- |
| id | uuid | no | gen_random_uuid() | PK |
| user_id | uuid | no |  | FK → users |
| agent | character varying(24) | no |  |  |
| memory_type | character varying(12) | no |  |  |
| policy_id | uuid | sí |  | FK → policies |
| policy_version_id | uuid | sí |  | FK → policy_versions |
| claim_tracking_id | uuid | sí |  | FK → claim_trackings |
| conversation_id | uuid | sí |  | FK → chat_conversations |
| run_id | uuid | sí |  | FK → agent_runs |
| content_encrypted | text | no |  |  |
| source_fingerprint | character varying(64) | no |  |  |
| expires_at | timestamp with time zone | no |  |  |
| invalidated_at | timestamp with time zone | sí |  |  |
| created_at | timestamp with time zone | no | now() |  |
| updated_at | timestamp with time zone | no | now() |  |

Restricciones:

- `agent_memories_agent_ck`: `CHECK (((agent)::text = ANY ((ARRAY['policy_reader'::character varying, 'coverage_ai'::character varying, 'exclusion_ai'::character varying, 'cost_advisor'::character varying, 'document_check'::character varying, 'seguro_chat'::character varying, 'claim_assistant'::character varying, 'financial_insights'::character varying])::text[])))`
- `agent_memories_type_ck`: `CHECK (((memory_type)::text = 'episodic'::text))`
- `agent_memories_claim_tracking_id_fkey`: `FOREIGN KEY (claim_tracking_id) REFERENCES claim_trackings(id) ON DELETE CASCADE`
- `agent_memories_conversation_id_fkey`: `FOREIGN KEY (conversation_id) REFERENCES chat_conversations(id) ON DELETE CASCADE`
- `agent_memories_policy_id_fkey`: `FOREIGN KEY (policy_id) REFERENCES policies(id) ON DELETE CASCADE`
- `agent_memories_policy_version_id_fkey`: `FOREIGN KEY (policy_version_id) REFERENCES policy_versions(id) ON DELETE CASCADE`
- `agent_memories_run_id_fkey`: `FOREIGN KEY (run_id) REFERENCES agent_runs(id) ON DELETE SET NULL`
- `agent_memories_user_id_fkey`: `FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE`
- `agent_memories_pkey`: `PRIMARY KEY (id)`

Índices:

- `agent_memories_claim_tracking_id_idx`: `agent_memories USING btree (claim_tracking_id)`
- `agent_memories_conversation_id_idx`: `agent_memories USING btree (conversation_id)`
- `agent_memories_pkey`: `UNIQUE agent_memories USING btree (id)`
- `agent_memories_policy_id_idx`: `agent_memories USING btree (policy_id)`
- `agent_memories_policy_version_id_idx`: `agent_memories USING btree (policy_version_id)`
- `agent_memories_recall_idx`: `agent_memories USING btree (user_id, agent, policy_version_id, expires_at)`
- `agent_memories_run_id_idx`: `agent_memories USING btree (run_id)`

Disparadores:

- `agent_memories_open_account` → `reject_closed_account()`

### agent_results

Índice del resultado vigente de cada agente; el contenido cifrado está en ai_interactions.

| Columna | Tipo | Nulo | Valor por defecto | Clave |
| --- | --- | --- | --- | --- |
| id | uuid | no | gen_random_uuid() | PK |
| user_id | uuid | no |  | FK → users |
| agent | character varying(24) | no |  |  |
| subject_type | character varying(20) | no |  |  |
| subject_id | uuid | sí |  |  |
| subject_key | character varying(64) | no | ''::character varying |  |
| result_key | character varying(64) | no | 'current'::character varying |  |
| policy_id | uuid | sí |  | FK → policies |
| policy_version_id | uuid | sí |  | FK → policy_versions |
| interaction_id | uuid | no |  | FK → ai_interactions |
| job_id | uuid | sí |  | FK → agent_jobs |
| agent_version | character varying(40) | no |  |  |
| input_hash | character(64) | no |  |  |
| status | character varying(20) | no |  |  |
| mode | character varying(10) | no |  |  |
| superseded_at | timestamp with time zone | sí |  |  |
| created_at | timestamp with time zone | no | now() |  |

Restricciones:

- `agent_results_agent_ck`: `CHECK (((agent)::text = ANY ((ARRAY['policy_reader'::character varying, 'coverage_ai'::character varying, 'exclusion_ai'::character varying, 'cost_advisor'::character varying, 'document_check'::character varying, 'claim_assistant'::character varying, 'financial_insights'::character varying])::text[])))`
- `agent_results_mode_ck`: `CHECK (((mode)::text = ANY ((ARRAY['live'::character varying, 'simulated'::character varying, 'none'::character varying])::text[])))`
- `agent_results_status_ck`: `CHECK (((status)::text = ANY ((ARRAY['answered'::character varying, 'insufficient_info'::character varying, 'provider_error'::character varying, 'no_call'::character varying])::text[])))`
- `agent_results_subject_ck`: `CHECK (((subject_type)::text = ANY ((ARRAY['policy_version'::character varying, 'claim'::character varying, 'finance_scope'::character varying, 'policy'::character varying])::text[])))`
- `agent_results_subject_id_ck`: `CHECK (((subject_id IS NOT NULL) OR ((subject_type)::text = 'finance_scope'::text)))`
- `agent_results_interaction_id_fkey`: `FOREIGN KEY (interaction_id) REFERENCES ai_interactions(id) ON DELETE CASCADE`
- `agent_results_job_id_fkey`: `FOREIGN KEY (job_id) REFERENCES agent_jobs(id) ON DELETE SET NULL`
- `agent_results_policy_id_fkey`: `FOREIGN KEY (policy_id) REFERENCES policies(id) ON DELETE CASCADE`
- `agent_results_policy_version_id_fkey`: `FOREIGN KEY (policy_version_id) REFERENCES policy_versions(id) ON DELETE CASCADE`
- `agent_results_user_id_fkey`: `FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE`
- `agent_results_pkey`: `PRIMARY KEY (id)`

Índices:

- `agent_results_current_uk`: `UNIQUE agent_results USING btree (user_id, agent, subject_type, COALESCE(subject_id, '00000000-0000-0000-0000-000000000000'::uuid), subject_key, result_key) WHERE (superseded_at IS NULL)`
- `agent_results_interaction_idx`: `agent_results USING btree (interaction_id)`
- `agent_results_job_id_idx`: `agent_results USING btree (job_id)`
- `agent_results_pkey`: `UNIQUE agent_results USING btree (id)`
- `agent_results_policy_id_idx`: `agent_results USING btree (policy_id)`
- `agent_results_policy_version_id_idx`: `agent_results USING btree (policy_version_id)`
- `agent_results_subject_idx`: `agent_results USING btree (user_id, subject_type, subject_id)`

Disparadores:

- `agent_results_open_account` → `reject_closed_account()`

### agent_runs

Traza técnica de cada ejecución de agente: pasos y consumo, sin prompts ni resultados.

| Columna | Tipo | Nulo | Valor por defecto | Clave |
| --- | --- | --- | --- | --- |
| id | uuid | no |  | PK |
| user_id | uuid | no |  | FK → users |
| parent_run_id | uuid | sí |  |  |
| agent | character varying(24) | no |  |  |
| policy_id | uuid | sí |  | FK → policies |
| policy_version_id | uuid | sí |  | FK → policy_versions |
| stop_reason | character varying(24) | no |  |  |
| error_code | character varying(40) | sí |  |  |
| prompt_version | character varying(40) | no |  |  |
| is_simulated | boolean | no |  |  |
| model | character varying(60) | sí |  |  |
| decisions | smallint | no |  |  |
| tool_calls | smallint | no |  |  |
| steps | jsonb | no | '[]'::jsonb |  |
| input_tokens | integer | sí |  |  |
| output_tokens | integer | sí |  |  |
| latency_ms | integer | no |  |  |
| created_at | timestamp with time zone | no | now() |  |
| updated_at | timestamp with time zone | no | now() |  |

Restricciones:

- `agent_runs_agent_ck`: `CHECK (((agent)::text = ANY ((ARRAY['policy_reader'::character varying, 'coverage_ai'::character varying, 'exclusion_ai'::character varying, 'cost_advisor'::character varying, 'document_check'::character varying, 'seguro_chat'::character varying, 'claim_assistant'::character varying, 'financial_insights'::character varying])::text[])))`
- `agent_runs_decisions_ck`: `CHECK ((decisions >= 0))`
- `agent_runs_stop_ck`: `CHECK (((stop_reason)::text = ANY ((ARRAY['final'::character varying, 'clarification'::character varying, 'abstention'::character varying, 'step_limit'::character varying, 'tool_limit'::character varying, 'time_limit'::character varying, 'token_limit'::character varying, 'repetition_limit'::character varying, 'invalid_decisions'::character varying, 'error'::character varying])::text[])))`
- `agent_runs_tools_ck`: `CHECK ((tool_calls >= 0))`
- `agent_runs_policy_id_fkey`: `FOREIGN KEY (policy_id) REFERENCES policies(id) ON DELETE CASCADE`
- `agent_runs_policy_version_id_fkey`: `FOREIGN KEY (policy_version_id) REFERENCES policy_versions(id) ON DELETE CASCADE`
- `agent_runs_user_id_fkey`: `FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE`
- `agent_runs_pkey`: `PRIMARY KEY (id)`

Índices:

- `agent_runs_pkey`: `UNIQUE agent_runs USING btree (id)`
- `agent_runs_policy_idx`: `agent_runs USING btree (policy_id)`
- `agent_runs_user_idx`: `agent_runs USING btree (user_id, created_at)`
- `agent_runs_version_idx`: `agent_runs USING btree (policy_version_id)`

Disparadores:

- `agent_runs_open_account` → `reject_closed_account()`

### ai_budget

Presupuesto acumulado de IA.

| Columna | Tipo | Nulo | Valor por defecto | Clave |
| --- | --- | --- | --- | --- |
| id | smallint | no |  | PK |
| committed_nano | bigint | no | 0 |  |
| updated_at | timestamp with time zone | no | now() |  |

Restricciones:

- `ai_budget_committed_ck`: `CHECK ((committed_nano >= 0))`
- `ai_budget_single_ck`: `CHECK ((id = 1))`
- `ai_budget_pkey`: `PRIMARY KEY (id)`

Índices:

- `ai_budget_pkey`: `UNIQUE ai_budget USING btree (id)`

### ai_citations

Citas verificadas de una respuesta.

| Columna | Tipo | Nulo | Valor por defecto | Clave |
| --- | --- | --- | --- | --- |
| id | uuid | no | gen_random_uuid() | PK |
| ai_interaction_id | uuid | no |  | FK → ai_interactions |
| extracted_clause_id | uuid | sí |  | FK → extracted_clauses |
| knowledge_article_id | uuid | sí |  | FK → knowledge_articles |
| quoted_fragment | character varying(500) | no |  |  |
| created_at | timestamp with time zone | no | now() |  |
| updated_at | timestamp with time zone | no | now() |  |
| source_type | character varying(24) | sí |  |  |
| source_id | uuid | sí |  |  |

Restricciones:

- `ai_citations_source_ck`: `CHECK ((((source_id IS NULL) AND (source_type IS NULL) AND (num_nonnulls(extracted_clause_id, knowledge_article_id) = 1)) OR ((source_id IS NOT NULL) AND (source_type IS NOT NULL) AND ((extracted_clause_id IS NULL) OR (((source_type)::text = 'clause'::text) AND (extracted_clause_id = source_id))) AND ((knowledge_article_id IS NULL) OR (((source_type)::text = 'knowledge'::text) AND (knowledge_article_id = source_id))))))`
- `ai_citations_source_type_ck`: `CHECK (((source_type IS NULL) OR ((source_type)::text = ANY ((ARRAY['clause'::character varying, 'knowledge'::character varying, 'benefit'::character varying, 'contract_clause'::character varying])::text[]))))`
- `ai_citations_ai_interaction_id_fkey`: `FOREIGN KEY (ai_interaction_id) REFERENCES ai_interactions(id) ON DELETE CASCADE`
- `ai_citations_extracted_clause_id_fkey`: `FOREIGN KEY (extracted_clause_id) REFERENCES extracted_clauses(id) ON DELETE CASCADE`
- `ai_citations_knowledge_article_id_fkey`: `FOREIGN KEY (knowledge_article_id) REFERENCES knowledge_articles(id) ON DELETE RESTRICT`
- `ai_citations_pkey`: `PRIMARY KEY (id)`

Índices:

- `ai_citations_interaction_idx`: `ai_citations USING btree (ai_interaction_id)`
- `ai_citations_pkey`: `UNIQUE ai_citations USING btree (id)`

### ai_interactions

Ejecuciones de los agentes.

| Columna | Tipo | Nulo | Valor por defecto | Clave |
| --- | --- | --- | --- | --- |
| id | uuid | no | gen_random_uuid() | PK |
| user_id | uuid | no |  | FK → users |
| agent | character varying(24) | no |  |  |
| policy_id | uuid | sí |  | FK → policies |
| policy_version_id | uuid | sí |  | FK → policy_versions |
| prompt_version | character varying(40) | no |  |  |
| status | character varying(24) | no |  |  |
| is_simulated | boolean | no |  |  |
| model | character varying(60) | sí |  |  |
| input_tokens | integer | sí |  |  |
| output_tokens | integer | sí |  |  |
| latency_ms | integer | sí |  |  |
| error_code | character varying(40) | sí |  |  |
| result_encrypted | text | sí |  |  |
| created_at | timestamp with time zone | no | now() |  |
| updated_at | timestamp with time zone | no | now() |  |

Restricciones:

- `ai_interactions_agent_ck`: `CHECK (((agent)::text = ANY ((ARRAY['policy_reader'::character varying, 'coverage_ai'::character varying, 'exclusion_ai'::character varying, 'cost_advisor'::character varying, 'document_check'::character varying, 'seguro_chat'::character varying, 'claim_assistant'::character varying, 'financial_insights'::character varying])::text[])))`
- `ai_interactions_status_ck`: `CHECK (((status)::text = ANY ((ARRAY['answered'::character varying, 'insufficient_info'::character varying, 'blocked_by_validator'::character varying, 'provider_error'::character varying])::text[])))`
- `ai_interactions_policy_id_fkey`: `FOREIGN KEY (policy_id) REFERENCES policies(id) ON DELETE CASCADE`
- `ai_interactions_policy_version_id_fkey`: `FOREIGN KEY (policy_version_id) REFERENCES policy_versions(id) ON DELETE CASCADE`
- `ai_interactions_user_id_fkey`: `FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE`
- `ai_interactions_pkey`: `PRIMARY KEY (id)`

Índices:

- `ai_interactions_pkey`: `UNIQUE ai_interactions USING btree (id)`
- `ai_interactions_user_idx`: `ai_interactions USING btree (user_id, created_at)`
- `ai_interactions_version_idx`: `ai_interactions USING btree (policy_version_id, agent, created_at)`

Disparadores:

- `ai_interactions_open_account` → `reject_closed_account()`

### ai_provider_attempts

Intentos y costo ante el proveedor, sin usuario.

| Columna | Tipo | Nulo | Valor por defecto | Clave |
| --- | --- | --- | --- | --- |
| id | uuid | no | gen_random_uuid() | PK |
| operation_id | uuid | no |  | UNIQUE (compuesta) |
| attempt | smallint | no |  | UNIQUE (compuesta) |
| agent | character varying(24) | no |  |  |
| model | character varying(60) | no |  |  |
| thinking | boolean | no |  |  |
| status | character varying(12) | no | 'reserved'::character varying |  |
| outcome | character varying(24) | sí |  |  |
| reserved_nano | bigint | no |  |  |
| charged_nano | bigint | no |  |  |
| input_tokens | integer | sí |  |  |
| cached_input_tokens | integer | sí |  |  |
| output_tokens | integer | sí |  |  |
| reasoning_tokens | integer | sí |  |  |
| created_at | timestamp with time zone | no | now() |  |
| settled_at | timestamp with time zone | sí |  |  |

Restricciones:

- `ai_provider_attempts_charged_ck`: `CHECK ((charged_nano >= 0))`
- `ai_provider_attempts_number_ck`: `CHECK ((attempt = ANY (ARRAY[1, 2])))`
- `ai_provider_attempts_reserved_ck`: `CHECK ((reserved_nano > 0))`
- `ai_provider_attempts_status_ck`: `CHECK (((status)::text = ANY ((ARRAY['reserved'::character varying, 'settled'::character varying, 'uncertain'::character varying, 'released'::character varying])::text[])))`
- `ai_provider_attempts_pkey`: `PRIMARY KEY (id)`
- `ai_provider_attempts_operation_uk`: `UNIQUE (operation_id, attempt)`

Índices:

- `ai_provider_attempts_operation_uk`: `UNIQUE ai_provider_attempts USING btree (operation_id, attempt)`
- `ai_provider_attempts_pkey`: `UNIQUE ai_provider_attempts USING btree (id)`
- `ai_provider_attempts_report_idx`: `ai_provider_attempts USING btree (agent, model, created_at)`

### ai_quota_usage

Cupo diario por usuario.

| Columna | Tipo | Nulo | Valor por defecto | Clave |
| --- | --- | --- | --- | --- |
| id | uuid | no | gen_random_uuid() | PK |
| user_id | uuid | no |  | FK → users |
| created_at | timestamp with time zone | no | now() |  |

Restricciones:

- `ai_quota_usage_user_id_fkey`: `FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE`
- `ai_quota_usage_pkey`: `PRIMARY KEY (id)`

Índices:

- `ai_quota_usage_pkey`: `UNIQUE ai_quota_usage USING btree (id)`
- `ai_quota_usage_user_idx`: `ai_quota_usage USING btree (user_id, created_at)`

Disparadores:

- `ai_quota_usage_open_account` → `reject_closed_account()`

### assistance_contacts

Contactos de asistencia (datos de terceros institucionales).

| Columna | Tipo | Nulo | Valor por defecto | Clave |
| --- | --- | --- | --- | --- |
| id | uuid | no | gen_random_uuid() | PK |
| provider_id | uuid | no |  | FK → assistance_providers (compuesta); FK → assistance_providers |
| organization_id | uuid | no |  | FK → assistance_providers (compuesta); FK → organizations |
| data_origin | character varying(16) | no |  | FK → assistance_providers (compuesta) |
| name | character varying(120) | no |  |  |
| role | character varying(100) | sí |  |  |
| phone | character varying(40) | sí |  |  |
| email | character varying(254) | sí |  |  |
| source_name | character varying(160) | no |  |  |
| source_url | character varying(500) | sí |  |  |
| source_updated_at | date | no |  |  |
| verified_at | timestamp with time zone | no |  |  |
| verified_by_user_id | uuid | no |  | FK → users |
| is_active | boolean | no | true |  |
| created_at | timestamp with time zone | no | now() |  |
| updated_at | timestamp with time zone | no | now() |  |

Restricciones:

- `assistance_contact_reachability_ck`: `CHECK (((phone IS NOT NULL) OR (email IS NOT NULL)))`
- `assistance_contacts_data_origin_check`: `CHECK (((data_origin)::text = ANY ((ARRAY['institutional'::character varying, 'synthetic'::character varying])::text[])))`
- `assistance_contacts_name_check`: `CHECK ((length(btrim((name)::text)) >= 2))`
- `assistance_contacts_source_name_check`: `CHECK ((length(btrim((source_name)::text)) > 0))`
- `assistance_contact_provider_org_origin_fk`: `FOREIGN KEY (provider_id, organization_id, data_origin) REFERENCES assistance_providers(id, organization_id, data_origin) ON DELETE RESTRICT`
- `assistance_contacts_organization_id_fkey`: `FOREIGN KEY (organization_id) REFERENCES organizations(id) ON DELETE RESTRICT`
- `assistance_contacts_provider_id_fkey`: `FOREIGN KEY (provider_id) REFERENCES assistance_providers(id) ON DELETE RESTRICT`
- `assistance_contacts_verified_by_user_id_fkey`: `FOREIGN KEY (verified_by_user_id) REFERENCES users(id) ON DELETE RESTRICT`
- `assistance_contacts_pkey`: `PRIMARY KEY (id)`

Índices:

- `assistance_contacts_pkey`: `UNIQUE assistance_contacts USING btree (id)`
- `assistance_contacts_provider_active_idx`: `assistance_contacts USING btree (provider_id, is_active)`

### assistance_providers

Directorio de proveedores.

| Columna | Tipo | Nulo | Valor por defecto | Clave |
| --- | --- | --- | --- | --- |
| id | uuid | no | gen_random_uuid() | PK; UNIQUE (compuesta) |
| organization_id | uuid | no |  | FK → organizations; UNIQUE (compuesta) |
| data_origin | character varying(16) | no |  | UNIQUE (compuesta) |
| name | character varying(160) | no |  |  |
| category | character varying(40) | no |  |  |
| specialty | character varying(100) | sí |  |  |
| services | jsonb | no | '[]'::jsonb |  |
| location | character varying(300) | sí |  |  |
| service_area | character varying(160) | sí |  |  |
| source_name | character varying(160) | no |  |  |
| source_url | character varying(500) | sí |  |  |
| source_updated_at | date | no |  |  |
| verified_at | timestamp with time zone | no |  |  |
| verified_by_user_id | uuid | no |  | FK → users |
| effective_from | date | no |  |  |
| effective_until | date | sí |  |  |
| visibility | character varying(24) | no | 'insured'::character varying |  |
| status | character varying(16) | no | 'active'::character varying |  |
| created_at | timestamp with time zone | no | now() |  |
| updated_at | timestamp with time zone | no | now() |  |
| policy_type | character varying(16) | sí |  |  |
| details | jsonb | no | '{}'::jsonb |  |

Restricciones:

- `assistance_provider_details_ck`: `CHECK ((jsonb_typeof(details) = 'object'::text))`
- `assistance_provider_policy_type_ck`: `CHECK (((policy_type IS NULL) OR ((policy_type)::text = ANY ((ARRAY['medical'::character varying, 'auto'::character varying, 'life'::character varying, 'travel'::character varying, 'home'::character varying])::text[]))))`
- `assistance_providers_category_check`: `CHECK ((length(btrim((category)::text)) > 0))`
- `assistance_providers_check`: `CHECK (((effective_until IS NULL) OR (effective_until >= effective_from)))`
- `assistance_providers_data_origin_check`: `CHECK (((data_origin)::text = ANY ((ARRAY['institutional'::character varying, 'synthetic'::character varying])::text[])))`
- `assistance_providers_name_check`: `CHECK ((length(btrim((name)::text)) >= 2))`
- `assistance_providers_services_check`: `CHECK ((jsonb_typeof(services) = 'array'::text))`
- `assistance_providers_source_name_check`: `CHECK ((length(btrim((source_name)::text)) > 0))`
- `assistance_providers_status_check`: `CHECK (((status)::text = ANY ((ARRAY['active'::character varying, 'inactive'::character varying])::text[])))`
- `assistance_providers_visibility_check`: `CHECK (((visibility)::text = ANY ((ARRAY['insured'::character varying, 'organization'::character varying])::text[])))`
- `assistance_providers_organization_id_fkey`: `FOREIGN KEY (organization_id) REFERENCES organizations(id) ON DELETE RESTRICT`
- `assistance_providers_verified_by_user_id_fkey`: `FOREIGN KEY (verified_by_user_id) REFERENCES users(id) ON DELETE RESTRICT`
- `assistance_providers_pkey`: `PRIMARY KEY (id)`
- `assistance_provider_id_org_origin_uk`: `UNIQUE (id, organization_id, data_origin)`

Índices:

- `assistance_provider_id_org_origin_uk`: `UNIQUE assistance_providers USING btree (id, organization_id, data_origin)`
- `assistance_providers_org_active_idx`: `assistance_providers USING btree (organization_id, status, category, name)`
- `assistance_providers_pkey`: `UNIQUE assistance_providers USING btree (id)`

### audit_logs

Auditoría técnica.

| Columna | Tipo | Nulo | Valor por defecto | Clave |
| --- | --- | --- | --- | --- |
| id | uuid | no | gen_random_uuid() | PK |
| occurred_at | timestamp with time zone | no | now() |  |
| actor_user_id | uuid | sí |  |  |
| actor_role | character varying(30) | sí |  |  |
| action | character varying(48) | no |  |  |
| outcome | character varying(10) | no |  |  |
| resource_type | character varying(30) | sí |  |  |
| resource_id | uuid | sí |  |  |
| organization_id | uuid | sí |  |  |
| correlation_id | uuid | no |  |  |
| detail_code | character varying(40) | sí |  |  |

Restricciones:

- `audit_logs_action_check`: `CHECK (((action)::text ~ '^[a-z_.]+$'::text))`
- `audit_logs_detail_code_check`: `CHECK (((detail_code)::text ~ '^[a-z0-9_]+$'::text))`
- `audit_logs_outcome_check`: `CHECK (((outcome)::text = ANY ((ARRAY['success'::character varying, 'denied'::character varying, 'failure'::character varying])::text[])))`
- `audit_logs_pkey`: `PRIMARY KEY (id)`

Índices:

- `audit_logs_action_idx`: `audit_logs USING btree (action, occurred_at DESC)`
- `audit_logs_actor_idx`: `audit_logs USING btree (actor_user_id, occurred_at DESC)`
- `audit_logs_occurred_idx`: `audit_logs USING btree (occurred_at DESC, id DESC)`
- `audit_logs_pkey`: `UNIQUE audit_logs USING btree (id)`

Disparadores:

- `audit_logs_no_change` → `audit_logs_immutable()`
- `audit_logs_no_truncate` → `audit_logs_immutable()`
- `audit_logs_stamp` → `audit_logs_stamp()`

### auth_sessions

Sesiones persistentes.

| Columna | Tipo | Nulo | Valor por defecto | Clave |
| --- | --- | --- | --- | --- |
| id | uuid | no | gen_random_uuid() | PK |
| user_id | uuid | no |  | FK → users |
| created_at | timestamp with time zone | no | now() |  |
| last_used_at | timestamp with time zone | no | now() |  |
| idle_expires_at | timestamp with time zone | no |  |  |
| absolute_expires_at | timestamp with time zone | no |  |  |
| revoked_at | timestamp with time zone | sí |  |  |
| revoked_reason | character varying(20) | sí |  |  |

Restricciones:

- `auth_sessions_expiry_ck`: `CHECK (((absolute_expires_at > created_at) AND (last_used_at >= created_at) AND (idle_expires_at > last_used_at) AND (idle_expires_at <= absolute_expires_at)))`
- `auth_sessions_revocation_state_ck`: `CHECK (((revoked_at IS NULL) = (revoked_reason IS NULL)))`
- `auth_sessions_revoked_after_creation_ck`: `CHECK (((revoked_at IS NULL) OR (revoked_at >= created_at)))`
- `auth_sessions_revoked_reason_ck`: `CHECK (((revoked_reason)::text = ANY ((ARRAY['logout'::character varying, 'reuse'::character varying, 'password_reset'::character varying, 'expired'::character varying, 'admin'::character varying])::text[])))`
- `auth_sessions_user_fk`: `FOREIGN KEY (user_id) REFERENCES users(id) ON UPDATE CASCADE ON DELETE RESTRICT`
- `auth_sessions_pkey`: `PRIMARY KEY (id)`

Índices:

- `auth_sessions_pkey`: `UNIQUE auth_sessions USING btree (id)`
- `auth_sessions_user_active_idx`: `auth_sessions USING btree (user_id) WHERE (revoked_at IS NULL)`

Disparadores:

- `auth_sessions_open_account` → `reject_closed_account()`

### automation_runs

Ejecuciones de los workflows de n8n.

| Columna | Tipo | Nulo | Valor por defecto | Clave |
| --- | --- | --- | --- | --- |
| id | uuid | no | gen_random_uuid() | PK |
| workflow | character varying(24) | no |  |  |
| status | character varying(12) | no | 'running'::character varying |  |
| signature_hash | character(64) | no |  |  |
| correlation_id | character varying(64) | sí |  |  |
| error_code | character varying(40) | sí |  |  |
| selected | integer | sí |  |  |
| created | integer | sí |  |  |
| duplicates | integer | sí |  |  |
| emails_sent | integer | sí |  |  |
| emails_failed | integer | sí |  |  |
| emails_skipped | integer | sí |  |  |
| email_mode | character varying(12) | sí |  |  |
| started_at | timestamp with time zone | no | now() |  |
| finished_at | timestamp with time zone | sí |  |  |
| duration_ms | integer | sí |  |  |

Restricciones:

- `automation_runs_status_check`: `CHECK (((status)::text = ANY ((ARRAY['running'::character varying, 'succeeded'::character varying, 'failed'::character varying])::text[])))`
- `automation_runs_workflow_check`: `CHECK (((workflow)::text = ANY ((ARRAY['policy-processing'::character varying, 'claim-deadlines'::character varying, 'policy-renewals'::character varying])::text[])))`
- `automation_runs_pkey`: `PRIMARY KEY (id)`

Índices:

- `automation_runs_pkey`: `UNIQUE automation_runs USING btree (id)`
- `automation_runs_signature_uk`: `UNIQUE automation_runs USING btree (signature_hash) WHERE ((status)::text <> 'failed'::text)`
- `automation_runs_started_idx`: `automation_runs USING btree (started_at DESC)`
- `automation_runs_workflow_idx`: `automation_runs USING btree (workflow, started_at DESC)`

### benefit_usages

Usos de un beneficio que el titular registra para su seguimiento; no son un saldo oficial.

| Columna | Tipo | Nulo | Valor por defecto | Clave |
| --- | --- | --- | --- | --- |
| id | uuid | no | gen_random_uuid() | PK |
| benefit_id | uuid | no |  | FK → policy_benefits (compuesta); UNIQUE (compuesta) |
| policy_id | uuid | no |  | FK → policy_benefits (compuesta) |
| owner_user_id | uuid | no |  | FK → policy_benefits (compuesta); UNIQUE (compuesta) |
| client_key | uuid | no |  | UNIQUE (compuesta) |
| used_on | date | no |  |  |
| quantity | numeric(12,2) | no |  |  |
| amount_paid | numeric(16,2) | sí |  |  |
| currency | character(3) | sí |  |  |
| deleted_at | timestamp with time zone | sí |  |  |
| created_at | timestamp with time zone | no | now() |  |
| updated_at | timestamp with time zone | no | now() |  |
| provider_encrypted | text | sí |  |  |
| notes_encrypted | text | sí |  |  |

Restricciones:

- `benefit_usages_amount_currency_ck`: `CHECK (((amount_paid IS NULL) = (currency IS NULL)))`
- `benefit_usages_amount_paid_check`: `CHECK ((amount_paid >= (0)::numeric))`
- `benefit_usages_currency_check`: `CHECK ((currency = ANY (ARRAY['CRC'::bpchar, 'USD'::bpchar])))`
- `benefit_usages_quantity_check`: `CHECK ((quantity > (0)::numeric))`
- `benefit_usages_benefit_owner_fk`: `FOREIGN KEY (benefit_id, policy_id, owner_user_id) REFERENCES policy_benefits(id, policy_id, owner_user_id) ON DELETE RESTRICT`
- `benefit_usages_pkey`: `PRIMARY KEY (id)`
- `benefit_usages_client_key_uk`: `UNIQUE (benefit_id, owner_user_id, client_key)`

Índices:

- `benefit_usages_client_key_uk`: `UNIQUE benefit_usages USING btree (benefit_id, owner_user_id, client_key)`
- `benefit_usages_owner_idx`: `benefit_usages USING btree (owner_user_id, policy_id, benefit_id, used_on) WHERE (deleted_at IS NULL)`
- `benefit_usages_pkey`: `UNIQUE benefit_usages USING btree (id)`

### catalog_items

Catálogos administrables (provincias, categorías, preguntas frecuentes, contacto comercial).

| Columna | Tipo | Nulo | Valor por defecto | Clave |
| --- | --- | --- | --- | --- |
| id | uuid | no | gen_random_uuid() | PK |
| catalog_code | character varying(32) | no |  |  |
| organization_id | uuid | sí |  | FK → organizations |
| parent_id | uuid | sí |  | FK → catalog_items |
| code | character varying(40) | no |  |  |
| label | character varying(200) | no |  |  |
| value | text | sí |  |  |
| sort_order | integer | no | 0 |  |
| is_active | boolean | no | true |  |
| source_name | character varying(160) | sí |  |  |
| source_url | character varying(500) | sí |  |  |
| source_updated_at | date | sí |  |  |
| created_by | uuid | sí |  | FK → users |
| updated_by | uuid | sí |  | FK → users |
| created_at | timestamp with time zone | no | now() |  |
| updated_at | timestamp with time zone | no | now() |  |

Restricciones:

- `catalog_items_catalog_code_check`: `CHECK (((catalog_code)::text = ANY ((ARRAY['product_category'::character varying, 'provider_category'::character varying, 'specialty'::character varying, 'service'::character varying, 'province'::character varying, 'canton'::character varying, 'district'::character varying, 'document_type'::character varying, 'procedure_type'::character varying, 'expense_category'::character varying, 'payment_method'::character varying, 'public_faq'::character varying, 'public_contact'::character varying])::text[])))`
- `catalog_items_code_check`: `CHECK (((code)::text ~ '^[a-z0-9][a-z0-9_.-]*$'::text))`
- `catalog_items_global_only_ck`: `CHECK (((organization_id IS NULL) OR ((catalog_code)::text <> ALL ((ARRAY['province'::character varying, 'canton'::character varying, 'district'::character varying, 'payment_method'::character varying, 'public_faq'::character varying, 'public_contact'::character varying])::text[]))))`
- `catalog_items_label_check`: `CHECK ((length(btrim((label)::text)) > 0))`
- `catalog_items_sort_order_check`: `CHECK (((sort_order >= 0) AND (sort_order <= 100000)))`
- `catalog_items_value_check`: `CHECK (((value IS NULL) OR (length(value) <= 2000)))`
- `catalog_items_created_by_fkey`: `FOREIGN KEY (created_by) REFERENCES users(id) ON DELETE RESTRICT`
- `catalog_items_organization_id_fkey`: `FOREIGN KEY (organization_id) REFERENCES organizations(id) ON DELETE RESTRICT`
- `catalog_items_parent_id_fkey`: `FOREIGN KEY (parent_id) REFERENCES catalog_items(id) ON DELETE RESTRICT`
- `catalog_items_updated_by_fkey`: `FOREIGN KEY (updated_by) REFERENCES users(id) ON DELETE RESTRICT`
- `catalog_items_pkey`: `PRIMARY KEY (id)`

Índices:

- `catalog_items_global_code_uk`: `UNIQUE catalog_items USING btree (catalog_code, code) WHERE (organization_id IS NULL)`
- `catalog_items_lookup_idx`: `catalog_items USING btree (catalog_code, organization_id, is_active, sort_order)`
- `catalog_items_org_code_uk`: `UNIQUE catalog_items USING btree (organization_id, catalog_code, code) WHERE (organization_id IS NOT NULL)`
- `catalog_items_parent_idx`: `catalog_items USING btree (parent_id)`
- `catalog_items_pkey`: `UNIQUE catalog_items USING btree (id)`

Disparadores:

- `catalog_items_guard` → `catalog_items_guard()`
- `catalog_items_no_delete` → `catalog_items_no_delete()`

### chat_conversations

Conversaciones de SeguroChat.

| Columna | Tipo | Nulo | Valor por defecto | Clave |
| --- | --- | --- | --- | --- |
| id | uuid | no | gen_random_uuid() | PK |
| user_id | uuid | no |  | FK → users |
| policy_id | uuid | no |  | FK → policies |
| policy_version_id | uuid | no |  | FK → policy_versions |
| created_at | timestamp with time zone | no | now() |  |
| updated_at | timestamp with time zone | no | now() |  |

Restricciones:

- `chat_conversations_policy_id_fkey`: `FOREIGN KEY (policy_id) REFERENCES policies(id) ON DELETE CASCADE`
- `chat_conversations_policy_version_id_fkey`: `FOREIGN KEY (policy_version_id) REFERENCES policy_versions(id) ON DELETE CASCADE`
- `chat_conversations_user_id_fkey`: `FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE`
- `chat_conversations_pkey`: `PRIMARY KEY (id)`

Índices:

- `chat_conversations_pkey`: `UNIQUE chat_conversations USING btree (id)`
- `chat_conversations_user_idx`: `chat_conversations USING btree (user_id, updated_at)`

Disparadores:

- `chat_conversations_open_account` → `reject_closed_account()`

### chat_messages

Mensajes de SeguroChat.

| Columna | Tipo | Nulo | Valor por defecto | Clave |
| --- | --- | --- | --- | --- |
| id | uuid | no | gen_random_uuid() | PK |
| conversation_id | uuid | no |  | FK → chat_conversations |
| role | character varying(10) | no |  |  |
| content_encrypted | text | no |  |  |
| ai_interaction_id | uuid | sí |  | FK → ai_interactions |
| created_at | timestamp with time zone | no | now() |  |
| updated_at | timestamp with time zone | no | now() |  |

Restricciones:

- `chat_messages_role_ck`: `CHECK (((role)::text = ANY ((ARRAY['user'::character varying, 'assistant'::character varying])::text[])))`
- `chat_messages_ai_interaction_id_fkey`: `FOREIGN KEY (ai_interaction_id) REFERENCES ai_interactions(id) ON DELETE SET NULL`
- `chat_messages_conversation_id_fkey`: `FOREIGN KEY (conversation_id) REFERENCES chat_conversations(id) ON DELETE CASCADE`
- `chat_messages_pkey`: `PRIMARY KEY (id)`

Índices:

- `chat_messages_conversation_idx`: `chat_messages USING btree (conversation_id, created_at)`
- `chat_messages_pkey`: `UNIQUE chat_messages USING btree (id)`

### claim_expedient_versions

Versiones del expediente PDF consolidado de un trámite.

| Columna | Tipo | Nulo | Valor por defecto | Clave |
| --- | --- | --- | --- | --- |
| id | uuid | no | gen_random_uuid() | PK |
| claim_tracking_id | uuid | no |  | FK → claim_trackings (compuesta); UNIQUE (compuesta) |
| user_id | uuid | no |  | FK → claim_trackings (compuesta); FK → documents (compuesta) |
| document_id | uuid | no |  | FK → documents (compuesta); UNIQUE |
| version_number | integer | no |  | UNIQUE (compuesta) |
| generation_key | uuid | no |  | UNIQUE (compuesta) |
| manifest | jsonb | no |  |  |
| sha256 | character(64) | no |  |  |
| created_at | timestamp with time zone | no | now() |  |

Restricciones:

- `claim_expedient_versions_sha256_check`: `CHECK ((sha256 ~ '^[0-9a-f]{64}$'::text))`
- `claim_expedient_versions_version_number_check`: `CHECK ((version_number > 0))`
- `claim_expedient_claim_owner_fk`: `FOREIGN KEY (claim_tracking_id, user_id) REFERENCES claim_trackings(id, user_id) ON DELETE RESTRICT`
- `claim_expedient_document_owner_fk`: `FOREIGN KEY (document_id, user_id) REFERENCES documents(id, owner_user_id) ON DELETE RESTRICT`
- `claim_expedient_versions_pkey`: `PRIMARY KEY (id)`
- `claim_expedient_generation_key_uk`: `UNIQUE (claim_tracking_id, generation_key)`
- `claim_expedient_version_number_uk`: `UNIQUE (claim_tracking_id, version_number)`
- `claim_expedient_versions_document_id_key`: `UNIQUE (document_id)`

Índices:

- `claim_expedient_generation_key_uk`: `UNIQUE claim_expedient_versions USING btree (claim_tracking_id, generation_key)`
- `claim_expedient_owner_created_idx`: `claim_expedient_versions USING btree (user_id, created_at DESC)`
- `claim_expedient_version_number_uk`: `UNIQUE claim_expedient_versions USING btree (claim_tracking_id, version_number)`
- `claim_expedient_versions_document_id_key`: `UNIQUE claim_expedient_versions USING btree (document_id)`
- `claim_expedient_versions_pkey`: `UNIQUE claim_expedient_versions USING btree (id)`

### claim_receipts

Abonos registrados.

| Columna | Tipo | Nulo | Valor por defecto | Clave |
| --- | --- | --- | --- | --- |
| id | uuid | no | gen_random_uuid() | PK |
| claim_tracking_id | uuid | no |  | FK → claim_trackings; FK → claim_trackings (compuesta) |
| amount | numeric(12,2) | no |  |  |
| currency | character varying(3) | no |  | FK → claim_trackings (compuesta) |
| received_on | date | no |  |  |
| reference | character varying(120) | sí |  |  |
| recorded_by_user_id | uuid | no |  | FK → claim_trackings (compuesta) |
| created_at | timestamp with time zone | no | now() |  |
| updated_at | timestamp with time zone | no | now() |  |

Restricciones:

- `claim_receipts_amount_check`: `CHECK ((amount > (0)::numeric))`
- `claim_receipts_currency_check`: `CHECK (((currency)::text = ANY ((ARRAY['CRC'::character varying, 'USD'::character varying])::text[])))`
- `claim_receipts_claim_tracking_id_fkey`: `FOREIGN KEY (claim_tracking_id) REFERENCES claim_trackings(id) ON DELETE RESTRICT`
- `claim_receipts_currency_fk`: `FOREIGN KEY (claim_tracking_id, recorded_by_user_id, currency) REFERENCES claim_trackings(id, user_id, currency) ON DELETE RESTRICT`
- `claim_receipts_owner_fk`: `FOREIGN KEY (claim_tracking_id, recorded_by_user_id) REFERENCES claim_trackings(id, user_id) ON DELETE RESTRICT`
- `claim_receipts_pkey`: `PRIMARY KEY (id)`

Índices:

- `claim_receipts_claim_idx`: `claim_receipts USING btree (claim_tracking_id, received_on, created_at)`
- `claim_receipts_pkey`: `UNIQUE claim_receipts USING btree (id)`

### claim_requirement_evidence

Vínculos explícitos entre requisito y documento con estado de revisión.

| Columna | Tipo | Nulo | Valor por defecto | Clave |
| --- | --- | --- | --- | --- |
| id | uuid | no | gen_random_uuid() | PK |
| claim_tracking_id | uuid | no |  | FK → claim_trackings (compuesta); FK → claim_requirements (compuesta) |
| requirement_id | uuid | no |  | FK → claim_requirements (compuesta); UNIQUE (compuesta) |
| document_id | uuid | no |  | FK → documents (compuesta); UNIQUE (compuesta) |
| user_id | uuid | no |  | FK → claim_trackings (compuesta); FK → documents (compuesta) |
| review_status | character varying(32) | no | 'associated'::character varying |  |
| evidence_note | character varying(1000) | sí |  |  |
| reviewed_at | timestamp with time zone | sí |  |  |
| retired_at | timestamp with time zone | sí |  |  |
| created_at | timestamp with time zone | no | now() |  |
| updated_at | timestamp with time zone | no | now() |  |

Restricciones:

- `claim_requirement_evidence_review_ck`: `CHECK (((((review_status)::text = ANY ((ARRAY['associated'::character varying, 'pending_review'::character varying, 'retired'::character varying])::text[])) AND (reviewed_at IS NULL)) OR (((review_status)::text = ANY ((ARRAY['insufficient'::character varying, 'inconsistent'::character varying, 'sufficient_orientative'::character varying, 'not_applicable'::character varying])::text[])) AND (reviewed_at IS NOT NULL) AND (evidence_note IS NOT NULL))))`
- `claim_requirement_evidence_review_status_check`: `CHECK (((review_status)::text = ANY ((ARRAY['associated'::character varying, 'pending_review'::character varying, 'insufficient'::character varying, 'inconsistent'::character varying, 'sufficient_orientative'::character varying, 'retired'::character varying, 'not_applicable'::character varying])::text[])))`
- `claim_requirement_evidence_claim_owner_fk`: `FOREIGN KEY (claim_tracking_id, user_id) REFERENCES claim_trackings(id, user_id) ON DELETE RESTRICT`
- `claim_requirement_evidence_document_owner_fk`: `FOREIGN KEY (document_id, user_id) REFERENCES documents(id, owner_user_id) ON DELETE RESTRICT`
- `claim_requirement_evidence_requirement_fk`: `FOREIGN KEY (requirement_id, claim_tracking_id) REFERENCES claim_requirements(id, claim_tracking_id) ON DELETE RESTRICT`
- `claim_requirement_evidence_pkey`: `PRIMARY KEY (id)`
- `claim_requirement_evidence_pair_uk`: `UNIQUE (requirement_id, document_id)`

Índices:

- `claim_requirement_evidence_claim_idx`: `claim_requirement_evidence USING btree (claim_tracking_id, requirement_id)`
- `claim_requirement_evidence_pair_uk`: `UNIQUE claim_requirement_evidence USING btree (requirement_id, document_id)`
- `claim_requirement_evidence_pkey`: `UNIQUE claim_requirement_evidence USING btree (id)`

### claim_requirements

Requisitos de un trámite.

| Columna | Tipo | Nulo | Valor por defecto | Clave |
| --- | --- | --- | --- | --- |
| id | uuid | no | gen_random_uuid() | PK |
| claim_tracking_id | uuid | no |  | FK → claim_trackings |
| source_clause_id | uuid | sí |  | FK → extracted_clauses |
| title | character varying(200) | no |  |  |
| description | character varying(1000) | no |  |  |
| is_fulfilled | boolean | no | false |  |
| fulfilled_at | timestamp with time zone | sí |  |  |
| created_at | timestamp with time zone | no | now() |  |
| updated_at | timestamp with time zone | no | now() |  |

Restricciones:

- `claim_requirements_fulfilled_ck`: `CHECK (((is_fulfilled AND (fulfilled_at IS NOT NULL)) OR ((NOT is_fulfilled) AND (fulfilled_at IS NULL))))`
- `claim_requirements_claim_tracking_id_fkey`: `FOREIGN KEY (claim_tracking_id) REFERENCES claim_trackings(id) ON DELETE RESTRICT`
- `claim_requirements_source_clause_id_fkey`: `FOREIGN KEY (source_clause_id) REFERENCES extracted_clauses(id) ON DELETE RESTRICT`
- `claim_requirements_pkey`: `PRIMARY KEY (id)`

Índices:

- `claim_requirements_claim_idx`: `claim_requirements USING btree (claim_tracking_id, is_fulfilled)`
- `claim_requirements_id_claim_uk`: `UNIQUE claim_requirements USING btree (id, claim_tracking_id)`
- `claim_requirements_pkey`: `UNIQUE claim_requirements USING btree (id)`

### claim_tracking_documents

Documentos asociados a un trámite.

| Columna | Tipo | Nulo | Valor por defecto | Clave |
| --- | --- | --- | --- | --- |
| id | uuid | no | gen_random_uuid() | PK |
| claim_tracking_id | uuid | no |  | FK → claim_trackings (compuesta); UNIQUE (compuesta) |
| document_id | uuid | no |  | FK → documents (compuesta); UNIQUE (compuesta) |
| attached_by_user_id | uuid | no |  | FK → users; FK → claim_trackings (compuesta); FK → documents (compuesta) |
| created_at | timestamp with time zone | no | now() |  |
| updated_at | timestamp with time zone | no | now() |  |
| document_type_item_id | uuid | sí |  | FK → catalog_items |
| position | integer | no | 0 |  |
| included_in_expedient | boolean | no | true |  |

Restricciones:

- `claim_tracking_documents_position_ck`: `CHECK ((("position" >= 0) AND ("position" <= 10000)))`
- `claim_tracking_documents_attached_by_user_id_fkey`: `FOREIGN KEY (attached_by_user_id) REFERENCES users(id) ON DELETE RESTRICT`
- `claim_tracking_documents_claim_owner_fk`: `FOREIGN KEY (claim_tracking_id, attached_by_user_id) REFERENCES claim_trackings(id, user_id) ON DELETE RESTRICT`
- `claim_tracking_documents_document_owner_fk`: `FOREIGN KEY (document_id, attached_by_user_id) REFERENCES documents(id, owner_user_id) ON DELETE RESTRICT`
- `claim_tracking_documents_document_type_item_id_fkey`: `FOREIGN KEY (document_type_item_id) REFERENCES catalog_items(id) ON UPDATE RESTRICT ON DELETE RESTRICT`
- `claim_tracking_documents_pkey`: `PRIMARY KEY (id)`
- `claim_tracking_documents_pair_uk`: `UNIQUE (claim_tracking_id, document_id)`

Índices:

- `claim_tracking_documents_claim_document_uk`: `UNIQUE claim_tracking_documents USING btree (claim_tracking_id, document_id)`
- `claim_tracking_documents_claim_idx`: `claim_tracking_documents USING btree (claim_tracking_id, created_at)`
- `claim_tracking_documents_document_idx`: `claim_tracking_documents USING btree (document_id)`
- `claim_tracking_documents_pair_uk`: `UNIQUE claim_tracking_documents USING btree (claim_tracking_id, document_id)`
- `claim_tracking_documents_pkey`: `UNIQUE claim_tracking_documents USING btree (id)`

### claim_tracking_steps

Historial de estados de un trámite.

| Columna | Tipo | Nulo | Valor por defecto | Clave |
| --- | --- | --- | --- | --- |
| id | uuid | no | gen_random_uuid() | PK |
| claim_tracking_id | uuid | no |  |  |
| actor_user_id | uuid | no |  | FK → users |
| from_status | character varying(24) | sí |  |  |
| to_status | character varying(24) | no |  |  |
| note | character varying(1000) | sí |  |  |
| occurred_at | timestamp with time zone | no | now() |  |
| created_at | timestamp with time zone | no | now() |  |
| updated_at | timestamp with time zone | no | now() |  |

Restricciones:

- `claim_tracking_steps_to_status_check`: `CHECK (((to_status)::text = ANY ((ARRAY['draft'::character varying, 'submitted'::character varying, 'in_review'::character varying, 'information_required'::character varying, 'approved'::character varying, 'partially_approved'::character varying, 'rejected'::character varying, 'paid'::character varying, 'closed'::character varying, 'ready_to_send'::character varying, 'partially_paid'::character varying])::text[])))`
- `claim_tracking_steps_actor_user_id_fkey`: `FOREIGN KEY (actor_user_id) REFERENCES users(id) ON DELETE RESTRICT`
- `claim_tracking_steps_pkey`: `PRIMARY KEY (id)`

Índices:

- `claim_tracking_steps_history_idx`: `claim_tracking_steps USING btree (claim_tracking_id, occurred_at, id)`
- `claim_tracking_steps_pkey`: `UNIQUE claim_tracking_steps USING btree (id)`

### claim_trackings

Seguimiento manual de trámites externos.

| Columna | Tipo | Nulo | Valor por defecto | Clave |
| --- | --- | --- | --- | --- |
| id | uuid | no | gen_random_uuid() | PK; UNIQUE (compuesta) |
| user_id | uuid | no |  | FK → policies (compuesta); FK → users; UNIQUE (compuesta) |
| policy_id | uuid | no |  | FK → policies (compuesta); UNIQUE (compuesta) |
| claim_type | character varying(16) | no |  |  |
| insurance_type | character varying(20) | no |  |  |
| title | character varying(160) | no |  |  |
| description | character varying(2000) | sí |  |  |
| status | character varying(24) | no |  |  |
| event_date | date | no |  |  |
| submitted_at | timestamp with time zone | sí |  |  |
| next_deadline | date | sí |  |  |
| amount_requested | numeric(12,2) | no |  |  |
| amount_approved | numeric(12,2) | sí |  |  |
| amount_received | numeric(12,2) | no | 0 |  |
| currency | character varying(3) | no |  | UNIQUE (compuesta) |
| external_reference | character varying(120) | sí |  |  |
| created_at | timestamp with time zone | no | now() |  |
| updated_at | timestamp with time zone | no | now() |  |
| care_type | character varying(20) | sí |  |  |
| provider_name | character varying(160) | sí |  |  |
| amount_paid_provider | numeric(12,2) | sí |  |  |
| submitted_on | date | sí |  |  |

Restricciones:

- `claim_tracking_amounts_ck`: `CHECK (((amount_received <= amount_requested) AND ((amount_approved IS NULL) OR ((amount_approved <= amount_requested) AND (amount_received <= amount_approved))) AND ((amount_received = (0)::numeric) OR (amount_approved IS NOT NULL))))`
- `claim_tracking_care_type_ck`: `CHECK (((care_type IS NULL) OR ((care_type)::text = ANY ((ARRAY['psychology'::character varying, 'physiotherapy'::character varying, 'general'::character varying, 'specialist'::character varying, 'medication'::character varying, 'laboratory'::character varying, 'diagnostics'::character varying, 'hospitalization'::character varying, 'other'::character varying])::text[]))))`
- `claim_tracking_paid_provider_ck`: `CHECK (((amount_paid_provider IS NULL) OR (amount_paid_provider > (0)::numeric)))`
- `claim_tracking_submitted_on_ck`: `CHECK (((submitted_on IS NULL) OR (submitted_on >= event_date)))`
- `claim_trackings_amount_approved_check`: `CHECK (((amount_approved IS NULL) OR (amount_approved >= (0)::numeric)))`
- `claim_trackings_amount_received_check`: `CHECK ((amount_received >= (0)::numeric))`
- `claim_trackings_amount_requested_check`: `CHECK ((amount_requested > (0)::numeric))`
- `claim_trackings_check`: `CHECK (((next_deadline IS NULL) OR (next_deadline >= event_date)))`
- `claim_trackings_claim_type_check`: `CHECK (((claim_type)::text = ANY ((ARRAY['reimbursement'::character varying, 'indemnity'::character varying])::text[])))`
- `claim_trackings_currency_check`: `CHECK (((currency)::text = ANY ((ARRAY['CRC'::character varying, 'USD'::character varying])::text[])))`
- `claim_trackings_insurance_type_check`: `CHECK (((insurance_type)::text = ANY ((ARRAY['medical'::character varying, 'auto'::character varying, 'life'::character varying, 'travel'::character varying, 'home'::character varying])::text[])))`
- `claim_trackings_status_check`: `CHECK (((status)::text = ANY ((ARRAY['draft'::character varying, 'submitted'::character varying, 'in_review'::character varying, 'information_required'::character varying, 'approved'::character varying, 'partially_approved'::character varying, 'rejected'::character varying, 'paid'::character varying, 'closed'::character varying, 'ready_to_send'::character varying, 'partially_paid'::character varying])::text[])))`
- `claim_tracking_policy_owner_fk`: `FOREIGN KEY (policy_id, user_id) REFERENCES policies(id, owner_user_id) ON DELETE RESTRICT`
- `claim_trackings_user_id_fkey`: `FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE RESTRICT`
- `claim_trackings_pkey`: `PRIMARY KEY (id)`
- `claim_tracking_id_owner_currency_uk`: `UNIQUE (id, user_id, currency)`
- `claim_tracking_id_owner_policy_uk`: `UNIQUE (id, user_id, policy_id)`
- `claim_tracking_id_owner_uk`: `UNIQUE (id, user_id)`

Índices:

- `claim_tracking_id_owner_currency_uk`: `UNIQUE claim_trackings USING btree (id, user_id, currency)`
- `claim_tracking_id_owner_policy_uk`: `UNIQUE claim_trackings USING btree (id, user_id, policy_id)`
- `claim_tracking_id_owner_uk`: `UNIQUE claim_trackings USING btree (id, user_id)`
- `claim_trackings_owner_deadline_idx`: `claim_trackings USING btree (user_id, next_deadline) WHERE (next_deadline IS NOT NULL)`
- `claim_trackings_owner_reference_idx`: `claim_trackings USING btree (user_id, external_reference) WHERE (external_reference IS NOT NULL)`
- `claim_trackings_owner_status_idx`: `claim_trackings USING btree (user_id, status, created_at DESC)`
- `claim_trackings_pkey`: `UNIQUE claim_trackings USING btree (id)`

Disparadores:

- `claim_trackings_open_account` → `reject_closed_account()`

### document_consolidations

PDF consolidados de «Mis documentos»: composición, versión y huella del resultado.

| Columna | Tipo | Nulo | Valor por defecto | Clave |
| --- | --- | --- | --- | --- |
| id | uuid | no | gen_random_uuid() | PK |
| user_id | uuid | no |  | FK → documents (compuesta); UNIQUE (compuesta) |
| document_id | uuid | no |  | FK → documents (compuesta); UNIQUE |
| generation_key | uuid | no |  | UNIQUE (compuesta) |
| manifest | jsonb | no |  |  |
| page_count | integer | no |  |  |
| sha256 | character(64) | no |  |  |
| created_at | timestamp with time zone | no | now() |  |
| series_id | uuid | no | gen_random_uuid() | UNIQUE (compuesta) |
| version_number | integer | no | 1 | UNIQUE (compuesta) |

Restricciones:

- `document_consolidations_page_count_check`: `CHECK (((page_count >= 1) AND (page_count <= 200)))`
- `document_consolidations_sha256_check`: `CHECK ((sha256 ~ '^[0-9a-f]{64}$'::text))`
- `document_consolidations_version_ck`: `CHECK ((version_number > 0))`
- `document_consolidations_document_owner_fk`: `FOREIGN KEY (document_id, user_id) REFERENCES documents(id, owner_user_id) ON DELETE RESTRICT`
- `document_consolidations_pkey`: `PRIMARY KEY (id)`
- `document_consolidations_document_id_key`: `UNIQUE (document_id)`
- `document_consolidations_generation_key_uk`: `UNIQUE (user_id, generation_key)`
- `document_consolidations_series_version_uk`: `UNIQUE (user_id, series_id, version_number)`

Índices:

- `document_consolidations_document_id_key`: `UNIQUE document_consolidations USING btree (document_id)`
- `document_consolidations_generation_key_uk`: `UNIQUE document_consolidations USING btree (user_id, generation_key)`
- `document_consolidations_owner_created_idx`: `document_consolidations USING btree (user_id, created_at DESC)`
- `document_consolidations_pkey`: `UNIQUE document_consolidations USING btree (id)`
- `document_consolidations_series_version_uk`: `UNIQUE document_consolidations USING btree (user_id, series_id, version_number)`

### document_processing_jobs

Estado del procesamiento de un documento.

| Columna | Tipo | Nulo | Valor por defecto | Clave |
| --- | --- | --- | --- | --- |
| id | uuid | no | gen_random_uuid() | PK |
| document_id | uuid | no |  | FK → documents; UNIQUE (compuesta) |
| job_type | character varying(30) | no | 'text_extraction'::character varying | UNIQUE (compuesta) |
| status | character varying(20) | no | 'queued'::character varying |  |
| attempts | integer | no | 0 |  |
| page_count | integer | sí |  |  |
| character_count | integer | sí |  |  |
| last_error_code | character varying(40) | sí |  |  |
| next_retry_at | timestamp with time zone | sí |  |  |
| created_at | timestamp with time zone | no | now() |  |
| updated_at | timestamp with time zone | no | now() |  |

Restricciones:

- `document_jobs_attempts_ck`: `CHECK (((attempts >= 0) AND (attempts <= 3)))`
- `document_jobs_status_ck`: `CHECK (((status)::text = ANY ((ARRAY['queued'::character varying, 'processing'::character varying, 'succeeded'::character varying, 'failed'::character varying, 'needs_review'::character varying])::text[])))`
- `document_jobs_type_ck`: `CHECK (((job_type)::text = ANY ((ARRAY['text_extraction'::character varying, 'policy_reading'::character varying])::text[])))`
- `document_jobs_document_fk`: `FOREIGN KEY (document_id) REFERENCES documents(id) ON UPDATE RESTRICT ON DELETE RESTRICT`
- `document_processing_jobs_pkey`: `PRIMARY KEY (id)`
- `document_jobs_document_type_uk`: `UNIQUE (document_id, job_type)`

Índices:

- `document_jobs_document_type_uk`: `UNIQUE document_processing_jobs USING btree (document_id, job_type)`
- `document_jobs_queue_idx`: `document_processing_jobs USING btree (status, next_retry_at)`
- `document_processing_jobs_pkey`: `UNIQUE document_processing_jobs USING btree (id)`

### documents

Metadatos de PDF privados o institucionales; el archivo vive fuera de la base.

| Columna | Tipo | Nulo | Valor por defecto | Clave |
| --- | --- | --- | --- | --- |
| id | uuid | no | gen_random_uuid() | PK |
| classification | character varying(32) | no |  |  |
| organization_id | uuid | sí |  | FK → organizations |
| owner_user_id | uuid | sí |  | FK → users |
| category | character varying(32) | no |  |  |
| storage_key | character varying(80) | no |  | UNIQUE |
| original_filename | character varying(180) | no |  |  |
| mime_type | character varying(80) | no |  |  |
| size_bytes | bigint | no |  |  |
| sha256 | character varying(64) | no |  |  |
| uploaded_by_user_id | uuid | no |  | FK → users |
| status | character varying(16) | no | 'ready'::character varying |  |
| created_at | timestamp with time zone | no | now() |  |
| updated_at | timestamp with time zone | no | now() |  |
| display_name | character varying(120) | sí |  |  |
| doc_category | character varying(20) | sí |  |  |

Restricciones:

- `documents_category_ck`: `CHECK (((category)::text = ANY ((ARRAY['medical'::character varying, 'auto'::character varying, 'life'::character varying, 'travel'::character varying, 'home'::character varying, 'personal_private'::character varying, 'institutional'::character varying])::text[])))`
- `documents_classification_ck`: `CHECK (((classification)::text = ANY ((ARRAY['individual_policy'::character varying, 'personal_private'::character varying, 'institutional_document'::character varying])::text[])))`
- `documents_display_name_ck`: `CHECK (((display_name IS NULL) OR ((char_length(btrim((display_name)::text)) >= 1) AND (char_length(btrim((display_name)::text)) <= 120))))`
- `documents_doc_category_ck`: `CHECK (((doc_category IS NULL) OR ((doc_category)::text = ANY ((ARRAY['factura'::character varying, 'informe'::character varying, 'receta'::character varying, 'resultado'::character varying, 'otro'::character varying, 'consolidado'::character varying])::text[]))))`
- `documents_scope_ck`: `CHECK (((((classification)::text = 'institutional_document'::text) AND (organization_id IS NOT NULL) AND (owner_user_id IS NULL)) OR (((classification)::text = ANY ((ARRAY['individual_policy'::character varying, 'personal_private'::character varying])::text[])) AND (owner_user_id IS NOT NULL) AND (organization_id IS NULL))))`
- `documents_size_ck`: `CHECK (((size_bytes >= 1) AND (size_bytes <= 15728640)))`
- `documents_status_ck`: `CHECK (((status)::text = ANY ((ARRAY['ready'::character varying, 'processing'::character varying, 'needs_review'::character varying, 'failed'::character varying])::text[])))`
- `documents_organization_fk`: `FOREIGN KEY (organization_id) REFERENCES organizations(id) ON UPDATE RESTRICT ON DELETE RESTRICT`
- `documents_owner_fk`: `FOREIGN KEY (owner_user_id) REFERENCES users(id) ON UPDATE RESTRICT ON DELETE RESTRICT`
- `documents_uploader_fk`: `FOREIGN KEY (uploaded_by_user_id) REFERENCES users(id) ON UPDATE RESTRICT ON DELETE RESTRICT`
- `documents_pkey`: `PRIMARY KEY (id)`
- `documents_storage_key_key`: `UNIQUE (storage_key)`

Índices:

- `documents_id_owner_contract_uk`: `UNIQUE documents USING btree (id, owner_user_id)`
- `documents_id_owner_phase56_uk`: `UNIQUE documents USING btree (id, owner_user_id)`
- `documents_library_owner_created_idx`: `documents USING btree (owner_user_id, created_at DESC) WHERE ((classification)::text = 'personal_private'::text)`
- `documents_org_category_idx`: `documents USING btree (organization_id, category, created_at)`
- `documents_owner_category_idx`: `documents USING btree (owner_user_id, category, created_at)`
- `documents_pkey`: `UNIQUE documents USING btree (id)`
- `documents_storage_key_key`: `UNIQUE documents USING btree (storage_key)`

Disparadores:

- `documents_open_account` → `reject_closed_account()`

### email_verification_tokens

Tokens de verificación de correo.

| Columna | Tipo | Nulo | Valor por defecto | Clave |
| --- | --- | --- | --- | --- |
| id | uuid | no | gen_random_uuid() | PK |
| user_id | uuid | no |  | FK → users |
| token_hash | character varying(64) | no |  | UNIQUE |
| expires_at | timestamp with time zone | no |  |  |
| used_at | timestamp with time zone | sí |  |  |
| invalidated_at | timestamp with time zone | sí |  |  |
| created_at | timestamp with time zone | no | now() |  |

Restricciones:

- `email_verification_tokens_expiry_ck`: `CHECK ((expires_at > created_at))`
- `email_verification_tokens_user_fk`: `FOREIGN KEY (user_id) REFERENCES users(id) ON UPDATE CASCADE ON DELETE RESTRICT`
- `email_verification_tokens_pkey`: `PRIMARY KEY (id)`
- `email_verification_tokens_hash_uk`: `UNIQUE (token_hash)`

Índices:

- `email_verification_tokens_hash_uk`: `UNIQUE email_verification_tokens USING btree (token_hash)`
- `email_verification_tokens_pkey`: `UNIQUE email_verification_tokens USING btree (id)`
- `email_verification_tokens_user_expiry_idx`: `email_verification_tokens USING btree (user_id, expires_at)`

### extracted_clauses

Cláusulas extraídas: vigentes, pendientes de confirmar y sustituidas (histórico por reanálisis).

| Columna | Tipo | Nulo | Valor por defecto | Clave |
| --- | --- | --- | --- | --- |
| id | uuid | no | gen_random_uuid() | PK |
| policy_version_id | uuid | no |  | FK → policy_versions |
| clause_type | character varying(20) | no |  |  |
| section_ref | character varying(120) | sí |  |  |
| page_number | integer | no |  |  |
| title | character varying(200) | no |  |  |
| extracted_value | text | no |  |  |
| amount | numeric(14,2) | sí |  |  |
| currency | character varying(3) | sí |  |  |
| confirmed_at | timestamp with time zone | sí |  |  |
| created_at | timestamp with time zone | no | now() |  |
| updated_at | timestamp with time zone | no | now() |  |
| superseded_at | timestamp with time zone | sí |  |  |

Restricciones:

- `extracted_clauses_amount_ck`: `CHECK (((amount IS NULL) OR (amount >= (0)::numeric)))`
- `extracted_clauses_currency_ck`: `CHECK (((currency IS NULL) OR ((currency)::text = ANY ((ARRAY['CRC'::character varying, 'USD'::character varying])::text[]))))`
- `extracted_clauses_page_ck`: `CHECK ((page_number > 0))`
- `extracted_clauses_superseded_ck`: `CHECK (((superseded_at IS NULL) OR (confirmed_at IS NOT NULL)))`
- `extracted_clauses_type_ck`: `CHECK (((clause_type)::text = ANY ((ARRAY['coverage'::character varying, 'exclusion'::character varying, 'deductible'::character varying, 'copay'::character varying, 'limit'::character varying, 'requirement'::character varying, 'waiting_period'::character varying])::text[])))`
- `extracted_clauses_policy_version_id_fkey`: `FOREIGN KEY (policy_version_id) REFERENCES policy_versions(id) ON DELETE CASCADE`
- `extracted_clauses_pkey`: `PRIMARY KEY (id)`

Índices:

- `extracted_clauses_active_idx`: `extracted_clauses USING btree (policy_version_id, clause_type) WHERE (superseded_at IS NULL)`
- `extracted_clauses_pkey`: `UNIQUE extracted_clauses USING btree (id)`
- `extracted_clauses_version_type_idx`: `extracted_clauses USING btree (policy_version_id, clause_type)`

### insurance_products

Catálogo institucional de productos.

| Columna | Tipo | Nulo | Valor por defecto | Clave |
| --- | --- | --- | --- | --- |
| id | uuid | no | gen_random_uuid() | PK; UNIQUE (compuesta) |
| organization_id | uuid | no |  | FK → organizations; UNIQUE (compuesta) |
| policy_type | character varying(20) | no |  |  |
| name | character varying(150) | no |  |  |
| product_code | character varying(60) | no |  | UNIQUE (compuesta) |
| is_active | boolean | no | true |  |
| created_at | timestamp with time zone | no | now() |  |
| updated_at | timestamp with time zone | no | now() |  |
| category_item_id | uuid | sí |  | FK → catalog_items |

Restricciones:

- `insurance_products_type_ck`: `CHECK (((policy_type)::text = ANY ((ARRAY['medical'::character varying, 'auto'::character varying, 'life'::character varying, 'travel'::character varying, 'home'::character varying])::text[])))`
- `insurance_products_category_item_id_fkey`: `FOREIGN KEY (category_item_id) REFERENCES catalog_items(id) ON DELETE RESTRICT`
- `insurance_products_org_fk`: `FOREIGN KEY (organization_id) REFERENCES organizations(id) ON UPDATE RESTRICT ON DELETE RESTRICT`
- `insurance_products_pkey`: `PRIMARY KEY (id)`
- `insurance_products_id_org_uk`: `UNIQUE (id, organization_id)`
- `insurance_products_org_code_uk`: `UNIQUE (organization_id, product_code)`

Índices:

- `insurance_products_category_idx`: `insurance_products USING btree (category_item_id)`
- `insurance_products_id_org_uk`: `UNIQUE insurance_products USING btree (id, organization_id)`
- `insurance_products_org_active_idx`: `insurance_products USING btree (organization_id, is_active)`
- `insurance_products_org_code_uk`: `UNIQUE insurance_products USING btree (organization_id, product_code)`
- `insurance_products_pkey`: `UNIQUE insurance_products USING btree (id)`

### integration_logs

Evidencia técnica de DeepSeek, Resend y n8n (RF-26).

| Columna | Tipo | Nulo | Valor por defecto | Clave |
| --- | --- | --- | --- | --- |
| id | uuid | no | gen_random_uuid() | PK |
| service | character varying(12) | no |  |  |
| operation | character varying(32) | no |  |  |
| mode | character varying(10) | no |  |  |
| outcome | character varying(10) | no |  |  |
| error_code | character varying(40) | sí |  |  |
| correlation_id | uuid | no |  |  |
| created_at | timestamp with time zone | no | now() |  |

Restricciones:

- `integration_logs_error_ck`: `CHECK (((error_code)::text ~ '^[a-z0-9_]+$'::text))`
- `integration_logs_mode_ck`: `CHECK (((mode)::text = ANY ((ARRAY['disabled'::character varying, 'simulated'::character varying, 'live'::character varying])::text[])))`
- `integration_logs_operation_ck`: `CHECK (((operation)::text ~ '^[a-z0-9_]+$'::text))`
- `integration_logs_outcome_ck`: `CHECK (((outcome)::text = ANY ((ARRAY['success'::character varying, 'failure'::character varying, 'blocked'::character varying])::text[])))`
- `integration_logs_service_ck`: `CHECK (((service)::text = ANY ((ARRAY['deepseek'::character varying, 'resend'::character varying, 'n8n'::character varying])::text[])))`
- `integration_logs_pkey`: `PRIMARY KEY (id)`

Índices:

- `integration_logs_created_idx`: `integration_logs USING btree (created_at DESC, id DESC)`
- `integration_logs_pkey`: `UNIQUE integration_logs USING btree (id)`
- `integration_logs_service_idx`: `integration_logs USING btree (service, outcome, created_at DESC)`

### knowledge_articles

Artículos y guías publicados.

| Columna | Tipo | Nulo | Valor por defecto | Clave |
| --- | --- | --- | --- | --- |
| id | uuid | no | gen_random_uuid() | PK |
| series_id | uuid | no |  | UNIQUE (compuesta) |
| version_number | integer | no | 1 | UNIQUE (compuesta) |
| title | character varying(160) | no |  |  |
| content | text | no |  |  |
| article_type | character varying(16) | no |  |  |
| visibility | character varying(24) | no |  |  |
| organization_id | uuid | sí |  | FK → organizations |
| policy_type | character varying(20) | sí |  |  |
| source_id | uuid | no |  | FK → knowledge_sources |
| verified_at | timestamp with time zone | sí |  |  |
| status | character varying(16) | no | 'draft'::character varying |  |
| created_at | timestamp with time zone | no | now() |  |
| updated_at | timestamp with time zone | no | now() |  |

Restricciones:

- `knowledge_articles_policy_type_ck`: `CHECK (((policy_type IS NULL) OR ((policy_type)::text = ANY ((ARRAY['medical'::character varying, 'auto'::character varying, 'life'::character varying, 'travel'::character varying, 'home'::character varying])::text[]))))`
- `knowledge_articles_scope_ck`: `CHECK ((((visibility)::text = 'platform'::text) = (organization_id IS NULL)))`
- `knowledge_articles_status_ck`: `CHECK (((status)::text = ANY ((ARRAY['draft'::character varying, 'published'::character varying, 'archived'::character varying])::text[])))`
- `knowledge_articles_type_ck`: `CHECK (((article_type)::text = ANY ((ARRAY['article'::character varying, 'guide'::character varying, 'procedure'::character varying])::text[])))`
- `knowledge_articles_verified_ck`: `CHECK ((((status)::text <> 'published'::text) OR (verified_at IS NOT NULL)))`
- `knowledge_articles_version_ck`: `CHECK ((version_number > 0))`
- `knowledge_articles_visibility_ck`: `CHECK (((visibility)::text = ANY ((ARRAY['platform'::character varying, 'organization_public'::character varying, 'organization_restricted'::character varying])::text[])))`
- `knowledge_articles_organization_id_fkey`: `FOREIGN KEY (organization_id) REFERENCES organizations(id) ON DELETE RESTRICT`
- `knowledge_articles_source_id_fkey`: `FOREIGN KEY (source_id) REFERENCES knowledge_sources(id) ON DELETE RESTRICT`
- `knowledge_articles_pkey`: `PRIMARY KEY (id)`
- `knowledge_articles_series_uk`: `UNIQUE (series_id, version_number)`

Índices:

- `knowledge_articles_one_published_idx`: `UNIQUE knowledge_articles USING btree (series_id) WHERE ((status)::text = 'published'::text)`
- `knowledge_articles_org_idx`: `knowledge_articles USING btree (organization_id)`
- `knowledge_articles_pkey`: `UNIQUE knowledge_articles USING btree (id)`
- `knowledge_articles_series_uk`: `UNIQUE knowledge_articles USING btree (series_id, version_number)`
- `knowledge_articles_visible_idx`: `knowledge_articles USING btree (status, visibility, policy_type)`

### knowledge_sources

Fuentes confirmadas.

| Columna | Tipo | Nulo | Valor por defecto | Clave |
| --- | --- | --- | --- | --- |
| id | uuid | no | gen_random_uuid() | PK |
| name | character varying(160) | no |  |  |
| publisher | character varying(160) | no |  |  |
| reference_url | character varying(300) | sí |  |  |
| organization_id | uuid | sí |  | FK → organizations |
| verified_at | timestamp with time zone | no |  |  |
| verified_by | uuid | sí |  | FK → users |
| created_at | timestamp with time zone | no | now() |  |
| updated_at | timestamp with time zone | no | now() |  |

Restricciones:

- `knowledge_sources_organization_id_fkey`: `FOREIGN KEY (organization_id) REFERENCES organizations(id) ON DELETE RESTRICT`
- `knowledge_sources_verified_by_fkey`: `FOREIGN KEY (verified_by) REFERENCES users(id) ON DELETE SET NULL`
- `knowledge_sources_pkey`: `PRIMARY KEY (id)`

Índices:

- `knowledge_sources_pkey`: `UNIQUE knowledge_sources USING btree (id)`

### legal_document_versions

Versiones de los documentos legales.

| Columna | Tipo | Nulo | Valor por defecto | Clave |
| --- | --- | --- | --- | --- |
| id | uuid | no | gen_random_uuid() | PK |
| legal_document_id | uuid | no |  | FK → legal_documents; UNIQUE (compuesta) |
| version | character varying(40) | no |  | UNIQUE (compuesta) |
| content | text | no |  |  |
| content_hash | character varying(64) | no |  |  |
| status | character varying(20) | no | 'draft'::character varying |  |
| published_at | timestamp with time zone | sí |  |  |
| effective_from | timestamp with time zone | no |  |  |
| effective_to | timestamp with time zone | sí |  |  |
| created_at | timestamp with time zone | no | now() |  |
| updated_at | timestamp with time zone | no | now() |  |

Restricciones:

- `legal_document_versions_dates_ck`: `CHECK (((effective_to IS NULL) OR (effective_to > effective_from)))`
- `legal_document_versions_status_ck`: `CHECK (((status)::text = ANY ((ARRAY['draft'::character varying, 'published'::character varying, 'superseded'::character varying])::text[])))`
- `legal_document_versions_document_fk`: `FOREIGN KEY (legal_document_id) REFERENCES legal_documents(id) ON UPDATE CASCADE ON DELETE RESTRICT`
- `legal_document_versions_pkey`: `PRIMARY KEY (id)`
- `legal_document_versions_version_uk`: `UNIQUE (legal_document_id, version)`

Índices:

- `legal_document_versions_document_dates_idx`: `legal_document_versions USING btree (legal_document_id, effective_from)`
- `legal_document_versions_one_published_idx`: `UNIQUE legal_document_versions USING btree (legal_document_id) WHERE ((status)::text = 'published'::text)`
- `legal_document_versions_pkey`: `UNIQUE legal_document_versions USING btree (id)`
- `legal_document_versions_version_uk`: `UNIQUE legal_document_versions USING btree (legal_document_id, version)`

### legal_documents

Documentos legales publicables.

| Columna | Tipo | Nulo | Valor por defecto | Clave |
| --- | --- | --- | --- | --- |
| id | uuid | no | gen_random_uuid() | PK |
| document_type | character varying(50) | no |  |  |
| slug | character varying(120) | no |  | UNIQUE |
| audience | character varying(50) | no | 'registration'::character varying |  |
| status | character varying(20) | no | 'draft'::character varying |  |
| created_at | timestamp with time zone | no | now() |  |
| updated_at | timestamp with time zone | no | now() |  |

Restricciones:

- `legal_documents_status_ck`: `CHECK (((status)::text = ANY ((ARRAY['draft'::character varying, 'published'::character varying, 'archived'::character varying])::text[])))`
- `legal_documents_pkey`: `PRIMARY KEY (id)`
- `legal_documents_slug_uk`: `UNIQUE (slug)`

Índices:

- `legal_documents_pkey`: `UNIQUE legal_documents USING btree (id)`
- `legal_documents_slug_uk`: `UNIQUE legal_documents USING btree (slug)`

### notification_preferences

Preferencias de correo por tipo.

| Columna | Tipo | Nulo | Valor por defecto | Clave |
| --- | --- | --- | --- | --- |
| id | uuid | no | gen_random_uuid() | PK |
| user_id | uuid | no |  | FK → users; UNIQUE (compuesta) |
| type | character varying(24) | no |  | UNIQUE (compuesta) |
| email_enabled | boolean | no | false |  |
| created_at | timestamp with time zone | no | now() |  |
| updated_at | timestamp with time zone | no | now() |  |

Restricciones:

- `notification_preferences_type_check`: `CHECK (((type)::text = ANY ((ARRAY['policy_processed'::character varying, 'claim_deadline'::character varying, 'policy_renewal'::character varying])::text[])))`
- `notification_preferences_user_id_fkey`: `FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE`
- `notification_preferences_pkey`: `PRIMARY KEY (id)`
- `notification_preferences_user_type_uk`: `UNIQUE (user_id, type)`

Índices:

- `notification_preferences_pkey`: `UNIQUE notification_preferences USING btree (id)`
- `notification_preferences_user_type_uk`: `UNIQUE notification_preferences USING btree (user_id, type)`

Disparadores:

- `notification_preferences_open_account` → `reject_closed_account()`

### notifications

Avisos internos y estado de entrega del correo.

| Columna | Tipo | Nulo | Valor por defecto | Clave |
| --- | --- | --- | --- | --- |
| id | uuid | no | gen_random_uuid() | PK |
| user_id | uuid | no |  | FK → users |
| channel | character varying(8) | no |  |  |
| type | character varying(24) | no |  |  |
| title | character varying(120) | no |  |  |
| body | character varying(500) | no |  |  |
| dedupe_key | character varying(200) | no |  | UNIQUE |
| sent_at | timestamp with time zone | sí |  |  |
| read_at | timestamp with time zone | sí |  |  |
| last_attempt_at | timestamp with time zone | sí |  |  |
| attempts | smallint | no | 0 |  |
| created_at | timestamp with time zone | no | now() |  |
| updated_at | timestamp with time zone | no | now() |  |
| provider_message_id | character varying(64) | sí |  |  |
| delivery_status | character varying(12) | sí |  |  |
| delivery_error_code | character varying(40) | sí |  |  |
| delivery_updated_at | timestamp with time zone | sí |  |  |

Restricciones:

- `notifications_attempts_check`: `CHECK (((attempts >= 0) AND (attempts <= 3)))`
- `notifications_channel_check`: `CHECK (((channel)::text = ANY ((ARRAY['in_app'::character varying, 'email'::character varying])::text[])))`
- `notifications_delivery_status_ck`: `CHECK (((delivery_status IS NULL) OR (((channel)::text = 'email'::text) AND ((delivery_status)::text = ANY ((ARRAY['pending'::character varying, 'accepted'::character varying, 'delivered'::character varying, 'failed'::character varying, 'disabled'::character varying, 'simulated'::character varying])::text[])))))`
- `notifications_type_check`: `CHECK (((type)::text = ANY ((ARRAY['policy_processed'::character varying, 'claim_deadline'::character varying, 'policy_renewal'::character varying])::text[])))`
- `notifications_user_id_fkey`: `FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE`
- `notifications_pkey`: `PRIMARY KEY (id)`
- `notifications_dedupe_key_key`: `UNIQUE (dedupe_key)`

Índices:

- `notifications_dedupe_key_key`: `UNIQUE notifications USING btree (dedupe_key)`
- `notifications_pending_email_idx`: `notifications USING btree (type, created_at) WHERE (((channel)::text = 'email'::text) AND (sent_at IS NULL))`
- `notifications_pkey`: `UNIQUE notifications USING btree (id)`
- `notifications_provider_message_uk`: `UNIQUE notifications USING btree (provider_message_id) WHERE (provider_message_id IS NOT NULL)`
- `notifications_user_idx`: `notifications USING btree (user_id, channel, created_at DESC)`

Disparadores:

- `notifications_open_account` → `reject_closed_account()`

### organization_memberships

Pertenencia de un gestor a una organización.

| Columna | Tipo | Nulo | Valor por defecto | Clave |
| --- | --- | --- | --- | --- |
| id | uuid | no | gen_random_uuid() | PK |
| user_id | uuid | no |  | FK → users; UNIQUE |
| organization_id | uuid | no |  | FK → organizations |
| created_at | timestamp with time zone | no | now() |  |
| updated_at | timestamp with time zone | no | now() |  |

Restricciones:

- `organization_memberships_organization_fk`: `FOREIGN KEY (organization_id) REFERENCES organizations(id) ON UPDATE RESTRICT ON DELETE RESTRICT`
- `organization_memberships_user_fk`: `FOREIGN KEY (user_id) REFERENCES users(id) ON UPDATE RESTRICT ON DELETE RESTRICT`
- `organization_memberships_pkey`: `PRIMARY KEY (id)`
- `organization_memberships_user_uk`: `UNIQUE (user_id)`

Índices:

- `organization_memberships_organization_idx`: `organization_memberships USING btree (organization_id)`
- `organization_memberships_pkey`: `UNIQUE organization_memberships USING btree (id)`
- `organization_memberships_user_uk`: `UNIQUE organization_memberships USING btree (user_id)`

Disparadores:

- `memberships_manager_only` → `assert_membership_role()`
- `organization_memberships_open_account` → `reject_closed_account()`

### organizations

Aseguradoras registradas (ficticias).

| Columna | Tipo | Nulo | Valor por defecto | Clave |
| --- | --- | --- | --- | --- |
| id | uuid | no | gen_random_uuid() | PK |
| name | character varying(150) | no |  |  |
| legal_id | character varying(30) | no |  | UNIQUE |
| is_active | boolean | no | true |  |
| created_at | timestamp with time zone | no | now() |  |
| updated_at | timestamp with time zone | no | now() |  |

Restricciones:

- `organizations_legal_id_not_blank_ck`: `CHECK ((char_length(btrim((legal_id)::text)) >= 1))`
- `organizations_name_not_blank_ck`: `CHECK ((char_length(btrim((name)::text)) >= 2))`
- `organizations_pkey`: `PRIMARY KEY (id)`
- `organizations_legal_id_uk`: `UNIQUE (legal_id)`

Índices:

- `organizations_legal_id_uk`: `UNIQUE organizations USING btree (legal_id)`
- `organizations_pkey`: `UNIQUE organizations USING btree (id)`

### password_reset_tokens

Tokens de recuperación de contraseña.

| Columna | Tipo | Nulo | Valor por defecto | Clave |
| --- | --- | --- | --- | --- |
| id | uuid | no | gen_random_uuid() | PK |
| user_id | uuid | no |  | FK → users |
| token_hash | character(64) | no |  | UNIQUE |
| expires_at | timestamp with time zone | no |  |  |
| used_at | timestamp with time zone | sí |  |  |
| invalidated_at | timestamp with time zone | sí |  |  |
| created_at | timestamp with time zone | no | now() |  |

Restricciones:

- `password_reset_tokens_hash_format_ck`: `CHECK ((token_hash ~ '^[0-9a-f]{64}$'::text))`
- `password_reset_tokens_state_ck`: `CHECK (((expires_at > created_at) AND (expires_at <= (created_at + '00:30:00'::interval)) AND (NOT ((used_at IS NOT NULL) AND (invalidated_at IS NOT NULL))) AND ((used_at IS NULL) OR ((used_at >= created_at) AND (used_at <= expires_at))) AND ((invalidated_at IS NULL) OR (invalidated_at >= created_at))))`
- `password_reset_tokens_user_fk`: `FOREIGN KEY (user_id) REFERENCES users(id) ON UPDATE CASCADE ON DELETE RESTRICT`
- `password_reset_tokens_pkey`: `PRIMARY KEY (id)`
- `password_reset_tokens_hash_uk`: `UNIQUE (token_hash)`

Índices:

- `password_reset_tokens_hash_uk`: `UNIQUE password_reset_tokens USING btree (token_hash)`
- `password_reset_tokens_one_active_per_user_uk`: `UNIQUE password_reset_tokens USING btree (user_id) WHERE ((used_at IS NULL) AND (invalidated_at IS NULL))`
- `password_reset_tokens_pkey`: `UNIQUE password_reset_tokens USING btree (id)`
- `password_reset_tokens_user_created_idx`: `password_reset_tokens USING btree (user_id, created_at)`

Disparadores:

- `password_reset_tokens_open_account` → `reject_closed_account()`

### personal_expenses

Movimientos financieros declarados.

| Columna | Tipo | Nulo | Valor por defecto | Clave |
| --- | --- | --- | --- | --- |
| id | uuid | no | gen_random_uuid() | PK |
| user_id | uuid | no |  | FK → claim_trackings (compuesta); FK → policies (compuesta); FK → users |
| policy_id | uuid | sí |  | FK → claim_trackings (compuesta); FK → policies (compuesta) |
| claim_tracking_id | uuid | sí |  | FK → claim_trackings (compuesta) |
| expense_type | character varying(20) | no |  |  |
| description | character varying(240) | no |  |  |
| amount | numeric(12,2) | no |  |  |
| currency | character varying(3) | no |  |  |
| incurred_on | date | no |  |  |
| created_at | timestamp with time zone | no | now() |  |
| updated_at | timestamp with time zone | no | now() |  |

Restricciones:

- `personal_expenses_amount_check`: `CHECK ((amount > (0)::numeric))`
- `personal_expenses_currency_check`: `CHECK (((currency)::text = ANY ((ARRAY['CRC'::character varying, 'USD'::character varying])::text[])))`
- `personal_expenses_expense_type_check`: `CHECK (((expense_type)::text = ANY ((ARRAY['premium'::character varying, 'deductible'::character varying, 'copay'::character varying, 'out_of_pocket'::character varying, 'other'::character varying])::text[])))`
- `personal_expenses_policy_claim_ck`: `CHECK (((claim_tracking_id IS NULL) OR (policy_id IS NOT NULL)))`
- `personal_expenses_claim_owner_policy_fk`: `FOREIGN KEY (claim_tracking_id, user_id, policy_id) REFERENCES claim_trackings(id, user_id, policy_id) ON DELETE RESTRICT`
- `personal_expenses_policy_owner_fk`: `FOREIGN KEY (policy_id, user_id) REFERENCES policies(id, owner_user_id) ON DELETE RESTRICT`
- `personal_expenses_user_id_fkey`: `FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE RESTRICT`
- `personal_expenses_pkey`: `PRIMARY KEY (id)`

Índices:

- `personal_expenses_claim_idx`: `personal_expenses USING btree (claim_tracking_id) WHERE (claim_tracking_id IS NOT NULL)`
- `personal_expenses_owner_date_idx`: `personal_expenses USING btree (user_id, incurred_on DESC, created_at DESC)`
- `personal_expenses_pkey`: `UNIQUE personal_expenses USING btree (id)`
- `personal_expenses_policy_idx`: `personal_expenses USING btree (policy_id, incurred_on) WHERE (policy_id IS NOT NULL)`

Disparadores:

- `personal_expenses_open_account` → `reject_closed_account()`

### policies

Pólizas registradas por el asegurado.

| Columna | Tipo | Nulo | Valor por defecto | Clave |
| --- | --- | --- | --- | --- |
| id | uuid | no | gen_random_uuid() | PK |
| owner_user_id | uuid | no |  | FK → users |
| insurer_organization_id | uuid | sí |  | FK → organizations; FK → insurance_products (compuesta) |
| insurance_product_id | uuid | sí |  | FK → insurance_products (compuesta) |
| policy_type | character varying(20) | no |  |  |
| policy_number_encrypted | text | sí |  |  |
| policy_number_hash | character varying(64) | sí |  |  |
| start_date | date | sí |  |  |
| end_date | date | sí |  |  |
| renewal_date | date | sí |  |  |
| premium_amount | numeric(12,2) | sí |  |  |
| currency | character varying(3) | sí |  |  |
| payment_frequency | character varying(20) | sí |  |  |
| notes | character varying(1000) | sí |  |  |
| created_at | timestamp with time zone | no | now() |  |
| updated_at | timestamp with time zone | no | now() |  |

Restricciones:

- `policies_currency_ck`: `CHECK (((currency IS NULL) OR ((currency)::text = ANY ((ARRAY['CRC'::character varying, 'USD'::character varying])::text[]))))`
- `policies_premium_ck`: `CHECK ((premium_amount >= (0)::numeric))`
- `policies_product_pair_ck`: `CHECK ((((insurance_product_id IS NULL) AND (insurer_organization_id IS NULL)) OR ((insurance_product_id IS NOT NULL) AND (insurer_organization_id IS NOT NULL))))`
- `policies_type_ck`: `CHECK (((policy_type)::text = ANY ((ARRAY['medical'::character varying, 'auto'::character varying, 'life'::character varying, 'travel'::character varying, 'home'::character varying])::text[])))`
- `policies_insurer_fk`: `FOREIGN KEY (insurer_organization_id) REFERENCES organizations(id) ON UPDATE RESTRICT ON DELETE RESTRICT`
- `policies_owner_fk`: `FOREIGN KEY (owner_user_id) REFERENCES users(id) ON UPDATE RESTRICT ON DELETE RESTRICT`
- `policies_product_org_fk`: `FOREIGN KEY (insurance_product_id, insurer_organization_id) REFERENCES insurance_products(id, organization_id) ON UPDATE RESTRICT ON DELETE RESTRICT`
- `policies_pkey`: `PRIMARY KEY (id)`

Índices:

- `policies_id_owner_contract_uk`: `UNIQUE policies USING btree (id, owner_user_id)`
- `policies_id_owner_phase56_uk`: `UNIQUE policies USING btree (id, owner_user_id)`
- `policies_owner_insurer_number_uk`: `UNIQUE policies USING btree (owner_user_id, insurer_organization_id, policy_number_hash) WHERE (insurer_organization_id IS NOT NULL)`
- `policies_owner_type_idx`: `policies USING btree (owner_user_id, policy_type, created_at)`
- `policies_owner_unassigned_number_uk`: `UNIQUE policies USING btree (owner_user_id, policy_number_hash) WHERE (insurer_organization_id IS NULL)`
- `policies_pkey`: `UNIQUE policies USING btree (id)`

Disparadores:

- `policies_open_account` → `reject_closed_account()`

### policy_benefits

Opciones y beneficios tipados con cita literal, fuente y estado de contratación.

| Columna | Tipo | Nulo | Valor por defecto | Clave |
| --- | --- | --- | --- | --- |
| id | uuid | no | gen_random_uuid() | PK |
| policy_id | uuid | no |  | FK → policy_contract_documents (compuesta) |
| owner_user_id | uuid | no |  | FK → policy_contract_documents (compuesta) |
| source_contract_document_id | uuid | no |  | FK → policy_contract_documents (compuesta); UNIQUE (compuesta) |
| benefit_key | character varying(100) | no |  | UNIQUE (compuesta) |
| name | character varying(200) | no |  |  |
| service | character varying(160) | sí |  |  |
| plan | character varying(100) | sí |  | UNIQUE (compuesta) |
| selection_state | character varying(24) | no |  |  |
| limit_amount | numeric(16,2) | sí |  |  |
| sublimit_amount | numeric(16,2) | sí |  |  |
| currency | character(3) | sí |  |  |
| unit | character varying(40) | sí |  |  |
| frequency | character varying(80) | sí |  |  |
| deductible_amount | numeric(16,2) | sí |  |  |
| copay_amount | numeric(16,2) | sí |  |  |
| coinsurance_percent | numeric(5,2) | sí |  |  |
| effective_from | date | sí |  |  |
| effective_to | date | sí |  |  |
| source_page | integer | no |  |  |
| source_quote | character varying(1000) | no |  |  |
| evidence_status | character varying(24) | no | 'literal_verified'::character varying |  |
| recorded_by_user_id | uuid | no |  | FK → users |
| created_at | timestamp with time zone | no | now() |  |
| updated_at | timestamp with time zone | no | now() |  |
| coverage_percent | numeric(5,2) | sí |  |  |

Restricciones:

- `policy_benefits_amounts_ck`: `CHECK ((((limit_amount IS NULL) OR (limit_amount >= (0)::numeric)) AND ((sublimit_amount IS NULL) OR (sublimit_amount >= (0)::numeric)) AND ((deductible_amount IS NULL) OR (deductible_amount >= (0)::numeric)) AND ((copay_amount IS NULL) OR (copay_amount >= (0)::numeric)) AND ((coinsurance_percent IS NULL) OR ((coinsurance_percent >= (0)::numeric) AND (coinsurance_percent <= (100)::numeric)))))`
- `policy_benefits_coverage_percent_ck`: `CHECK (((coverage_percent IS NULL) OR ((coverage_percent >= (0)::numeric) AND (coverage_percent <= (100)::numeric))))`
- `policy_benefits_dates_ck`: `CHECK (((effective_to IS NULL) OR (effective_from IS NULL) OR (effective_to >= effective_from)))`
- `policy_benefits_selection_state_check`: `CHECK (((selection_state)::text = ANY ((ARRAY['offered'::character varying, 'selected'::character varying, 'contracted'::character varying, 'not_contracted'::character varying, 'unknown'::character varying])::text[])))`
- `policy_benefits_source_page_check`: `CHECK ((source_page > 0))`
- `policy_benefits_recorded_by_user_id_fkey`: `FOREIGN KEY (recorded_by_user_id) REFERENCES users(id) ON DELETE RESTRICT`
- `policy_benefits_source_owner_fk`: `FOREIGN KEY (source_contract_document_id, policy_id, owner_user_id) REFERENCES policy_contract_documents(id, policy_id, owner_user_id) ON DELETE CASCADE`
- `policy_benefits_pkey`: `PRIMARY KEY (id)`
- `policy_benefits_source_key_plan_uk`: `UNIQUE (source_contract_document_id, benefit_key, plan)`

Índices:

- `policy_benefits_id_policy_owner_uk`: `UNIQUE policy_benefits USING btree (id, policy_id, owner_user_id)`
- `policy_benefits_pkey`: `UNIQUE policy_benefits USING btree (id)`
- `policy_benefits_policy_key_idx`: `policy_benefits USING btree (policy_id, benefit_key)`
- `policy_benefits_source_key_plan_uk`: `UNIQUE policy_benefits USING btree (source_contract_document_id, benefit_key, plan)`

### policy_contract_clauses

Cláusulas contractuales manuales o propuestas por PolicyReader, con estado de revisión, documento, página y cita literal.

| Columna | Tipo | Nulo | Valor por defecto | Clave |
| --- | --- | --- | --- | --- |
| id | uuid | no | gen_random_uuid() | PK |
| policy_id | uuid | no |  | FK → policy_contract_documents (compuesta) |
| owner_user_id | uuid | no |  | FK → policy_contract_documents (compuesta) |
| source_contract_document_id | uuid | no |  | FK → policy_contract_documents (compuesta); UNIQUE (compuesta) |
| clause_key | character varying(100) | no |  | UNIQUE (compuesta) |
| clause_type | character varying(32) | no |  |  |
| title | character varying(200) | no |  |  |
| section_ref | character varying(120) | sí |  |  |
| source_page | integer | no |  | UNIQUE (compuesta) |
| source_quote | character varying(1000) | no |  | UNIQUE (compuesta) |
| effective_from | date | sí |  |  |
| effective_to | date | sí |  |  |
| evidence_status | character varying(24) | no | 'literal_verified'::character varying |  |
| recorded_by_user_id | uuid | no |  | FK → users |
| created_at | timestamp with time zone | no | now() |  |
| updated_at | timestamp with time zone | no | now() |  |
| source_type | character varying(16) | no | 'manual'::character varying |  |
| analysis_run_id | uuid | sí |  |  |

Restricciones:

- `policy_contract_clauses_analysis_run_ck`: `CHECK (((((source_type)::text = 'manual'::text) AND (analysis_run_id IS NULL)) OR (((source_type)::text = 'policy_reader'::text) AND (analysis_run_id IS NOT NULL))))`
- `policy_contract_clauses_clause_type_check`: `CHECK (((clause_type)::text = ANY ((ARRAY['coverage'::character varying, 'exclusion'::character varying, 'exception'::character varying, 'requirement'::character varying, 'waiting_period'::character varying, 'territorial_restriction'::character varying, 'special_condition'::character varying, 'network_condition'::character varying, 'definition'::character varying, 'procedure'::character varying, 'limit'::character varying, 'sublimit'::character varying, 'deductible'::character varying, 'copay'::character varying])::text[])))`
- `policy_contract_clauses_dates_ck`: `CHECK (((effective_to IS NULL) OR (effective_from IS NULL) OR (effective_to >= effective_from)))`
- `policy_contract_clauses_evidence_status_ck`: `CHECK (((evidence_status)::text = ANY ((ARRAY['needs_review'::character varying, 'literal_verified'::character varying, 'rejected'::character varying])::text[])))`
- `policy_contract_clauses_source_page_check`: `CHECK ((source_page > 0))`
- `policy_contract_clauses_source_type_ck`: `CHECK (((source_type)::text = ANY ((ARRAY['manual'::character varying, 'policy_reader'::character varying])::text[])))`
- `policy_contract_clauses_recorded_by_user_id_fkey`: `FOREIGN KEY (recorded_by_user_id) REFERENCES users(id) ON DELETE RESTRICT`
- `policy_contract_clauses_source_owner_fk`: `FOREIGN KEY (source_contract_document_id, policy_id, owner_user_id) REFERENCES policy_contract_documents(id, policy_id, owner_user_id) ON DELETE RESTRICT`
- `policy_contract_clauses_pkey`: `PRIMARY KEY (id)`
- `policy_contract_clauses_unique_source_quote_uk`: `UNIQUE (source_contract_document_id, clause_key, source_page, source_quote)`

Índices:

- `policy_contract_clauses_analysis_idx`: `policy_contract_clauses USING btree (source_contract_document_id, evidence_status, source_type)`
- `policy_contract_clauses_pkey`: `UNIQUE policy_contract_clauses USING btree (id)`
- `policy_contract_clauses_policy_key_idx`: `policy_contract_clauses USING btree (policy_id, clause_key)`
- `policy_contract_clauses_unique_source_quote_uk`: `UNIQUE policy_contract_clauses USING btree (source_contract_document_id, clause_key, source_page, source_quote)`

### policy_contract_documents

Índice de documentos contractuales de una póliza; tipos y fechas declarados o confirmados por separado.

| Columna | Tipo | Nulo | Valor por defecto | Clave |
| --- | --- | --- | --- | --- |
| id | uuid | no | gen_random_uuid() | PK |
| policy_id | uuid | no |  | FK → policies (compuesta); UNIQUE (compuesta) |
| owner_user_id | uuid | no |  | FK → documents (compuesta); FK → policies (compuesta) |
| document_id | uuid | no |  | FK → documents (compuesta); UNIQUE (compuesta) |
| legacy_version_id | uuid | sí |  | FK → policy_versions; UNIQUE |
| document_type | character varying(40) | no |  |  |
| version_label | character varying(80) | sí |  |  |
| issued_on | date | sí |  |  |
| effective_from | date | sí |  |  |
| effective_to | date | sí |  |  |
| incorporated_at | timestamp with time zone | no | now() |  |
| source_type | character varying(24) | no |  |  |
| extraction_status | character varying(24) | no | 'pending'::character varying |  |
| confirmation_status | character varying(24) | no | 'unconfirmed'::character varying |  |
| modifies_document_id | uuid | sí |  | FK → policy_contract_documents |
| relation_note | character varying(1000) | sí |  |  |
| affected_clause_ids | jsonb | no | '[]'::jsonb |  |
| created_at | timestamp with time zone | no | now() |  |
| updated_at | timestamp with time zone | no | now() |  |
| confirmation_page | integer | sí |  |  |
| confirmation_quote | character varying(1000) | sí |  |  |
| confirmed_by_user_id | uuid | sí |  | FK → users |
| confirmed_at | timestamp with time zone | sí |  |  |
| affected_benefit_keys | jsonb | no | '[]'::jsonb |  |

Restricciones:

- `policy_contract_affected_benefits_ck`: `CHECK ((jsonb_typeof(affected_benefit_keys) = 'array'::text))`
- `policy_contract_confirmation_ck`: `CHECK ((((confirmed_by_user_id IS NULL) AND (confirmed_at IS NULL) AND (confirmation_page IS NULL) AND (confirmation_quote IS NULL)) OR ((confirmed_by_user_id IS NOT NULL) AND (confirmed_at IS NOT NULL) AND (confirmation_page > 0) AND (confirmation_quote IS NOT NULL))))`
- `policy_contract_documents_confirmation_status_check`: `CHECK (((confirmation_status)::text = ANY ((ARRAY['unconfirmed'::character varying, 'confirmed'::character varying, 'superseded'::character varying, 'rejected'::character varying])::text[])))`
- `policy_contract_documents_dates_ck`: `CHECK (((effective_to IS NULL) OR (effective_from IS NULL) OR (effective_to >= effective_from)))`
- `policy_contract_documents_document_type_check`: `CHECK (((document_type)::text = ANY ((ARRAY['unclassified'::character varying, 'general_conditions'::character varying, 'particular_conditions'::character varying, 'individual_certificate'::character varying, 'contracted_benefits'::character varying, 'policy_schedule'::character varying, 'addendum'::character varying, 'endorsement'::character varying, 'renewal'::character varying, 'annex'::character varying, 'supplement'::character varying])::text[])))`
- `policy_contract_documents_source_type_check`: `CHECK (((source_type)::text = ANY ((ARRAY['legacy_version'::character varying, 'holder_upload'::character varying, 'holder_library'::character varying])::text[])))`
- `policy_contract_documents_confirmed_by_user_id_fkey`: `FOREIGN KEY (confirmed_by_user_id) REFERENCES users(id) ON DELETE RESTRICT`
- `policy_contract_documents_document_owner_fk`: `FOREIGN KEY (document_id, owner_user_id) REFERENCES documents(id, owner_user_id) ON DELETE RESTRICT`
- `policy_contract_documents_legacy_version_id_fkey`: `FOREIGN KEY (legacy_version_id) REFERENCES policy_versions(id) ON DELETE CASCADE`
- `policy_contract_documents_modifies_document_id_fkey`: `FOREIGN KEY (modifies_document_id) REFERENCES policy_contract_documents(id) ON DELETE RESTRICT`
- `policy_contract_documents_policy_owner_fk`: `FOREIGN KEY (policy_id, owner_user_id) REFERENCES policies(id, owner_user_id) ON DELETE CASCADE`
- `policy_contract_documents_pkey`: `PRIMARY KEY (id)`
- `policy_contract_documents_legacy_uk`: `UNIQUE (legacy_version_id)`
- `policy_contract_documents_pair_uk`: `UNIQUE (policy_id, document_id)`

Índices:

- `policy_contract_documents_effective_idx`: `policy_contract_documents USING btree (policy_id, effective_from, effective_to)`
- `policy_contract_documents_id_policy_owner_uk`: `UNIQUE policy_contract_documents USING btree (id, policy_id, owner_user_id)`
- `policy_contract_documents_legacy_uk`: `UNIQUE policy_contract_documents USING btree (legacy_version_id)`
- `policy_contract_documents_pair_uk`: `UNIQUE policy_contract_documents USING btree (policy_id, document_id)`
- `policy_contract_documents_pkey`: `UNIQUE policy_contract_documents USING btree (id)`

### policy_versions

Versiones inmutables de cada póliza.

| Columna | Tipo | Nulo | Valor por defecto | Clave |
| --- | --- | --- | --- | --- |
| id | uuid | no | gen_random_uuid() | PK |
| policy_id | uuid | no |  | FK → policies; UNIQUE (compuesta) |
| version_number | integer | no |  | UNIQUE (compuesta) |
| document_id | uuid | no |  | FK → documents |
| effective_from | date | sí |  |  |
| status | character varying(20) | no | 'pending_review'::character varying |  |
| created_at | timestamp with time zone | no | now() |  |
| updated_at | timestamp with time zone | no | now() |  |

Restricciones:

- `policy_versions_status_ck`: `CHECK (((status)::text = ANY ((ARRAY['pending_review'::character varying, 'active'::character varying, 'superseded'::character varying])::text[])))`
- `policy_versions_document_fk`: `FOREIGN KEY (document_id) REFERENCES documents(id) ON UPDATE RESTRICT ON DELETE RESTRICT`
- `policy_versions_policy_fk`: `FOREIGN KEY (policy_id) REFERENCES policies(id) ON UPDATE RESTRICT ON DELETE RESTRICT`
- `policy_versions_pkey`: `PRIMARY KEY (id)`
- `policy_versions_number_uk`: `UNIQUE (policy_id, version_number)`

Índices:

- `policy_versions_number_uk`: `UNIQUE policy_versions USING btree (policy_id, version_number)`
- `policy_versions_pkey`: `UNIQUE policy_versions USING btree (id)`
- `policy_versions_status_idx`: `policy_versions USING btree (policy_id, status)`

### privacy_requests

Solicitudes de derechos del titular.

| Columna | Tipo | Nulo | Valor por defecto | Clave |
| --- | --- | --- | --- | --- |
| id | uuid | no | gen_random_uuid() | PK |
| user_id | uuid | no |  | FK → users |
| request_type | character varying(30) | no |  |  |
| status | character varying(20) | no | 'received'::character varying |  |
| handled_by_user_id | uuid | sí |  | FK → users |
| resolved_at | timestamp with time zone | sí |  |  |
| created_at | timestamp with time zone | no | now() |  |
| updated_at | timestamp with time zone | no | now() |  |

Restricciones:

- `privacy_requests_status_ck`: `CHECK (((status)::text = ANY ((ARRAY['received'::character varying, 'in_review'::character varying, 'completed'::character varying, 'rejected'::character varying, 'cancelled'::character varying])::text[])))`
- `privacy_requests_type_ck`: `CHECK (((request_type)::text = ANY ((ARRAY['access'::character varying, 'rectification'::character varying, 'export'::character varying, 'deletion'::character varying, 'consent_revocation'::character varying])::text[])))`
- `privacy_requests_handled_by_fk`: `FOREIGN KEY (handled_by_user_id) REFERENCES users(id) ON UPDATE RESTRICT ON DELETE RESTRICT`
- `privacy_requests_user_fk`: `FOREIGN KEY (user_id) REFERENCES users(id) ON UPDATE RESTRICT ON DELETE RESTRICT`
- `privacy_requests_pkey`: `PRIMARY KEY (id)`

Índices:

- `privacy_requests_open_uk`: `UNIQUE privacy_requests USING btree (user_id, request_type) WHERE ((status)::text = ANY ((ARRAY['received'::character varying, 'in_review'::character varying])::text[]))`
- `privacy_requests_pkey`: `UNIQUE privacy_requests USING btree (id)`
- `privacy_requests_status_idx`: `privacy_requests USING btree (status, created_at)`

Disparadores:

- `privacy_requests_open_account` → `reject_closed_account()`

### product_terms_versions

Versiones de condiciones generales.

| Columna | Tipo | Nulo | Valor por defecto | Clave |
| --- | --- | --- | --- | --- |
| id | uuid | no | gen_random_uuid() | PK |
| insurance_product_id | uuid | no |  | FK → insurance_products; UNIQUE (compuesta) |
| version_number | integer | no |  | UNIQUE (compuesta) |
| document_id | uuid | no |  | FK → documents |
| effective_from | date | no |  |  |
| status | character varying(16) | no | 'draft'::character varying |  |
| created_at | timestamp with time zone | no | now() |  |
| updated_at | timestamp with time zone | no | now() |  |

Restricciones:

- `product_terms_status_ck`: `CHECK (((status)::text = ANY ((ARRAY['draft'::character varying, 'active'::character varying, 'superseded'::character varying])::text[])))`
- `product_terms_document_fk`: `FOREIGN KEY (document_id) REFERENCES documents(id) ON UPDATE RESTRICT ON DELETE RESTRICT`
- `product_terms_product_fk`: `FOREIGN KEY (insurance_product_id) REFERENCES insurance_products(id) ON UPDATE RESTRICT ON DELETE RESTRICT`
- `product_terms_versions_pkey`: `PRIMARY KEY (id)`
- `product_terms_version_uk`: `UNIQUE (insurance_product_id, version_number)`

Índices:

- `product_terms_version_uk`: `UNIQUE product_terms_versions USING btree (insurance_product_id, version_number)`
- `product_terms_versions_pkey`: `UNIQUE product_terms_versions USING btree (id)`

### refresh_tokens

Cadena de rotación de refresh tokens.

| Columna | Tipo | Nulo | Valor por defecto | Clave |
| --- | --- | --- | --- | --- |
| id | uuid | no | gen_random_uuid() | PK; UNIQUE (compuesta) |
| session_id | uuid | no |  | FK → auth_sessions; FK → refresh_tokens (compuesta); UNIQUE (compuesta) |
| token_hash | character(64) | no |  | UNIQUE |
| created_at | timestamp with time zone | no | now() |  |
| rotated_at | timestamp with time zone | sí |  |  |
| replaced_by_id | uuid | sí |  | FK → refresh_tokens (compuesta); UNIQUE |

Restricciones:

- `refresh_tokens_hash_format_ck`: `CHECK ((token_hash ~ '^[0-9a-f]{64}$'::text))`
- `refresh_tokens_rotation_state_ck`: `CHECK ((((rotated_at IS NULL) = (replaced_by_id IS NULL)) AND ((replaced_by_id IS NULL) OR (replaced_by_id <> id)) AND ((rotated_at IS NULL) OR (rotated_at >= created_at))))`
- `refresh_tokens_session_fk`: `FOREIGN KEY (session_id) REFERENCES auth_sessions(id) ON UPDATE CASCADE ON DELETE RESTRICT`
- `refresh_tokens_successor_fk`: `FOREIGN KEY (replaced_by_id, session_id) REFERENCES refresh_tokens(id, session_id) ON DELETE RESTRICT DEFERRABLE INITIALLY DEFERRED`
- `refresh_tokens_pkey`: `PRIMARY KEY (id)`
- `refresh_tokens_hash_uk`: `UNIQUE (token_hash)`
- `refresh_tokens_id_session_uk`: `UNIQUE (id, session_id)`
- `refresh_tokens_replaced_by_uk`: `UNIQUE (replaced_by_id)`

Índices:

- `refresh_tokens_hash_uk`: `UNIQUE refresh_tokens USING btree (token_hash)`
- `refresh_tokens_id_session_uk`: `UNIQUE refresh_tokens USING btree (id, session_id)`
- `refresh_tokens_one_current_per_session_uk`: `UNIQUE refresh_tokens USING btree (session_id) WHERE (rotated_at IS NULL)`
- `refresh_tokens_pkey`: `UNIQUE refresh_tokens USING btree (id)`
- `refresh_tokens_replaced_by_uk`: `UNIQUE refresh_tokens USING btree (replaced_by_id)`

### roles

Catálogo cerrado de los tres roles.

| Columna | Tipo | Nulo | Valor por defecto | Clave |
| --- | --- | --- | --- | --- |
| code | character varying(30) | no |  | PK |

Restricciones:

- `roles_code_ck`: `CHECK (((code)::text = ANY ((ARRAY['insured'::character varying, 'insurer_manager'::character varying, 'platform_admin'::character varying])::text[])))`
- `roles_pkey`: `PRIMARY KEY (code)`

Índices:

- `roles_pkey`: `UNIQUE roles USING btree (code)`

### user_consents

Historial de decisiones sobre documentos legales (solo inserción).

| Columna | Tipo | Nulo | Valor por defecto | Clave |
| --- | --- | --- | --- | --- |
| id | uuid | no | gen_random_uuid() | PK |
| user_id | uuid | no |  | FK → users |
| legal_document_version_id | uuid | no |  | FK → legal_document_versions |
| purpose | character varying(50) | no |  |  |
| decision | character varying(20) | no |  |  |
| granted_at | timestamp with time zone | no | now() |  |
| revoked_at | timestamp with time zone | sí |  |  |
| created_at | timestamp with time zone | no | now() |  |
| updated_at | timestamp with time zone | no | now() |  |

Restricciones:

- `user_consents_decision_ck`: `CHECK (((decision)::text = ANY ((ARRAY['granted'::character varying, 'revoked'::character varying, 'presented'::character varying])::text[])))`
- `user_consents_document_version_fk`: `FOREIGN KEY (legal_document_version_id) REFERENCES legal_document_versions(id) ON UPDATE CASCADE ON DELETE RESTRICT`
- `user_consents_user_fk`: `FOREIGN KEY (user_id) REFERENCES users(id) ON UPDATE CASCADE ON DELETE RESTRICT`
- `user_consents_pkey`: `PRIMARY KEY (id)`

Índices:

- `user_consents_pkey`: `UNIQUE user_consents USING btree (id)`
- `user_consents_user_purpose_idx`: `user_consents USING btree (user_id, purpose, granted_at)`

Disparadores:

- `user_consents_open_account` → `reject_closed_account()`

### user_roles

Rol efectivo de cada usuario (fuente de verdad de la autorización).

| Columna | Tipo | Nulo | Valor por defecto | Clave |
| --- | --- | --- | --- | --- |
| user_id | uuid | no |  | FK → users; PK (compuesta); UNIQUE |
| role_code | character varying(30) | no |  | FK → roles; PK (compuesta) |
| created_at | timestamp with time zone | no | now() |  |
| updated_at | timestamp with time zone | no | now() |  |

Restricciones:

- `user_roles_role_fk`: `FOREIGN KEY (role_code) REFERENCES roles(code)`
- `user_roles_user_fk`: `FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE`
- `user_roles_pk`: `PRIMARY KEY (user_id, role_code)`
- `user_roles_one_effective_uk`: `UNIQUE (user_id)`

Índices:

- `user_roles_one_effective_uk`: `UNIQUE user_roles USING btree (user_id)`
- `user_roles_pk`: `UNIQUE user_roles USING btree (user_id, role_code)`
- `user_roles_role_idx`: `user_roles USING btree (role_code)`

Disparadores:

- `user_roles_guard` → `user_roles_guard()`
- `user_roles_membership_check` → `assert_membership_role()`
- `user_roles_sync_copy` → `user_roles_sync_copy()`

### users

Cuentas de la plataforma.

| Columna | Tipo | Nulo | Valor por defecto | Clave |
| --- | --- | --- | --- | --- |
| id | uuid | no | gen_random_uuid() | FK → user_roles (compuesta); PK |
| email | character varying(320) | no |  | UNIQUE |
| full_name | character varying(150) | no |  |  |
| password_hash | character varying(60) | no |  |  |
| role | character varying(30) | no | 'insured'::character varying | FK → user_roles (compuesta) |
| status | character varying(40) | no | 'pending_email_verification'::character varying |  |
| email_verified_at | timestamp with time zone | sí |  |  |
| created_at | timestamp with time zone | no | now() |  |
| updated_at | timestamp with time zone | no | now() |  |
| memory_generation | integer | no | 0 |  |

Restricciones:

- `users_role_ck`: `CHECK (((role)::text = ANY ((ARRAY['insured'::character varying, 'insurer_manager'::character varying, 'platform_admin'::character varying])::text[])))`
- `users_status_ck`: `CHECK (((status)::text = ANY ((ARRAY['pending_email_verification'::character varying, 'active'::character varying, 'suspended'::character varying, 'locked'::character varying, 'pending_deletion'::character varying, 'deleted'::character varying])::text[])))`
- `users_verification_state_ck`: `CHECK (((((status)::text = 'pending_email_verification'::text) AND (email_verified_at IS NULL)) OR (((status)::text <> 'pending_email_verification'::text) AND (email_verified_at IS NOT NULL))))`
- `users_effective_role_fk`: `FOREIGN KEY (id, role) REFERENCES user_roles(user_id, role_code) DEFERRABLE INITIALLY DEFERRED`
- `users_pkey`: `PRIMARY KEY (id)`
- `users_email_uk`: `UNIQUE (email)`

Índices:

- `users_email_uk`: `UNIQUE users USING btree (email)`
- `users_pkey`: `UNIQUE users USING btree (id)`

Disparadores:

- `users_admin_guard` → `users_admin_guard()`
- `users_identity_guard` → `users_identity_guard()`
- `users_role_guard` → `users_role_guard()`
- `users_seed_role` → `users_seed_role()`
