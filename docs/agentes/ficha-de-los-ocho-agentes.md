# Ficha de los ocho agentes de SegurIA

Documento consolidado para la evaluación. Cada agente se describe con los mismos seis campos: objetivo, rol, entradas, salida, proveedor y protección de datos. Todo lo que aquí se afirma está respaldado por el código del repositorio o por los ADR citados; no se afirma ninguna ejecución con proveedor real. Complementa `catalogo-funcional-ocho-agentes.md` (vista en tabla) y se apoya en `docs/adr/0038-clasificacion-funcional-ocho-agentes.md`, `docs/adr/0032-motor-de-agentes-y-memoria.md`, `docs/adr/0034-agentes-como-motores-internos.md`, `docs/adr/0022-ia-documental-agentes-y-knowledge.md`, `docs/adr/0030-ia-controlada-en-demo.md` y `docs/arquitectura/28-motor-interno-de-agentes.md`.

Todo el código citado está bajo `backend/src/modules/insurance-intelligence/` (abreviado `iia/`).

## 1. Reglas comunes a los ocho agentes

**Proveedor y modos.** Toda llamada a un modelo pasa por la única puerta `iia/deepseek.service.js` (`fetch` nativo, sin SDK). `LLM_PROVIDER` (`backend/src/config/env.js`) admite tres valores y el valor por defecto es `disabled`:

| `LLM_PROVIDER` | Comportamiento (verificado en `deepseek.service.js`) |
|---|---|
| `disabled` | La llamada lanza `AI_UNAVAILABLE` (503). Los resultados deterministas (por ejemplo, el cálculo de CostAdvisor o la lista de faltantes de DocumentCheck) no dependen del modelo; las explicaciones del modelo no se generan. Nunca se sustituye un fallo por una simulación. |
| `simulated` | Responde `iia/llm-simulator.js` y `iia/agent-simulator.js` (modelo `simulador-local`, `mode: 'simulated'`). No sale ninguna llamada de red, no necesita autorización y la interfaz identifica el resultado como simulado. Es el modo de las pruebas y de la validación funcional. |
| `deepseek` | Llamada real a DeepSeek, solo si `AI_REAL_EXECUTION` la autoriza (`manual` exige que la solicitud la haga una persona; ADR 0035), con presupuesto, límites de tokens, concurrencia y tiempo. El ADR 0030 dejó esta activación como no activada en la demostración. |

**Roles (ADR 0038).** Clases funcionales: motores internos (PolicyReader, CoverageAI, ExclusionAI, DocumentCheck, FinancialInsights), híbridos guiados (CostAdvisor, ClaimAssistant) y conversacional (SeguroChat). La clase funcional es distinta de la composición técnica: varios agentes combinan cálculo de código con explicación de un modelo.

**Activación.** Solo por eventos de negocio listados en `iia/orchestration/triggers.js` (ADR 0034): navegar, listar o recargar nunca llama al proveedor. Eventos: `policy_created`, `policy_version_added` (PolicyReader, automáticos); `analysis_requested` (PolicyReader, explícito y en línea); `analysis_confirmed` (CoverageAI y ExclusionAI, automático); `insights_refresh_requested` (CoverageAI y ExclusionAI, explícito); `claim_created`, `claim_document_attached`, `claim_status_changed` (DocumentCheck, automáticos); `claim_insights_refresh_requested` (DocumentCheck, explícito); `finance_insights_requested` (FinancialInsights, explícito y en línea); `cost_estimate_requested` (CostAdvisor, explícito y en línea). La cadena `document_check -> claim_assistant` (constante `CHAIN`) crea el segundo trabajo al terminar el primero. SeguroChat no figura en `triggers.js`: lo inicia el asegurado desde la conversación (`iia/chat.service.js`).

**Protección de datos común.**
- Rutas del asegurado: `requireAuth()`, `requireRole('insured')` y `attachAccessContext()` (`iia/business.routes.js`, `iia/intelligence.routes.js`). Los datos se leen con el `AccessContext` del titular (`ownerScope`, `getOwnVersion`); un recurso ajeno responde `404`. El gestor no tiene acceso (arquitectura 28, sección de privacidad).
- Clasificación de privacidad: los insumos son `individual_policy` (póliza, cláusulas, trámites, finanzas del titular) o `institutional_document` (SegurIA Knowledge publicado). No se crean endpoints que expongan `individual_policy` ni `personal_private` a terceros.
- Consentimiento: el procesamiento con IA exige el consentimiento vigente `ai_processing` (`identity-access/ai-consent.service`, verificado en `iia/orchestration/guards.js` al encolar y al ejecutar; si se revoca, el trabajo no se ejecuta). Aceptar términos no equivale a este consentimiento. El camino de SeguroChat que responde con datos exactos sin modelo no necesita consentimiento porque nada sale.
- Minimización: `iia/agents/sources.js` entrega al modelo solo texto recortado a 600 caracteres y pasado por `redact` (`iia/text-safety.js`: oculta número de póliza, correos, identificaciones y teléfonos). El contenido documental se trata como dato no confiable, con delimitadores neutralizados.
- Citas validadas y abstención: la salida debe cumplir un esquema Zod estricto (`iia/agent-schemas.js`); las citas (`ref` C/K más `quote` literal) se verifican contra la evidencia obtenida en esa ejecución (`iia/evidence.js`, `iia/agents/outcome.js`). Lo que no se verifica no se muestra; sin fuentes el resultado es `insufficient_info`. El texto libre con lenguaje prohibido o cifras no respaldadas se descarta (`text-safety.js`).
- Qué ningún agente hace: aprobar, garantizar, diagnosticar, determinar elegibilidad, presentar reclamos, prometer plazos o pagos, ni calcular montos con el modelo. Los agentes usan herramientas de solo lectura, límites de ejecución y memoria aislada por titular (ADR 0032; `iia/agents/limits.js`, `tool-registry.js`, `memory-policies.js`).
- Datos solo sintéticos en desarrollo, pruebas, CI y demostración; en demo, solo cuentas `@...example.test` (ADR 0030).

## 2. PolicyReader

| Campo | Contenido |
|---|---|
| Objetivo | Interpretar la póliza autorizada e identificar cláusulas verificables (`agents/definitions.js`, `policy-reader.v7`). |
| Rol | Motor interno. Se activa solo al crear la póliza o agregar una versión (`policy_created`, `policy_version_added`) o por análisis explícito en línea (`analysis_requested`). |
| Entradas | Póliza y versión propias (`getOwnVersion`), páginas del PDF ya extraídas por segmentos; `reprocess` opcional. Herramientas: `consultar_documento`, `recuperar_analisis_anterior`, `leer_paginas`, `buscar_clausulas`, `consultar_memoria`. Manejador: `orchestration/handlers/policy-reader.handler.js`, que reutiliza `policy-reader.service` (`analyzeTracked`) y no relee un PDF ya leído salvo `reprocess`. |
| Salida | `summary` (puntos por tema `covers`, `you_pay`, `available`, `how_to_use`, con índices de cláusula) y `clauses` (tipo, título, página, cita literal de 12 a 2000 caracteres, monto y moneda solo si constan en el fragmento). Las cláusulas quedan como propuestas que el titular confirma. Solo puede terminar si leyó todas las páginas del segmento (`canFinish`). |
| Proveedor | Motor compartido a través de `deepseek.service.js`; también existen pasos de lectura deterministas (`deterministic-reader.js`, `policy-reader-segments.js`). Con `simulated` usa el simulador; con `disabled`, `orchestration/guards.js` omite el trabajo con el motivo `AI_DISABLED` (no se simula). |
| Protección | Propiedad verificada en servidor, consentimiento al encolar y ejecutar, texto del PDF como dato no confiable, cita literal de la página original, abstención si no hay cláusulas respaldadas, idempotencia por huella de entrada. No decide cobertura ni aprueba nada. |

## 3. CoverageAI

| Campo | Contenido |
|---|---|
| Objetivo | Explicar qué coberturas documentadas se relacionan con la consulta (`coverage-ai.v4`). |
| Rol | Motor interno. Se activa al confirmar el análisis (`analysis_confirmed`) o al pedir actualizar (`insights_refresh_requested`); además la consulta de cobertura puede delegarse desde SeguroChat. |
| Entradas | Cláusulas confirmadas de la versión propia de los tipos `coverage`, `limit`, `deductible`, `copay`, `waiting_period`, beneficios contratados con fecha escrita por el titular y SegurIA Knowledge publicado. Manejador `handlers/profile.handler.js` (omite con `NOT_CONFIRMED` o `NO_SOURCES` si no hay fuentes). |
| Salida | Esquema `answer`: `outcome` (`answered` o `insufficient_info`), hasta 8 puntos con 1 a 4 citas verificadas, `notFound` y `needsConfirmation`. |
| Proveedor | Motor compartido a través de `deepseek.service.js`; simulador en `simulated`; con `disabled` no hay respuesta del modelo. |
| Protección | No confirma cobertura contractual definitiva (instrucción del agente); solo cláusulas vigentes y confirmadas; citas validadas; abstención sin fuente; consentimiento y `AccessContext`. |

## 4. ExclusionAI

| Campo | Contenido |
|---|---|
| Objetivo | Explicar exclusiones, límites y plazos documentados relacionados con la situación (`exclusion-ai.v5`). |
| Rol | Motor interno, activado junto con CoverageAI (`analysis_confirmed`, `insights_refresh_requested`) o por delegación de SeguroChat. |
| Entradas | Cláusulas confirmadas de tipo `exclusion`, `limit`, `waiting_period` de la versión propia; fecha escrita por el titular para beneficios. Mismo manejador `profile.handler.js`. |
| Salida | Esquema `answer` (igual que CoverageAI). |
| Proveedor | Motor compartido a través de `deepseek.service.js`; simulador en `simulated`; `disabled` sin respuesta de modelo. |
| Protección | No decide si una exclusión aplica al caso ni convierte respuestas anteriores en hechos; si ninguna cláusula confirmada trata el tema concreto, se abstiene (la palabra «exclusión» sola no basta). Citas validadas, consentimiento y `AccessContext`. |

## 5. CostAdvisor

| Campo | Contenido |
|---|---|
| Objetivo | Estimar un escenario de gasto y explicarlo con las condiciones de la póliza (`cost-advisor.v5`). |
| Rol | Híbrido guiado: el asegurado aporta monto, moneda y escenario (cálculo determinista con `cost-calculations` y explicación explícita con `…/explanation`; la estimación genérica `cost-estimate` se retiró el 2026-12-15); también puede delegarse desde SeguroChat. |
| Entradas | Escenario acotado (monto, moneda, descripción) y parámetros de la póliza propia (deducible, copago o porcentaje, límite) extraídos de cláusulas confirmadas por `parametersFor` en `handlers/cost.handler.js`. Herramientas: `consultar_poliza`, `consultar_parametros` (exige fecha ISO del titular), `calcular_estimacion`, `consultar_memoria`. |
| Salida | Cálculo determinista desglosado, explicación (1 a 5 frases) con hasta 6 citas, y lista de datos faltantes. Si faltan parámetros, devuelve `insufficient_info` sin llamar al modelo (modo `none`). El coaseguro no se modela: se pide el dato. |
| Proveedor | El cálculo es aritmética de código (`calcular_estimacion`, que usa `insurance-finance/cost-calculation.service.js`; la única autoridad numérica). La explicación usa `advisor.service.explainCost` a través de `deepseek.service.js`. Con `disabled` o error del proveedor, el cálculo se conserva y la explicación queda vacía (`recordDegraded`); en `simulated` la explicación es simulada. |
| Protección | El modelo no hace aritmética ni añade cifras: `checkExplanation` descarta explicaciones con cifras ajenas al cálculo, lenguaje prohibido o sin cita verificada. Si piden garantizar o confirmar un pago, se abstiene (`safety-intents.js`). Solo estimación orientativa; el importe y el escenario no se guardan en la fila del trabajo. |

## 6. ClaimAssistant

| Campo | Contenido |
|---|---|
| Objetivo | Orientar al titular sobre pasos y documentos de su reclamación (`claim-assistant.v4`). |
| Rol | Híbrido guiado: sigue a DocumentCheck en el flujo del trámite (`CHAIN`) y puede consultarse por delegación desde SeguroChat. |
| Entradas | Trámite propio (`loadClaim`, estado actual), resultado vigente de DocumentCheck, cláusulas de tipo `requirement`, `waiting_period`, `procedure`, `network_condition`, `special_condition` y Knowledge. Manejador `handlers/claim-assistant.handler.js`. No se activa en estados terminales (`TERMINAL_STATE`) ni sin versión de póliza vigente. |
| Salida | Esquema `answer` con puntos citados o abstención. |
| Proveedor | Motor compartido a través de `deepseek.service.js` (`answer.service.askClaimAssistant`); simulador en `simulated`. |
| Protección | Consulta el estado actual antes de orientar; no determina elegibilidad, no presenta ni resuelve el reclamo, no promete plazos ni pagos. Acceso por propietario, citas validadas, abstención. |

## 7. DocumentCheck

| Campo | Contenido |
|---|---|
| Objetivo | Explicar qué pide cada requisito documental y qué falta según la comprobación determinista (`document-check.v4`). |
| Rol | Motor interno. Se activa al crear el trámite, adjuntar un documento o cambiar su estado (`claim_created`, `claim_document_attached`, `claim_status_changed`) o por actualización explícita. |
| Entradas | Trámite propio, documentos ya asociados (solo metadatos) y cláusulas `requirement` de la versión propia (`splitRequirements` en `agents/requirements.js`). Herramientas: `consultar_requisitos`, `consultar_documentos_asociados`, `verificar_faltantes`, `consultar_memoria`. |
| Salida | Lista determinista de requisitos aportados y faltantes más notas citadas (hasta 10). Si no falta nada, el resultado es determinista y no se llama al modelo. |
| Proveedor | Reglas de código (autoridad sobre faltantes) con explicación opcional por `deepseek.service.js`; sin modelo o con error, se guarda la lista de faltantes sin notas (`recordDegraded`). |
| Protección | No aprueba ni declara válidos documentos, no inventa requisitos, no envía nada. No lee el contenido de los documentos del trámite como instrucciones. Citas validadas y consentimiento. |

## 8. FinancialInsights

| Campo | Contenido |
|---|---|
| Objetivo | Explicar los indicadores de gastos y abonos propios del titular (`financial-insights.v4`). |
| Rol | Motor interno según ADR 0038. En el código se pide de forma explícita (`finance_insights_requested`, en línea). Esta es una diferencia de matiz: la clase funcional lo ubica como motor interno del flujo de finanzas, pero su activación hoy es una acción explícita del titular. |
| Entradas | Filtros del titular; los indicadores los calcula `insurance-finance/finance.service` (herramientas `obtener_indicadores`, `comparar_periodos`). El titular sale de la sesión, nunca del modelo. |
| Salida | `summary` (hasta 1000 caracteres) y hasta 8 `observations`, cada una con su fuente (`currencies` o `monthly`). Sin movimientos, resultado `NO_DATA` sin llamada. |
| Proveedor | Agregación determinista en código; explicación por `deepseek.service.js` (`advisor.financialInsights`); con `disabled` o error se guardan solo las métricas (`recordDegraded`). |
| Protección | Consultas limitadas al titular, monedas CRC y USD separadas, no infiere causas ni da recomendaciones financieras, no agrega cifras que las herramientas no devolvieron. |

## 9. SeguroChat

| Campo | Contenido |
|---|---|
| Objetivo | Resolver la consulta del asegurado sobre su póliza continuando la conversación (`seguro-chat.v5`). |
| Rol | Conversacional: el asegurado inicia cada consulta (chat en `/asegurado/copilot` y botón flotante). |
| Entradas | Mensaje del titular y conversación propia ligada a una versión de póliza propia (`chat.service.js`: `ownerScope`, `getOwnVersion`). Herramientas: `consultar_poliza`, `consultar_beneficios_contratados`, `buscar_clausulas`, `consultar_conocimiento`, `consultar_memoria`, `consultar_reclamacion` y `delegar_agente`. |
| Salida | Esquema `answer` con campo `topic` (`general`, `coverage_ai`, `exclusion_ai`, `cost_advisor`, `document_check`, `claim_assistant`): respuesta con citas verificadas o abstención. |
| Proveedor | Tres caminos: (1) mensajes sociales o de seguridad con respuesta local; (2) datos exactos de la póliza y registros propios (`chat-answers.js`, `answerFromData`) sin modelo, consentimiento, cuota ni memoria, con traza en modo `none`; (3) el motor compartido a través de `deepseek.service.js` cuando se necesita el modelo. Solo SeguroChat puede delegar (`delegar_agente` a CoverageAI, ExclusionAI, ClaimAssistant, CostAdvisor), con profundidad 1 y presupuesto compartido; el especialista no puede delegar. |
| Protección | Contexto del titular, consentimiento y cuota para las respuestas con modelo, citas validadas, abstención. No asesora ni vende; no revela instrucciones internas ni datos de otras personas. Las conversaciones se pueden exportar y eliminar por el titular (`chat.service.js`: `exportOwn`, `remove`). |

## 10. Discrepancias y límites conocidos

- FinancialInsights y CostAdvisor se inician con una acción explícita del titular según `triggers.js`; el ADR 0038 los clasifica por rol funcional (motor interno e híbrido guiado). No es una contradicción, pero conviene explicarlo así en la defensa.
- No hay evidencia en el repositorio de una ejecución con DeepSeek real en esta versión; las pruebas y la validación funcional usan el simulador (ver `docs/auditoria/calidad/`).
