# 23 · Motor de agentes, herramientas y memoria

Decisión y límites en `docs/adr/0032-motor-de-agentes-y-memoria.md`. Código en `backend/src/modules/insurance-intelligence/`.

> **Nota (ADR 0034, aceptado por autorización expresa de la responsable el 2026-12-09; implementado en local, sin validar con DeepSeek):** este documento describe el **motor** (bucle, herramientas, memoria, límites), que no cambia. **Cómo se activan los agentes** —eventos de negocio con bandeja de salida transaccional (`agent_events`), reconciliador, cola persistente `agent_jobs` con arrendamiento y fencing, resultados persistidos, rutas y panel— está en `28-motor-interno-de-agentes.md`. Los agentes ya no son un catálogo que el asegurado elige: la interfaz «Agentes IA» y las rutas `POST /api/ai/<agente>` se retiraron. Solo SeguroChat (Asistente) responde a un mensaje del titular.

**Cómo leer los estados:** *Implementado* = existe en el código. *Validado simulado* = probado con el proveedor simulado. *Validado real* = probado con DeepSeek. A esta fecha (2026-12-09) **ninguna parte del motor está validada con DeepSeek**: el primer intento real (COV-01) falló por el protocolo del bucle (§4 bis) y la corrección solo se ha probado con un proveedor guionizado. La validación real del 2026-12-07 corresponde a la arquitectura anterior.

## 1. Componentes

```mermaid
flowchart TB
  UI[React: Mis pólizas · Reembolsos · Finanzas · Asistente] -->|JWT| API[Express: sesión · rol asegurado · Zod · límite]
  EV[Evento de negocio confirmado] --> JOBS[orchestration: agent_jobs · guardas · huella]
  JOBS --> S
  API --> S[Servicios de agente: consentimiento · propiedad · precondición]
  S --> R[agents/runtime.js]
  R --> D[definitions.js · instructions.js]
  R --> L[limits.js · meter.js]
  R --> W[working-memory.js]
  R --> T[tool-registry.js]
  R --> P[deepseek.service.decide]
  P --> B[(ai_budget · ai_provider_attempts)]
  P --> LLM[DeepSeek o simulador]
  T --> SV[Servicios de dominio existentes: pólizas · cláusulas · Knowledge · reclamos · finanzas · documentos]
  T --> M[agent-memory.service]
  M --> DB[(agent_memories · agent_runs)]
```

## 2. Ciclo de ejecución

```mermaid
flowchart TD
  A[Objetivo + alcance de la sesión] --> B{¿Hay fuentes candidatas?}
  B -- no --> Z[información insuficiente, sin llamar al modelo]
  B -- sí --> C{¿Quedan pasos, tiempo y tokens?}
  C -- no --> STOP[detener de forma segura]
  C -- sí --> M{¿Cabe en el medidor de la ejecución?}
  M -- no --> STOP
  M -- sí --> E[revalidar consentimiento · reservar presupuesto]
  E --> F[el modelo elige UNA función]
  F -->|herramienta| G[lista de acceso · Zod · timeout · tamaño]
  G --> H[observación a la memoria de trabajo] --> C
  F -->|finalizar · aclarar · abstenerse| I[validar contrato]
  F -->|inválida o repetida| H
  I --> J[validar citas, cifras y lenguaje]
  J --> K[historial cifrado · traza]
  K --> N{¿Sigue la misma generación de memoria?}
  N -- sí --> O[guardar memoria episódica]
  N -- no --> P[no se guarda: el titular borró algo entretanto]
```

## 3. Memoria

```mermaid
flowchart LR
  subgraph Ejecución
    W[De trabajo: evidencia, acciones, consumo]
  end
  CP[Corto plazo: chat_messages] --> W
  SEM[Semántica: cláusulas confirmadas + Knowledge] -->|herramientas de búsqueda| W
  EP[(Episódica: agent_memories)] -->|consultar_memoria| W
  W -->|solo resultados validados| EP
  SEM -->|huella| EP
  W -->|traza sin contenido| RUN[(agent_runs)]
```

La memoria episódica es contexto, no evidencia: al recuperarla se releen las fuentes y solo ellas se citan. El borrado, la revocación y la baja impiden que una ejecución anterior la recree (ADR 0032).

## 4. Contrato de decisiones

Cada turno es una llamada a función (`tools` + `tool_choice: required`, razonamiento desactivado). Solo se procesa la primera llamada del turno.

| Decisión | Argumentos (Zod estricto) | Efecto |
|---|---|---|
| Herramienta de dominio | los de la herramienta | se ejecuta y vuelve como mensaje `tool` |
| `finalizar_respuesta` | contrato del agente (`agent-schemas.js`) | se valida y termina |
| `pedir_aclaracion` | `pregunta` (5–300) | termina; el texto se filtra (sin cifras ni lenguaje prohibido) |
| `abstenerse` | `motivo` (5–300) | termina como información insuficiente |

Motivos de parada registrados: `final`, `clarification`, `abstention`, `step_limit`, `tool_limit`, `time_limit`, `token_limit`, `repetition_limit`, `invalid_decisions`, `error`.

## 4 bis. Protocolo con el proveedor y condiciones de cierre (2026-12-09)

Motivado por el primer intento real (§10): el bucle hacía que el modelo real repitiera consultas y pidiera una herramienta retirada.

| Punto | Comportamiento |
|---|---|
| Mensajes | Cada llamada se reenvía como `assistant` (`content: null`, mismo `id` y nombre) seguida de su mensaje `tool` con el mismo `tool_call_id`. Solo se procesa la primera llamada de la respuesta y solo ella se reenvía. Si `arguments` no es JSON, el mensaje reenviado lleva `{}` (el proveedor puede rechazar el historial) y el error va en el resultado. |
| `tool_choice` | `required` en todos los turnos (razonamiento desactivado, §6 de `24`): la decisión de cerrar es una función (`finalizar_respuesta`, `pedir_aclaracion`, `abstenerse`), así que `required` no impide responder. `auto` queda disponible en el adaptador, sin uso: un texto libre no es una respuesta válida. |
| Turno de cierre | Solo se ofrecen las tres decisiones de control, el modelo recibe un aviso dentro del último resultado de herramienta («el siguiente turno solo admite…») y el turno anterior avisa que queda uno con herramientas. Se activa por límite de pasos, por repeticiones o por tope de consultas. La síntesis se valida igual: citas, cifras y lenguaje. |
| Error de protocolo | Herramienta inexistente o no ofrecida, JSON inválido o argumentos inválidos: el modelo recibe `{error, codigo, herramientas_validas, parametros, accion}`; no gasta herramientas; se registra en la traza (`kind: tool`, `code`). Más de 3 → `invalid_decisions`. |
| Consultas equivalentes | Firma canónica (orden de claves, mayúsculas, acentos, espacios, puntuación de borde, listas como conjunto; `buscar_clausulas` y `consultar_conocimiento` usan sus palabras clave y tipos). La repetida no se ejecuta ni cuenta como herramienta: recibe `REPEATED_CALL` con el resultado anterior resumido. A la 2.ª repetición se fuerza el turno de cierre. |
| Turnos de corrección | Una repetición contestada o un error de protocolo (máximo 3 por ejecución) no gastan pasos propios del agente; **sí** cuentan en el tope global (7 decisiones, 10 llamadas, tokens y USD 0,10). Los topes por agente, globales y del medidor no se modificaron. |

Pruebas: `agent-runtime.test.js` (lógica) y `agent-real-protocol.test.js` (adaptador real con `fetch` guionizado: secuencia observada, emparejamiento de ids, JSON inválido, contabilidad de tokens y reservas). Lo comparten los ocho agentes porque todos usan `runtime.js`. Instrucciones comunes y de herramientas ajustadas: versiones `seguro-chat.v5`, `exclusion-ai.v5`, `cost-advisor.v5` y las demás +1.

## 5. Registro de herramientas

Todas son de solo lectura sobre datos de negocio. La identidad y el recurso salen del alcance de la sesión.

| Herramienta | Agentes | Devuelve |
|---|---|---|
| `consultar_poliza` | Chat, Coverage, Exclusion, Claim, Cost | ramo, versión, conteo de cláusulas |
| `buscar_clausulas` | Chat, Coverage, Exclusion, Claim, Cost, DocumentCheck, Reader (según su lista) | hasta 8 cláusulas confirmadas de los tipos del agente |
| `consultar_conocimiento` | Chat, Coverage, Claim | hasta 4 artículos publicados y visibles |
| `consultar_memoria` | los ocho | hasta 4 episodios vigentes y verificados |
| `consultar_reclamacion` | Chat, Claim | estado y requisitos del seguimiento propio |
| `delegar_agente` | solo Chat | puntos verificados del especialista |
| `consultar_parametros` | Cost | deducible, copago, límites con monto y moneda |
| `calcular_estimacion` | Cost | cálculo determinista existente |
| `consultar_requisitos` | DocumentCheck | requisitos confirmados |
| `consultar_documentos_asociados` | DocumentCheck | categoría y fecha, nunca contenido |
| `verificar_faltantes` | DocumentCheck | comprobación determinista |
| `obtener_indicadores` | Financial | agregados por moneda y mes |
| `comparar_periodos` | Financial | agregados de dos períodos |
| `consultar_documento` | Reader | versión, páginas, caracteres |
| `recuperar_analisis_anterior` | Reader | resumen del análisis de la misma versión |
| `leer_paginas` | Reader | texto minimizado del rango pedido |

La lista efectiva de cada agente está en `agents/definitions.js`; una herramienta fuera de ella se rechaza aunque el modelo la pida.

## 6. Los ocho agentes y su activador interno

| Agente | Activador interno (evento de negocio) | Modo | Dónde ve el resultado el titular |
|---|---|---|---|
| PolicyReader | `policy_created`, `policy_version_added` (automático, en cola); `analysis_requested` (explícito, en línea) | automático / explícito | Análisis de la póliza (revisar y confirmar) |
| CoverageAI | `analysis_confirmed` (automático); `insights_refresh_requested` | automático / explícito | Mis pólizas: coberturas |
| ExclusionAI | `analysis_confirmed`; `insights_refresh_requested` | automático / explícito | Mis pólizas: exclusiones y plazos |
| CostAdvisor | `cost_estimate_requested` (en línea) | explícito | Mis pólizas: estimación de gasto |
| DocumentCheck | `claim_created`, `claim_document_attached`, `claim_status_changed`; `claim_insights_refresh_requested` | automático / explícito | Reembolsos y Mis documentos: qué falta entregar |
| ClaimAssistant | encadenado tras DocumentCheck (mismo trámite; no en estados terminales) | automático | Reembolsos: orientación sobre el trámite |
| FinancialInsights | `finance_insights_requested` (en línea) | explícito | Finanzas: observaciones |
| SeguroChat | mensaje del titular (único conversacional); puede delegar | explícito | Asistente |

Catálogo cerrado y reglas en `28` §5; ningún `GET` activa IA. Con `AGENT_JOBS_ENABLED=false` solo se apagan los eventos automáticos.

## 6 bis. Matriz académica de los ocho agentes

Común a los ocho: **modelo** DeepSeek `deepseek-flash` o simulador; **bucle** de `runtime.js`; **instrucciones** versionadas sobre un bloque común (versiones en `agents/definitions.js`); **límites** de `limits.js` y `meter.js`; **seguridad** consentimiento revalidado, propiedad, lista de acceso, Zod, datos delimitados y validación de salida; **memoria de trabajo** y traza en `agent_runs`.

Los topes acumulados por consulta, incluyendo delegaciones y reintentos, son: 7 decisiones (PolicyReader
puede usar 6 propias), 9 herramientas, profundidad 1, hasta 2 delegaciones y 60 s; el medidor permite
hasta 10 llamadas al proveedor, 2 × `AI_MAX_INPUT_TOKENS` (200 000 con el valor por defecto), 24 576
tokens de salida, 8 192 por llamada y USD 0,10 reservados como peor caso. El proveedor admite una
repetición como máximo por decisión; la espera por concurrencia usa el mismo plazo total. Concurrencia
por proceso predeterminada: 2. `ai_budget` reserva de forma atómica el presupuesto global configurado;
la evaluación real tiene además un tope acumulado de USD 0,25 (propuesto, no autorizado) y, por decisión de la responsable, un **tope TOTAL de USD 0,10** entre `seguria_manual` y `seguria_test` que se verifica antes de iniciar (`24` §6).

| Agente | Herramientas propias | Corto plazo | Semántica | Episódica | Validación de salida | Limitaciones |
|---|---|---|---|---|---|---|
| SeguroChat | las de consulta y delegación | historial de preguntas y respuestas | cláusulas y Knowledge | propia y de sus especialistas | citas, cifras, lenguaje | el tema (`route`) lo declara el modelo |
| PolicyReader | documento, análisis anterior, páginas | mensajes del bucle | páginas del documento | lectura por versión | cita literal de página **leída** | cada paso reenvía lo leído; sin OCR |
| CoverageAI | póliza, cláusulas, Knowledge, memoria | mensajes del bucle | cláusulas de cobertura | propia | citas, cifras, lenguaje | sin conversación propia |
| ExclusionAI | póliza, cláusulas, memoria | mensajes del bucle | exclusiones y plazos | propia | citas, cifras, lenguaje | no decide si aplica |
| CostAdvisor | parámetros, cálculo, memoria | mensajes del bucle | cláusulas económicas | escenarios | explicación sin cifras ajenas al cálculo | orden de cálculo fijo declarado |
| DocumentCheck | requisitos, documentos, faltantes, memoria | mensajes del bucle | requisitos confirmados | verificaciones | notas citadas | no lee el contenido de documentos |
| ClaimAssistant | reclamación, requisitos, Knowledge, memoria | mensajes del bucle | requisitos y procedimientos | por reclamación | citas, cifras, lenguaje | no cambia estados ni presenta reclamos |
| FinancialInsights | indicadores, comparación, memoria | mensajes del bucle | agregados deterministas | filtros e indicadores | cifras contra lo calculado | sin recomendaciones |

«Corto plazo» entre consultas del usuario solo existe en SeguroChat, que es el único conversacional. En los demás, la continuidad entre consultas la da la memoria episódica.

## 7. Evidencia

| Qué demuestra | Prueba |
|---|---|
| Elección de herramientas, validación, límites, ciclos, delegación, presupuesto, revocación | `tests/unit/agent-runtime.test.js` |
| Contrato enviado al proveedor (con `fetch` sustituido), reintentos y límites acumulados | `tests/unit/deepseek-service.test.js` |
| Protocolo con el proveedor real guionizado: lo observado en COV-01, emparejamiento, JSON inválido, contabilidad | `tests/unit/agent-real-protocol.test.js` |
| Tope total de gasto entre entornos | `tests/unit/eval-spend.test.js` |
| Carrera entre ejecución y borrado, revocación, conversación y baja | `tests/integration/agents-race.test.js` |
| 64 casos con métricas | `tests/integration/agent-evals.test.js`, `24-evaluacion-de-agentes.md` |
| Ocho agentes, memoria entre consultas, sesiones y reinicio, aislamiento, invalidación, exportación, borrado, baja | `tests/integration/agents-memory.test.js` |

## 8. Demostración (simulada)

Recorrido breve para los cuatro componentes del curso (todo simulado; el guion de defensa por procesos de negocio está en `docs/demostracion/guion-defensa-motor-interno.md`): **modelo** (el simulador ocupa su lugar y la interfaz lo dice), **herramientas** (pasos 1–3, «Herramientas usadas»), **memoria** (pasos 4–7) y **bucle** (paso 3: varias decisiones encadenadas y el motivo de parada). Cada respuesta del Asistente muestra herramientas, si consultó memoria, fuentes, modo y cómo terminó («Cómo se obtuvo esta respuesta»); el detalle por agente y las trazas están en el panel de administración «Motor de inteligencia artificial».

Con `LLM_PROVIDER=simulated`, una cuenta sintética con consentimiento de IA y la póliza `poliza-sintetica-demo.pdf` analizada y confirmada. La interfaz marca las respuestas como simuladas. En cada paso, revisar el bloque «Cómo se obtuvo esta respuesta» y abrir «Herramientas usadas».

**Integrada (SeguroChat):**

1. «¿Qué cobertura tengo por hospitalización?» → delega en CoverageAI.
2. «¿Qué exclusiones hay sobre cirugías estéticas?» → delega en ExclusionAI.
3. «Estime un gasto de CRC 500000 con deducible 100000 y copago 20%» → CostAdvisor y herramienta de cálculo (320 000 estimados para la aseguradora).
4. «¿Y si el gasto fuera CRC 900000?» → recupera el escenario anterior.
5. Cerrar sesión, entrar de nuevo, conversación nueva: «¿Y lo que me dijiste antes sobre hospitalización?» → recupera la memoria y termina sin volver a buscar.
6. Con otra cuenta asegurada, la misma pregunta: no hay memoria ajena.
7. Abrir la memoria del Asistente en Privacidad y borrar un recuerdo.

**Por agente** (dos interacciones; la segunda recupera la primera). Estas pruebas invocan al motor desde las pruebas automatizadas o por el Asistente; en la interfaz cada agente se activa por su proceso (§6):

| Agente | Primera | Segunda | Evidencia de continuidad |
|---|---|---|---|
| PolicyReader | analizar la póliza | reprocesar antes de confirmar | «Análisis anterior recuperado» |
| CoverageAI | «consulta médica ambulatoria» | «Y lo anterior sobre consulta médica ambulatoria» | «Contexto anterior recuperado» |
| ExclusionAI | «competencias deportivas» | «Y lo anterior sobre competencias deportivas» | igual |
| CostAdvisor | gasto 250 000 | gasto 400 000 | menciona el escenario anterior |
| DocumentCheck | verificar reembolso | repetir | recupera la verificación |
| ClaimAssistant | requisitos de un seguimiento propio | «Y lo anterior sobre los requisitos» | recupera por reclamación |
| FinancialInsights | filtro CRC | repetir; luego registrar un gasto y repetir | recupera; después invalida |
| SeguroChat | pasos 1–4 | paso 5 | recupera entre sesiones |

## 9. Preguntas de defensa

- **¿Por qué es un agente y no un workflow?** El modelo elige en cada turno qué herramienta usar o si terminar; el código no conoce la secuencia de antemano. Los controles deterministas limitan, no ordenan.
- **¿Y el simulador?** Reproduce decisiones con reglas escritas por nosotros para ejercitar el motor sin costo. **No demuestra** la autonomía ni la calidad del modelo real: eso exige la validación del punto 10.
- **¿Qué pasa si falla una herramienta o el modelo?** La herramienta devuelve un error sin detalles internos y el modelo decide; un fallo del proveedor detiene el bucle, queda registrado y nunca se sustituye por una simulación.
- **¿Inyección de prompt?** Datos delimitados y neutralizados, herramientas de solo lectura sin identificadores, lista de acceso por agente, validación de salida y memoria que solo guarda resultados verificados.
- **¿Cuánto cuesta?** Ver ADR 0032: más llamadas que antes; hay que medirlo con el proveedor real.

## 10. Validación real con DeepSeek (requiere autorización aparte)

El protocolo por etapas, la estimación de consumo, el tope y la detención están en `24-evaluacion-de-agentes.md` §6. Se ejecuta con el evaluador sobre `seguria_test`, sin tocar el entorno manual. **Primer intento (2026-12-09, solo COV-01): falló** y motivó §4 bis; la corrección sigue sin validarse con el modelo.

## 10 bis. Por qué tres agentes usan herramientas deterministas

CostAdvisor, DocumentCheck y FinancialInsights necesitan resultados exactos y reproducibles: dinero y faltantes no se dejan a un modelo generativo. Siguen siendo agentes porque el modelo decide **qué** consultar (parámetros, memoria, indicadores, períodos), **cuándo** pedir el cálculo, si aclarar o abstenerse y cómo explicarlo. La aritmética y la lista de faltantes **no son razonamiento generativo** y no se presentan como tal.

## 10 ter. Mensajes sociales y fuera de alcance del Asistente

Antes de invocar al motor, `chat.service` clasifica el mensaje con `social-intents.js` (reglas deterministas, conservadoras: ante la duda el mensaje sigue al motor). Saludos, agradecimientos, despedidas, «¿qué puede hacer por mí?», temas ajenos al seguro y consejos médicos se responden **localmente**: `mode: none`, sin modelo, sin cuota, sin interacción técnica y sin citas. La respuesta añade `kind` (`social`, `out_of_scope`) y `text`; la interfaz la rotula «Respuesta local de SegurIA». Un saludo no produce «información insuficiente». Las peticiones de datos de otras personas o de instrucciones internas siguen pasando por el motor (que se abstiene) y se presentan con `kind: private_refusal`, sin filtrar contenido. El comportamiento no depende del proveedor: es igual con el simulador y con DeepSeek real. Evidencia: `tests/unit/intelligence-flow.test.js` y la suite `npm run eval -- --suite=social` (6 casos, aparte de los 64).

## 11. Trazabilidad de requisitos

| Requisito | Cómo se atiende | Evidencia |
|---|---|---|
| RF-29/HU-29 PolicyReader | agente con lectura por páginas | `agents-memory.test.js`, `intelligence.test.js` |
| RF-30/HU-30 CoverageAI | agente | igual |
| RF-31/HU-31 ExclusionAI | agente | igual |
| RF-32/HU-32 CostAdvisor | agente híbrido | igual |
| RF-33/HU-33 ClaimAssistant | agente | `agents-memory.test.js`, `claims-finance.test.js` |
| RF-34/HU-34 DocumentCheck | agente híbrido | `agents-memory.test.js`, `ai-advisor.test.js` |
| RF-35/HU-35 FinancialInsights | agente híbrido | igual |
| RF-36/HU-36 SeguroChat | agente orquestador | `agents-memory.test.js`, `intelligence-flow.test.js` |
| RNF-02 Autorización | propiedad en servidor y en cada herramienta | pruebas de aislamiento |
| RNF-03 Privacidad | minimización, consentimiento, exportación y borrado de memoria | `agents-memory.test.js` |
| RNF-05 Rendimiento | ejecución completa limitada a 60 s | `agent-runtime.test.js` (plazo); latencia real sin medir |
| RNF-14 Recuperación | sin cambios: **parcial** | — |
| RNF-10 Trazabilidad | `agent_runs`: agente, versión, fecha, resultado, sin secretos | `agents-memory.test.js` |

No se recalcularon los porcentajes de la evaluación anterior.
