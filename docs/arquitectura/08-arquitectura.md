# 08 · Arquitectura de SegurIA

> Documento propio de SegurIA. Describe la arquitectura **aprobada** (partes A, B y C de la revisión arquitectónica).
> Las decisiones y su justificación están en `docs/adr/` (índice: `09-decisiones-arquitectonicas.md`).
> Los patrones técnicos base vienen de los documentos de FWD (`docs/fwd/01`–`07`); aquí solo se documentan las decisiones particulares de SegurIA y sus desviaciones.
>
> Responsable: Ana María Ocampo Esquivel · FWD Costa Rica · 2026

---

## 1. Propósito y límites del producto

SegurIA ayuda a asegurados en Costa Rica a **comprender, consultar y dar seguimiento** a la información de sus seguros (médico, automóvil, vida, viaje y hogar).

| SegurIA sí                                   | SegurIA no                                        |
| -------------------------------------------- | ------------------------------------------------- |
| Explica pólizas citando sección y página     | Vende, cotiza ni emite pólizas                    |
| Registra el seguimiento personal de trámites | Realiza trámites ni intermedia con la aseguradora |
| Calcula montos de forma determinista         | Procesa pagos                                     |
| Orienta en emergencias (911 primero en CR)   | Coordina servicios reales ni diagnostica          |
| Usa IA para leer y explicar                  | Aprueba coberturas, reclamos ni indemnizaciones   |

**Fuente principal del alcance:** el anteproyecto oficial (`docs/anteproyecto/`, **pendiente de incorporar al repositorio**).

---

## 2. Stack aprobado

| Capa              | Tecnología                                                                       | Nota                                             |
| ----------------- | -------------------------------------------------------------------------------- | ------------------------------------------------ |
| Frontend          | React + **TypeScript** + Vite, React Router, Context API, Recharts, PDF.js       | TypeScript es desviación del doc 04 (ADR 0006)   |
| Backend           | Node.js LTS, **Express 5**, **JavaScript CommonJS**                              | Según doc 01                                     |
| Base de datos     | **PostgreSQL** + Sequelize (`pg`)                                                | Desviación de MySQL del doc 02 (ADR 0005)        |
| Validación        | Zod (entradas, variables de entorno, salidas de IA)                              | Doc 03                                           |
| Autenticación     | JWT + bcrypt (factor 12, sujeto a pruebas de rendimiento)                        | ADR 0010                                         |
| Documentación API | Swagger / OpenAPI por módulo (`swagger-ui-express`)                              | —                                                |
| Pruebas           | Jest, Testing Library, Supertest                                                 | —                                                |
| IA                | **DeepSeek** (único proveedor) vía `fetch` nativo                                | ADR 0001                                         |
| Correo            | **Resend** vía `fetch` nativo                                                    | Único emisor: el backend (§12)                   |
| Automatización    | **n8n**, 3 workflows oficiales                                                   | ADR 0011                                         |
| Infraestructura   | Supabase: **alternativa en evaluación** para PostgreSQL y almacenamiento privado | No reemplaza backend ni autenticación (ADR 0009) |

Las dependencias se instalan **una por una**, con versión, propósito, compatibilidad y autorización previa (ver `10-plan-implementacion.md`).

---

## 3. Vista general

```mermaid
flowchart LR
  B[Navegador: React SPA] -->|HTTPS + JWT| API[API Express 5]
  API --> PG[(PostgreSQL)]
  API --> ST[(Almacenamiento privado)]
  API -->|deepseek.service| DS[DeepSeek]
  API -->|notifications.service| RS[Resend]
  N8N[n8n] -->|webhook firmado| API
```

- **Monolito modular:** una sola aplicación backend, dividida internamente en módulos por dominio.
- **Sin microservicios, sin event bus, sin interfaces de repositorio** innecesarias.
- El frontend **nunca** habla con la base de datos, el almacenamiento ni proveedores externos.

---

## 4. Bounded contexts

| #   | Contexto (carpeta)        | Responsabilidad                                                                             | No hace                                |
| --- | ------------------------- | ------------------------------------------------------------------------------------------- | -------------------------------------- |
| 1   | `identity-access`         | Registro, login, JWT y refresh, recuperación, consentimientos, auditoría                    | Gestionar aseguradoras                 |
| 2   | `organizations`           | Aseguradoras, membresías de gestores, contactos institucionales, estadísticas agregadas     | Ver datos individuales                 |
| 3   | `insurance-policies`      | Productos, condiciones generales, pólizas individuales, versiones, cláusulas, beneficiarios | Guardar archivos                       |
| 4   | `document-management`     | Archivos inmutables, clasificación, integridad, descarga autorizada, procesamiento          | Interpretar contenido                  |
| 5   | `insurance-intelligence`  | 8 agentes, prompts, validación, `deepseek.service.js`                                       | Aprobar, diagnosticar, calcular montos |
| 6   | `claims-tracking`         | Seguimiento personal de reembolsos e indemnizaciones                                        | Enviar trámites                        |
| 7   | `insurance-finance`       | Cálculos deterministas y gastos personales                                                  | Procesar pagos                         |
| 8   | `assistance`              | Emergencias, proveedores, contactos                                                         | Coordinar servicios                    |
| 9   | `knowledge`               | Fuentes y artículos verificados (3 niveles de visibilidad)                                  | Publicar sin fuente                    |
| 10  | `notifications`           | Notificaciones, **único emisor de correo**, endpoints para n8n                              | Lógica de negocio de otros módulos     |
| 11  | `platform-administration` | Usuarios, organizaciones, `platform_settings`                                               | Leer contenido privado                 |
| —   | `dashboard` (transversal) | Compone M01 llamando services de otros módulos                                              | No tiene modelos propios               |

**Regla de comunicación:** un módulo solo importa el `*.service.js` público de otro módulo; nunca su modelo ni su controller. Se verifica con `no-restricted-imports` de ESLint.

---

## 5. Trazabilidad de los módulos base y de soporte

El anteproyecto organiza el alcance de producto en M01–M12. La implementación del repositorio añade M13–M16 para privacidad transversal, portal institucional, administración de SegurIA e integraciones. Esta numeración ampliada organiza responsabilidades ya necesarias para los tres perfiles; no introduce un giro a operaciones empresariales para corredurías. Ver `docs/estrategia/alcance-funcional-v1.md`.

| Módulo                           | Contexto responsable                   | Apoyo                                    | Roles                                                             | Agente IA                      | n8n   |
| -------------------------------- | -------------------------------------- | ---------------------------------------- | ----------------------------------------------------------------- | ------------------------------ | ----- |
| M01 Dashboard inteligente        | `dashboard`                            | policies, claims, finance, notifications | Asegurado                                                         | FinancialInsights              | —     |
| M02 Mis seguros y pólizas        | insurance-policies                     | document-management                      | Asegurado                                                         | PolicyReader                   | WF1   |
| M03 SegurIA Intelligence         | insurance-intelligence                 | policies, knowledge                      | Asegurado                                                         | CoverageAI, ExclusionAI        | —     |
| M04 SegurIA Asistente             | insurance-intelligence                 | policies, knowledge                      | Asegurado                                                         | SeguroChat                     | —     |
| M05 Agentes IA (catálogo del asegurado y panel de administración) | insurance-intelligence                 | platform-administration                  | Asegurado, Admin                                        | Los 8                          | —     |
| M06 SegurIA Asistencia           | assistance                             | knowledge, organizations                 | Asegurado                                                         | —                              | —     |
| M07 Reembolsos e indemnizaciones | claims-tracking                        | documents, notifications                 | Asegurado                                                         | ClaimAssistant, DocumentCheck  | WF2   |
| M08 SegurIA Finance              | insurance-finance                      | policies, claims                         | Asegurado                                                         | CostAdvisor, FinancialInsights | —     |
| M09 Gestión documental           | document-management                    | identity-access                          | Asegurado; Gestor (solo institucionales)                          | DocumentCheck                  | WF1   |
| M10 SegurIA Knowledge            | knowledge                              | organizations                            | Asegurado (lectura), Gestor (su organización), Admin (plataforma) | Fuente de citas                | —     |
| M11 Proveedores y contactos      | assistance                             | organizations                            | Asegurado, Gestor, Admin                                          | —                              | —     |
| M12 Notificaciones               | notifications                          | —                                        | Todos                                                             | —                              | WF1–3 |
| M13 Seguridad y privacidad       | identity-access                        | transversal                              | Todos                                                             | —                              | —     |
| M14 SegurIA Business             | organizations                          | policies (agregados), knowledge          | Gestor                                                            | —                              | —     |
| M15 Administración               | platform-administration                | identity, organizations                  | Admin                                                             | Configuración                  | —     |
| M16 Integraciones                | notifications + insurance-intelligence | —                                        | Sistema                                                           | —                              | WF1–3 |

Tipos de seguro: ENUM `policy_type` = `medical`, `auto`, `life`, `travel`, `home`.

---

## 6. Capas y estructura del backend

Arquitectura **híbrida**: carpetas por dominio por fuera, capas del curso (doc 01/03) por dentro.

```
backend/src/
├── config/                 # env.js (Zod), database.js
├── database/               # models.js (registro central + associate), migrations/, seeders/ (sintéticos)
├── middlewares/            # require-auth, require-role (requireRole, requireActiveOrganization, requireOrganizationScope), validate, csrf, rate-limits, error-handler, not-found
├── shared/                 # errors/ · access/ · money/ · privacy/
├── modules/<contexto>/
│   ├── <recurso>.routes.js       ← route
│   ├── <recurso>.controller.js   ← controller (solo HTTP)
│   ├── <recurso>.service.js      ← service (negocio; interfaz pública del módulo)
│   ├── <recurso>.schema.js       ← Zod
│   ├── <entidad>.model.js        ← model (Sequelize)
│   ├── <recurso>.openapi.js      ← documentación OpenAPI del módulo
│   └── <recurso>.service.test.js
├── app.js                  # configura Express (sin listen)
└── index.js                # arranca el servidor
backend/tests/integration/  # Supertest: aislamiento, autorización
```

- **SOLID pragmático:** responsabilidad única por archivo; inversión de dependencias **solo** donde aporta (DeepSeek, Resend, almacenamiento).
- Reglas críticas como **funciones puras** probadas sin base de datos: cálculos financieros, validación de citas, reglas de clasificación.
- `database/models.js` existe porque los modelos viven en módulos distintos pero tienen claves foráneas entre sí.

---

## 7. Convenciones de nombres

| Elemento              | Convención                         | Ejemplo                      |
| --------------------- | ---------------------------------- | ---------------------------- |
| Idioma del código     | Inglés                             | `ClaimTracking`              |
| Idioma de la interfaz | Español de Costa Rica              | "Mis pólizas"                |
| Carpetas de módulo    | `kebab-case`                       | `claims-tracking/`           |
| Archivos backend      | `recurso.capa.js`                  | `claim-trackings.service.js` |
| Modelos               | `PascalCase` singular              | `PolicyVersion`              |
| Tablas / columnas     | `snake_case` plural / singular     | `policy_versions.policy_id`  |
| Booleanos             | `is_` / `has_`                     | `is_active`                  |
| URLs                  | `/api/` + `kebab-case` plural      | `/api/claim-trackings`       |
| Errores               | `UPPER_SNAKE_CASE`                 | `POLICY_NOT_FOUND`           |
| Componentes / hooks   | `PascalCase.tsx` / `useX.ts`       | `PolicyCard.tsx`             |
| Prompts               | `<agente>.prompt.js` con `version` | `coverage-ai.prompt.js`      |

**Glosario mínimo:** Policy = Póliza · Coverage = Cobertura · Exclusion = Exclusión · Deductible = Deducible · Copay = Copago · Premium = Prima · Claim tracking = Seguimiento de trámite · Reimbursement = Reembolso · Indemnity = Indemnización · Beneficiary = Beneficiario · Insurer = Aseguradora · Terms = Condiciones generales.

---

## 8. Frontend

```
frontend/src/
├── components/ui/          # sistema visual (libro de marca: Ocean Breeze, Manrope, Inter)
├── components/<dominio>/   # policies, claims-tracking, intelligence…
├── pages/public|insured|insurer|admin/   # un portal por rol
├── routes/                 # Routing.tsx, PrivateRoutes.tsx (roles)
├── services/               # api.ts + un service por contexto (único lugar con fetch)
├── types/                  # tipos del contrato de la API (espejo de los Zod del backend)
├── context/  hooks/  styles/  config.ts
```

- Una sola SPA; las guardas de ruta son **UX**, la autorización real está en el backend.
- Access token en memoria; refresh token en cookie `HttpOnly` (nunca `localStorage`).
- Respuestas de IA renderizadas como texto; citas como componentes enlazados.
- Gráficos con Recharts; visualización de PDF con PDF.js.
- Identidad visual: **libro de marca y mockups de Stitch pendientes de incorporar** (`docs/marca/`, `docs/mockups/`). No se inventan pantallas fuera del alcance. Los tokens de `src/styles/tokens.css` (paleta Ocean Breeze, Manrope, Inter) son **provisionales**.
- Configuración: `src/config.ts` es el único archivo que lee `import.meta.env`. Las variables `VITE_*` son **públicas** (quedan en el bundle): nunca contienen secretos.
- Comunicación con el backend: `src/services/api.ts` (fetch nativo, tiempo límite, cancelación, formato `{ error, message, detalles? }`). En desarrollo, el **proxy de Vite** reenvía `/api` a `http://127.0.0.1:3000`; no sustituye la configuración de CORS para staging y producción.
- Portales: `/asegurado`, `/aseguradora` y `/admin` están **bloqueados** por `PrivateRoutes` hasta que exista autenticación.

---

## 9. Modelo de datos

### 9.1 Reglas generales

- IDs **UUID** (`gen_random_uuid()`), ADR 0007. No sustituyen la autorización.
- `created_at` / `updated_at` en todas las tablas.
- Montos: `DECIMAL(12,2)` + `currency` (`CRC` | `USD`), **sin conversión** (ADR 0012).
- 3FN. Valores derivables (monto pendiente, gasto de bolsillo, deducible consumido) **se calculan**, no se guardan.
- **Original vs derivado:** `documents`, `policy_versions` y `product_terms_versions` no se editan. Los datos extraídos por IA (`extracted_clauses`, `policy_beneficiaries`) guardan `extracted_value` y, si el usuario corrige, `corrected_value`, `corrected_by`, `corrected_at`.
- **Inmutable ≠ indeleble:** el dueño puede suprimir sus datos (Ley 8968), mediante el procedimiento de §11.4.

### 9.2 Entidades por contexto

| Contexto                | Tabla                                  | Columnas clave / restricciones                                                                                                                                                                                                                                                                                |
| ----------------------- | -------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| identity-access         | `users`                                | email único, password_hash, full_name, role ENUM(`insured`,`insurer_manager`,`platform_admin`), is_active, deletion_status                                                                                                                                                                                    |
|                         | `auth_sessions`                        | user_id, created_at, last_used_at, idle_expires_at (30 min), absolute_expires_at (7 días), revoked_at, revoked_reason (`logout`,`reuse`,`password_reset`,`expired`,`admin`); es la familia de refresh tokens (ADR 0010, ampliación 2026-12-04)                                                                |
|                         | `refresh_tokens`                       | session_id, token_hash (SHA-256 único), created_at, rotated_at, replaced_by_id (sucesor en la misma sesión, FK diferida); un solo token vigente por sesión                                                                                                                                                    |
|                         | `password_reset_tokens`                | user_id, token_hash (SHA-256 único), expires_at (≤30 min), used_at, invalidated_at; un solo token utilizable por usuario                                                                                                                                                                                      |
|                         | `consents`                             | user_id, consent_type ENUM(`terms`,`privacy`,`ai_processing`), version, granted_at, revoked_at                                                                                                                                                                                                                |
|                         | `audit_logs`                           | actor_user_id, action, resource_type, resource_id, organization_id (sin datos personales)                                                                                                                                                                                                                     |
| organizations           | `organizations`                        | name, legal_id, is_active                                                                                                                                                                                                                                                                                     |
|                         | `organization_memberships`             | user_id **único** (FK RESTRICT), organization_id (FK RESTRICT, índice), created_at, updated_at. Solo gestores (`insurer_manager`) tienen fila; la regla la aplica el service en transacción. Los asegurados no tienen membresía (multiaseguradora). Implementada en la tarea 1.6                              |
|                         | `organization_contacts`                | organization_id, contact_type ENUM(`claims`,`assistance_24_7`,`customer_service`), phone, email, country_code, verified_at                                                                                                                                                                                    |
| insurance-policies      | `insurance_products`                   | organization_id NOT NULL, policy_type, name, product_code, is_active                                                                                                                                                                                                                                          |
|                         | `product_terms_versions`               | insurance_product_id, version_number, document_id (institucional), effective_from, status                                                                                                                                                                                                                     |
|                         | `policies`                             | **owner_user_id NOT NULL**, insurer_organization_id NULL, insurance_product_id NULL, policy_type, policy_number_encrypted, policy_number_hash, start_date, end_date, renewal_date, premium_amount, currency, payment_frequency, notes. **UNIQUE(owner_user_id, insurer_organization_id, policy_number_hash)** |
|                         | `policy_versions`                      | policy_id, version_number, document_id (individual), effective_from, status ENUM(`pending_review`,`active`,`superseded`)                                                                                                                                                                                      |
|                         | `extracted_clauses`                    | product_terms_version_id **o** policy_version_id (CHECK: exactamente uno), clause_type ENUM(`coverage`,`exclusion`,`deductible`,`copay`,`limit`,`requirement`,`waiting_period`), section_ref, page_number, title, extracted_value, corrected_value, amount, currency                                          |
|                         | `policy_beneficiaries`                 | policy_version_id, name_encrypted, relationship, percentage, source_clause_id (solo vida; lectura)                                                                                                                                                                                                            |
| document-management     | `documents`                            | classification ENUM(`institutional_document`,`individual_policy`,`personal_private`), organization_id, owner_user_id, category, storage_key, original_filename, mime_type, size_bytes, sha256, uploaded_by_user_id, status, timestamps                                                                        |
|                         | `document_processing_jobs`             | único (document_id, job_type) — ADR 0022, job_type ENUM(`text_extraction`,`policy_reading`), status ENUM(`queued`,`processing`,`succeeded`,`failed`,`needs_review`), attempts (máx. 3), page_count, character_count, last_error_code, next_retry_at                                                           |
| claims-tracking         | `claim_trackings`                      | user_id, policy_id, claim_type, insurance_type, status, event_date, submitted_at, next_deadline, amount_requested, amount_approved, amount_received, currency, external_reference. CHECK: recibido ≤ aprobado ≤ solicitado.                                                                                   |
|                         | `claim_tracking_steps`                 | claim_tracking_id, actor_user_id, from_status, to_status, note, occurred_at; historial de cambios                                                                                                                                                                                                             |
|                         | `claim_requirements`                   | claim_tracking_id, source_clause_id, title, description, is_fulfilled, fulfilled_at                                                                                                                                                                                                                           |
|                         | `claim_receipts`                       | claim_tracking_id, amount, currency, received_on, reference, recorded_by_user_id; fuente única de abonos recibidos                                                                                                                                                                                            |
|                         | `claim_tracking_documents`             | claim_tracking_id, document_id, attached_by_user_id; solo documentos `personal_private` del titular                                                                                                                                                                                                           |
| insurance-finance       | `personal_expenses`                    | user_id, policy_id NULL, claim_tracking_id NULL, expense_type ENUM(`premium`,`deductible`,`copay`,`out_of_pocket`,`other`), amount DECIMAL(12,2), currency CRC/USD, incurred_on                                                                                                                               |
| insurance-intelligence  | `ai_interactions`                      | user_id, agent ENUM(8), prompt_version, status ENUM(`answered`,`insufficient_info`,`blocked_by_validator`,`provider_error`), input_tokens, output_tokens                                                                                                                                                      |
|                         | `ai_citations`                         | ai_interaction_id, extracted_clause_id NULL, knowledge_article_id NULL (CHECK: exactamente uno), quoted_fragment                                                                                                                                                                                              |
|                         | `chat_conversations` / `chat_messages` | user_id / conversation_id, role, content_encrypted                                                                                                                                                                                                                                                            |
| knowledge               | `knowledge_sources`                    | name, publisher, url, scope, organization_id, verified_at, verified_by                                                                                                                                                                                                                                        |
|                         | `knowledge_articles`                   | article_type ENUM(`article`,`guide`,`procedure`), visibility ENUM(`platform`,`organization_public`,`organization_restricted`), organization_id, insurance_product_id NULL, policy_type NULL, source_id NOT NULL, verified_at NOT NULL al publicar, status ENUM(`draft`,`published`,`archived`)                |
| assistance              | `assistance_providers`                 | organization_id, data_origin (`institutional`/`synthetic`), category, services, visibility, status, source_name/url/updated_at, verified_at/by, effective_from/until; CHECK de vigencia y origen                                                                                                              |
|                         | `assistance_contacts`                  | provider_id + organization_id + data_origin (FK compuesta), contacto, fuente y fecha de actualización, verified_at/by, is_active; CHECK de medio de contacto                                                                                                                                                  |
| notifications           | `notifications`                        | user_id, channel ENUM(`in_app`,`email`), type, title, body, **dedupe_key único**, sent_at, read_at                                                                                                                                                                                                            |
|                         | `notification_preferences`             | user_id, type, email_enabled                                                                                                                                                                                                                                                                                  |
| platform-administration | `platform_settings`                    | setting_key único, value JSONB, updated_by. **Nunca secretos**                                                                                                                                                                                                                                                |

La migración `20261209000008-create-assistance-directory.js` añade solo
`assistance_providers` y `assistance_contacts`. Las rutas de gestión siempre
derivan la organización de la membresía del gestor; el cliente no puede elegirla.
La marca de verificación registra la confirmación del gestor y la fuente/fecha,
no certifica una verificación independiente de SegurIA. La referencia de emergencia
911 para Costa Rica se presenta como orientación fija; no se persiste en una tabla
de contactos de emergencia. No se implementa un directorio personal de terceros.

**Clasificación documental (CHECK):**
`institutional_document` → `organization_id` NOT NULL, `owner_user_id` NULL ·
`individual_policy` y `personal_private` → `owner_user_id` NOT NULL, `organization_id` NULL.

**Gastos sin duplicar:** cada fila de `personal_expenses` tiene **un solo** `expense_type`. Finance suma por tipo; la prima declarada en `policies.premium_amount` es un **dato contractual de referencia**, no un gasto: solo cuentan como gasto los pagos registrados en `personal_expenses`.

### 9.3 Reglas de eliminación

| Relación                                                                     | Regla                                   |
| ---------------------------------------------------------------------------- | --------------------------------------- |
| `documents` ← `policy_versions`, `product_terms_versions`                    | RESTRICT                                |
| `policies` → `policy_versions` → `extracted_clauses`, `policy_beneficiaries` | CASCADE                                 |
| `claim_trackings` → `steps`, `requirements`                                  | CASCADE                                 |
| `insurance_products` ← `policies.insurance_product_id`                       | SET NULL                                |
| `organizations` ← datos institucionales                                      | RESTRICT (se desactiva con `is_active`) |
| Cuenta o documento de usuario                                                | Procedimiento de §11.4                  |

### 9.4 DER

> **Preliminar e histórico.** El diagrama completo y vigente, con el diccionario de datos, está en
> [22-modelo-de-datos.md](22-modelo-de-datos.md).

```mermaid
erDiagram
  ORGANIZATIONS ||--o{ INSURANCE_PRODUCTS : administra
  INSURANCE_PRODUCTS ||--o{ PRODUCT_TERMS_VERSIONS : "condiciones generales"
  PRODUCT_TERMS_VERSIONS }o--|| DOCUMENTS : "institutional_document"
  USERS ||--o{ POLICIES : "posee (un dueño)"
  ORGANIZATIONS |o--o{ POLICIES : "emisora (opcional)"
  INSURANCE_PRODUCTS |o--o{ POLICIES : "producto (opcional)"
  POLICIES ||--|{ POLICY_VERSIONS : versiona
  POLICY_VERSIONS }o--|| DOCUMENTS : "individual_policy"
  PRODUCT_TERMS_VERSIONS |o--o{ EXTRACTED_CLAUSES : "origen A (0..1)"
  POLICY_VERSIONS |o--o{ EXTRACTED_CLAUSES : "origen B (0..1)"
  POLICY_VERSIONS ||--o{ POLICY_BENEFICIARIES : declara
  EXTRACTED_CLAUSES |o--o{ POLICY_BENEFICIARIES : fundamenta
  DOCUMENTS ||--o{ DOCUMENT_PROCESSING_JOBS : procesa
  POLICIES ||--o{ CLAIM_TRACKINGS : origina
  CLAIM_TRACKINGS ||--o{ CLAIM_TRACKING_STEPS : avanza
  CLAIM_TRACKINGS ||--o{ CLAIM_REQUIREMENTS : exige
  EXTRACTED_CLAUSES |o--o{ CLAIM_REQUIREMENTS : fundamenta
  CLAIM_TRACKINGS }o--o{ DOCUMENTS : "personal_private"
  USERS ||--o{ PERSONAL_EXPENSES : registra
  POLICIES |o--o{ PERSONAL_EXPENSES : "relacionada (opcional)"
  CLAIM_TRACKINGS |o--o{ PERSONAL_EXPENSES : "relacionado (opcional)"
  USERS ||--o{ AI_INTERACTIONS : consulta
  AI_INTERACTIONS ||--o{ AI_CITATIONS : cita
  EXTRACTED_CLAUSES |o--o{ AI_CITATIONS : "fuente A (0..1)"
  KNOWLEDGE_ARTICLES |o--o{ AI_CITATIONS : "fuente B (0..1)"
  KNOWLEDGE_SOURCES ||--o{ KNOWLEDGE_ARTICLES : respalda
  ORGANIZATIONS |o--o{ KNOWLEDGE_ARTICLES : "alcance org (opcional)"
  ORGANIZATIONS ||--o{ ORGANIZATION_CONTACTS : publica
  ORGANIZATIONS }o--o{ PROVIDERS : "red de"
  USERS ||--o{ PERSONAL_CONTACTS : guarda
  USERS ||--o{ NOTIFICATIONS : recibe
```

"Origen A / B" y "fuente A / B": cada fila tiene **exactamente una** de las dos (CHECK en la base de datos).

---

## 10. Inteligencia artificial

### 10.1 Principios

- Agente = definición ejecutada por el **motor compartido**, activada por un **evento de negocio** (o por el mensaje del titular, en el Asistente; ADR 0034, aceptado el 2026-12-09 por autorización expresa de la responsable, `28-motor-interno-de-agentes.md`): el modelo elige herramientas de solo lectura en un ciclo acotado, con memoria (ADR 0032, `23-motor-de-agentes.md`). La ejecución de los eventos es posterior a la respuesta, persistente (`agent_events`, `agent_jobs`), acotada y recuperable (reconciliador y arrendamiento con fencing). No hay demonios, temporizadores propios ni procesos autónomos sin evento.
- `deepseek.service.js` es la **única** puerta a DeepSeek (`LLM_PROVIDER` como configuración, sin otros proveedores).
- Instrucciones versionadas y salidas validadas con Zod.
- El texto de los PDF es **dato, nunca instrucción**.
- Selección de contexto simple: pólizas del usuario + tipo de cláusula + búsqueda de texto completo nativa de PostgreSQL. **Sin embeddings, bases vectoriales, RAG avanzado, MCP ni agentes que permanezcan en ejecución.** La memoria persistente del ADR 0032 no implica ejecución permanente.

### 10.2 Los ocho agentes

| Agente            | Disparador               | Entrada                                                                   | Límite                                                     |
| ----------------- | ------------------------ | ------------------------------------------------------------------------- | ---------------------------------------------------------- |
| PolicyReader      | Póliza o versión incorporada (evento interno) | Texto extraído del PDF                                                    | Resultado en `needs_review` hasta confirmación del usuario |
| CoverageAI        | Análisis confirmado      | Cláusulas de cobertura autorizadas                                        | No garantiza coberturas                                    |
| ExclusionAI       | Análisis confirmado      | Exclusiones autorizadas                                                   | No decide                                                  |
| CostAdvisor       | Estimación solicitada    | **Resultado de `insurance-finance`**                                      | No calcula                                                 |
| ClaimAssistant    | Tras DocumentCheck (trámite) | Cláusulas/requisitos confirmados y fuentes verificadas; citas comprobadas | No decide elegibilidad ni aprueba reclamos                 |
| DocumentCheck     | Trámite creado, documento asociado o estado cambiado | **Metadatos** (categoría, fecha), no contenido médico                     | Orienta; no aprueba documentos ni trámites                 |
| FinancialInsights | Análisis financiero solicitado | Agregados deterministas por moneda y periodo                              | No calcula ni suma monedas distintas                       |
| SeguroChat        | Mensaje del titular      | Cláusulas + Knowledge autorizados                                         | No asesora ni vende                                        |

### 10.3 Flujo común

1. Validar entrada (Zod), autenticación, rate limit y consentimiento `ai_processing`.
2. El motor ofrece herramientas que alcanzan **solo** las fuentes que el `AccessContext` puede leer; el modelo decide cuáles consultar.
3. Minimizar: sin nombres, cédulas ni números de póliza.
4. `deepseek.service` pide una decisión (llamada a función); se repite hasta finalizar o llegar a un límite.
5. Validar la salida con Zod.
6. Validar citas: **existencia · autorización · versión · correspondencia** del fragmento con la evidencia.
7. Bloquear lenguaje de aprobación, garantía o diagnóstico; descartar cifras no provenientes de finance.
8. Guardar `ai_interactions` / `ai_citations`, la traza `agent_runs` y, si procede, `agent_memories`; responder o devolver "información insuficiente".

> Zod y la validación de citas **reducen el riesgo** de respuestas mal formadas o sin respaldo. **No garantizan** interpretaciones correctas. Por eso se muestran las citas, se diferencian hechos de estimaciones y existe la respuesta de información insuficiente.

---

## 11. Seguridad, privacidad y aislamiento

### 11.1 Matriz de permisos

| Recurso                                                            | Asegurado                    | Gestor                                       | Admin técnico                     |
| ------------------------------------------------------------------ | ---------------------------- | -------------------------------------------- | --------------------------------- |
| Pólizas individuales, versiones, cláusulas privadas, beneficiarios | ✅ propias                   | ❌                                           | ❌ contenido                      |
| `personal_private` (médicos, financieros)                          | ✅ propios                   | ❌                                           | ❌                                |
| Conversaciones, interacciones y citas de IA                        | ✅ propias                   | ❌                                           | ❌ contenido / ✅ métricas de uso |
| Documentos institucionales y condiciones generales                 | ✅ lectura de publicados     | ✅ administra los de su organización         | ✅ metadatos                      |
| Catálogo de productos                                              | ✅ lectura                   | ✅ su organización                           | ✅                                |
| Knowledge                                                          | ✅ según visibilidad (§11.3) | ✅ contenido de su organización              | ✅ contenido de plataforma        |
| Estadísticas Business                                              | —                            | ✅ agregadas de su organización (umbral ≥ 5) | ✅                                |
| Usuarios, organizaciones, configuración                            | —                            | —                                            | ✅                                |

No existe ningún endpoint de acceso del administrador a contenido privado. Un acceso excepcional requeriría un ADR propio con auditoría.

### 11.2 Seis puntos de control

| Punto          | Mecanismo                                                                                               |
| -------------- | ------------------------------------------------------------------------------------------------------- |
| Consulta       | Filtro por `owner_user_id` / `organization_id` y `classification` en el propio `where`                  |
| Service        | `AccessContext` obligatorio en todo service que lee datos                                               |
| Endpoint       | `require-auth` + `require-role`; recurso ajeno → `404`                                                  |
| Descarga       | Solo `documents.service.download(ctx, id)`                                                              |
| Almacenamiento | Prefijos `institutional/{orgId}/` y `users/{userId}/…`, privado, fuera de carpetas públicas y de GitHub |
| Contexto de IA | `context-builder` solo con fuentes autorizadas                                                          |

### 11.3 Visibilidad de Knowledge

| Nivel                     | Quién lo administra        | Quién lo ve                                                            |
| ------------------------- | -------------------------- | ---------------------------------------------------------------------- |
| `platform`                | Admin                      | Todo asegurado autenticado                                             |
| `organization_public`     | Gestor de esa organización | Todo asegurado autenticado                                             |
| `organization_restricted` | Gestor de esa organización | Solo asegurados con una póliza vinculada a esa organización o producto |

Toda publicación requiere fuente, `verified_at` y visibilidad definida. Sin venta, cotización ni intermediación.

### 11.4 Eliminación de cuentas y documentos

Un archivo externo no se recupera con un `ROLLBACK` de PostgreSQL. Procedimiento **en dos fases, idempotente y reanudable**:

1. **Marcar:** en una transacción, `deletion_status = 'pending_deletion'`. Desde ese momento el recurso deja de ser visible y utilizable.
2. **Borrar archivos:** eliminar cada objeto del almacenamiento. Si ya no existe, se considera éxito (idempotencia).
3. **Borrar filas:** en una transacción, eliminar o anonimizar las filas y marcar `deleted`.
4. Si un paso falla, el estado queda en `pending_deletion` y un reintento continúa desde donde quedó.

### 11.5 Controles generales

- bcrypt 12; JWT de acceso de 15 minutos (HS256, `iss`, `aud`); refresh de 7 días rotativo, hasheado, revocable, en cookie `HttpOnly` + `Secure` + `SameSite`.
- CSRF en endpoints que usan cookie (`/auth/refresh`, `/auth/logout`) con una **librería mantenida y probada** (por seleccionar y aprobar) más verificación de `Origin`.
- helmet, CORS con lista explícita, rate limit (global, login, IA), límite de tamaño de body.
- Archivos: validación de MIME y tamaño, SHA-256, originales inmutables.
- Cifrado AES-256-GCM: número de póliza, beneficiarios, mensajes de chat. Búsqueda por número mediante **hash con clave (HMAC)**, nunca por texto plano.
- Logs redactados; nunca contraseñas, tokens, documentos ni contenido médico.
- Usuario de base de datos con permisos mínimos y otro para migraciones.
- Ley 8968: consentimiento, exportación, rectificación, supresión.
- **Solo datos sintéticos** en desarrollo, pruebas y demostraciones.

---

## 12. Integraciones

| Integración | Responsable en el código                     | Regla                                                                                                   |
| ----------- | -------------------------------------------- | ------------------------------------------------------------------------------------------------------- |
| DeepSeek    | `insurance-intelligence/deepseek.service.js` | Único punto; minimización; términos de tratamiento por verificar antes de datos reales (ADR 0001, 0003) |
| Resend      | `notifications/notifications.service.js`     | **Único emisor de correo.** n8n nunca llama a Resend directamente                                       |
| n8n         | `automation/n8n-workflows/`                  | Solo dispara endpoints firmados; sin lógica de negocio ni acceso a la base de datos (ADR 0011)          |

**Workflows oficiales:**

1. **Procesamiento de pólizas y notificación:** el titular inicia PolicyReader con su sesión y consentimiento → n8n llama periódicamente al endpoint → el backend avisa de las lecturas terminadas (ADR 0025: n8n no inicia la lectura; desviación aprobada frente al anteproyecto).
2. **Recordatorios de trámites:** cron → n8n llama al endpoint → el backend selecciona plazos próximos y envía (con `dedupe_key`).
3. **Recordatorios de renovación:** cron → n8n llama al endpoint → el backend selecciona pólizas próximas a vencer y envía (con `dedupe_key`).

---

## 13. Asistencia

- Costa Rica: el **911** se muestra primero ante una emergencia.
- Viaje: el usuario elige el país → números de emergencia **verificados** (fuente y fecha) → contactos de asistencia de su póliza. Si no hay dato verificado, se indica.
- Procedimientos por tipo de seguro: `knowledge_articles` con `article_type = procedure`.
- SegurIA orienta; no coordina servicios ni diagnostica. No se inventan números ni proveedores.

---

## 14. Exclusiones explícitas

## 15. Calidad y pruebas

La calidad transversal se valida con Jest, Supertest, React Testing Library,
Babel 7, ESLint 9 y Prettier. Las pruebas unitarias no usan PostgreSQL ni
credenciales privadas; las pruebas de integración se ejecutan en serie y usan
exclusivamente `seguria_test`. Los umbrales de cobertura son 80% para
statements, branches, functions y lines (ADR 0016).

Fuera del alcance actual: los 12 temas complementarios de investigación de FWD, MCP, RAG avanzado, embeddings, bases vectoriales, agentes persistentes, modelos locales, voz en tiempo real, WhatsApp, múltiples proveedores de IA, OCR (reservado para una versión futura por ADR 0013), pagos, venta, cotización, emisión, intermediación, integraciones reales con aseguradoras y microservicios. La visión de alcance se resume en `docs/estrategia/alcance-funcional-v1.md`.

# Alineación de privacidad y tratamiento de datos

La plataforma aplica privacidad y seguridad por diseño y por defecto. En
desarrollo, pruebas, CI y demostraciones académicas solo se usan datos
sintéticos. El tratamiento de datos reales queda condicionado a validaciones
jurídicas, técnicas, contractuales y operativas verificables, conforme al ADR
0017 y a los documentos preliminares de `docs/legal/`.

El Centro de Privacidad vive dentro de M13 (`identity-access`); no crea un
módulo 17. Desde las tareas 1.4 y 1.7 están implementadas `legal_documents`,
`legal_document_versions`, `user_consents` (append-only: una revocación es un
evento nuevo) y `privacy_requests` (tipo, estado y fechas; sin texto libre).
Su alcance jurídico sigue pendiente de validación.

### 11.4 AccessContext (tarea 1.7)

`src/shared/access/access-context.js` construye un contexto inmutable
`{ userId, sessionId, role, organizationId }` **solo** a partir de `req.auth`
(que `requireAuth` lee de la base); no añade consultas. Expone
`authorize(ctx, action, resource)` con denegación por defecto,
`assertAccess` (`404` ante lo ajeno), `ownerScope`/`organizationScope`
para el `where` de las consultas y `canPublishAggregate` (umbral ≥ 5). Los
recursos privados (`individual_policy`, `personal_private`) solo los ve su
asegurado dueño; `platform_admin` solo obtiene metadatos institucionales y
nunca es un permiso universal de lectura. Los services futuros deben recibirlo
como primer argumento.

Las entidades de IA y Knowledge implementadas en las fases 3 y 4 se detallan en `21-contratos-agentes-y-datos-ia.md` (ADR 0022).
