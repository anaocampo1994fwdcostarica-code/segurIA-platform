# Cierre de persistencia, control de consumo y calidad funcional (2026-12-09)

Rama `Ana`, sin commit. Entorno local con datos sintéticos y proveedor de IA **simulado**. No se activó Resend ni workflows, no se tocó Supabase y no se desplegó.

## Consumo de IA

- Control: `AI_REAL_EXECUTION=off|manual|automatic` (por defecto `off`), libro compartido y pendientes visibles (ADR 0035).
- Gasto verificado (`npm run ai:spend`): manual 0,032166 (54 intentos), desarrollo 0, pruebas 0, libro de evaluación 0,046202; **total 0,078368 de 0,10; quedan USD 0,021632**. Incluye los 0,003162 accidentales. No cambió durante este trabajo.
- Incidente: al escribir una prueba nueva, el espía de `fetch` se restauró entre casos y salieron **tres peticiones a DeepSeek con una clave sintética inválida** y texto de un PDF sintético. Rechazadas, sin consumo. Desde entonces `tests/setup/block-provider.js` impide cualquier contacto desde las pruebas.
- Corregido además: la prueba de presupuesto borraba `ai_provider_attempts` en `seguria_test` y la evaluación real reiniciaba `ai_budget`.

## Datos por módulo (PostgreSQL)

| Módulo | Tablas principales |
|---|---|
| M01 Resumen | compone pólizas, documentos, trámites, gastos y notificaciones |
| M02 Pólizas | policies, policy_versions, insurance_products, documents |
| M03 Inteligencia | extracted_clauses, agent_results, ai_citations |
| M04 Asistente | chat_conversations, chat_messages, ai_interactions, agent_memories |
| M05 Motor de agentes | agent_runs, agent_jobs, agent_events, ai_budget, ai_quota_usage |
| M06 Asistencia | knowledge_articles, assistance_providers, assistance_contacts |
| M07 Trámites | claim_trackings y sus tablas de pasos, requisitos, documentos y abonos |
| M08 Finanzas | personal_expenses, claim_receipts |
| M09 Documentos | documents, document_processing_jobs (PDF en almacenamiento privado) |
| M10 Conocimiento | knowledge_sources, knowledge_articles |
| M11 Proveedores | assistance_providers, assistance_contacts, catalog_items |
| M12 Notificaciones | notifications, notification_preferences |
| M13 Seguridad y privacidad | users, sesiones y tokens, documentos legales, consentimientos, privacy_requests |
| M14 Business | organizations, membresías, insurance_products, product_terms_versions, catalog_items |
| M15 Administración | users, roles, user_roles, organizations, audit_logs, catalog_items |
| M16 Integraciones | automation_runs, integration_logs |

No se hallaron registros, cifras ni respuestas inventadas en pantallas, ni datos de negocio en `localStorage` o JSON. Se corrigió: teléfono comercial, preguntas frecuentes y provincias escritos en código; pantallas que mostraban «Aún no hay…» al fallar la API.

## Excepciones técnicas

Tipo de seguro, tipo y estado de trámite, tipo de gasto, moneda, frecuencia de pago y categoría de acceso documental siguen como `CHECK`/enum porque tienen lógica asociada. El 911 se conserva como respaldo de seguridad. Prompts, validaciones, rutas, etiquetas y colores permanecen en código.

## Identificadores de correlación

Se genera uno por petición HTTP. En `seguria_manual`, los 5 grupos repetidos de auditoría y los 18 de integraciones pertenecen a un solo actor y abarcan menos de 60 s. Son legítimos; no se cambió.

## Migraciones y respaldos

`20261218000001` (motivo `AWAITING_AUTHORIZATION`) y `20261218000002` (`catalog_items` y `insurance_products.category_item_id`). Reversión y reaplicación probadas en `seguria_test`; aplicadas en `seguria_manual` y `seguria_dev` tras los respaldos cifrados `20261209204121-protegido` y `20261209204122-dev-pre-migration-protegido`.

## Validación

- Backend: 1404 unitarias (cobertura sobre los umbrales); integración 30 suites y 252 pruebas (una suite falló por suspensión del equipo y pasó al repetirla); evaluaciones simuladas 64/64 y 6/6.
- Frontend: 63 suites y 586 pruebas; typecheck, ESLint, Prettier y build.
- `git diff --check` sin errores. Prettier del backend solo señala el registro local `evals/.gasto-real.json`, no versionado.
- Navegador (Chrome automatizado, cinco cuentas): reanálisis confirmado (10 cláusulas anteriores conservadas como reemplazadas, 0 citas huérfanas), PDF con SHA-256 igual al de la base, producto, categoría, condiciones y proveedor creados y editados, aislamiento entre aseguradoras (404/403 por API), error de API con reintento, cierre de sesión, recarga, reinicio, móvil, tema oscuro, HU-33 y catálogo público reflejado en la portada. Capturas en `%LOCALAPPDATA%\SegurIA\evidencias\2026-12-09-persistencia-y-consumo`.

## Pendiente

- IA real sin validar para la orquestación (requiere autorización y presupuesto).
- El libro compartido cubre un solo equipo; la base central está solo propuesta (ADR 0035).
- Tipos de documento y de trámite, categorías de gasto, métodos de pago, cantones y distritos: administrables, sin pantalla consumidora. Falta fuente oficial territorial.
- Supabase de demostración sin migrar. `verify-demo-supabase.sql` ampliado, no ejecutado.
- ADR 0035 y 0036 en estado Propuesto. Falta la revisión visual de la responsable.
- Quedan en `seguria_manual` registros sintéticos del recorrido (producto, proveedor, categoría y pregunta desactivados; una póliza vinculada a Aseguradora Altura y dos seguimientos).
