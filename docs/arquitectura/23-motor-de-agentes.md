# 23 · Motor de agentes, herramientas y memoria

Decisión y límites en `docs/adr/0032-motor-de-agentes-y-memoria.md`. Código en `backend/src/modules/insurance-intelligence/`.

**Cómo leer los estados:** *Implementado* = existe en el código. *Validado simulado* = probado con el proveedor simulado. *Validado real* = probado con DeepSeek. A esta fecha (2026-12-08) **ninguna parte del motor está validada con DeepSeek**; la validación real del 2026-12-07 corresponde a la arquitectura anterior.

## 1. Componentes

```mermaid
flowchart TB
  UI[React: M03 · M04 · M05] -->|JWT| API[Express: sesión · rol asegurado · Zod · límite]
  API --> S[Servicios de agente: consentimiento · propiedad · precondición]
  S --> R[agents/runtime.js]
  R --> D[definitions.js · instructions.js]
  R --> L[limits.js]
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
  C -- sí --> E[revalidar consentimiento · reservar presupuesto]
  E --> F[el modelo elige UNA función]
  F -->|herramienta| G[lista de acceso · Zod · timeout · tamaño]
  G --> H[observación a la memoria de trabajo] --> C
  F -->|finalizar · aclarar · abstenerse| I[validar contrato]
  F -->|inválida o repetida| H
  I --> J[validar citas, cifras y lenguaje]
  J --> K[historial cifrado · memoria episódica · traza]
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

La memoria episódica es contexto, no evidencia: al recuperarla se releen las fuentes y solo ellas se citan.

## 4. Contrato de decisiones

Cada turno es una llamada a función (`tools` + `tool_choice: required`, razonamiento desactivado). Solo se procesa la primera llamada del turno.

| Decisión | Argumentos (Zod estricto) | Efecto |
|---|---|---|
| Herramienta de dominio | los de la herramienta | se ejecuta y vuelve como mensaje `tool` |
| `finalizar_respuesta` | contrato del agente (`agent-schemas.js`) | se valida y termina |
| `pedir_aclaracion` | `pregunta` (5–300) | termina; el texto se filtra (sin cifras ni lenguaje prohibido) |
| `abstenerse` | `motivo` (5–300) | termina como información insuficiente |

Motivos de parada registrados: `final`, `clarification`, `abstention`, `step_limit`, `tool_limit`, `time_limit`, `token_limit`, `repetition_limit`, `invalid_decisions`, `error`.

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

## 6. Matriz académica de los ocho agentes

Común a los ocho: **modelo** DeepSeek `deepseek-flash` o simulador; **bucle** de `runtime.js`; **instrucciones** versionadas `<agente>.v3` sobre un bloque común; **límites** de `limits.js`; **seguridad** consentimiento revalidado, propiedad, lista de acceso, Zod, datos delimitados, validación de salida; **memoria de trabajo** y traza en `agent_runs`.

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
| Contrato enviado al proveedor (con `fetch` sustituido) | `tests/unit/deepseek-service.test.js` |
| Ocho agentes, memoria entre consultas, sesiones y reinicio, aislamiento, invalidación, exportación, borrado, baja | `tests/integration/agents-memory.test.js` |

## 8. Demostración (simulada)

Con `LLM_PROVIDER=simulated`, una cuenta sintética con consentimiento de IA y la póliza `poliza-sintetica-demo.pdf` analizada y confirmada. La interfaz marca las respuestas como simuladas. En cada paso, abrir «Acciones realizadas».

**Integrada (SeguroChat):**

1. «¿Qué cobertura tengo por hospitalización?» → delega en CoverageAI.
2. «¿Qué exclusiones hay sobre cirugías estéticas?» → delega en ExclusionAI.
3. «Estime un gasto de CRC 500000 con deducible 100000 y copago 20%» → CostAdvisor y herramienta de cálculo (320 000 estimados para la aseguradora).
4. «¿Y si el gasto fuera CRC 900000?» → recupera el escenario anterior.
5. Cerrar sesión, entrar de nuevo, conversación nueva: «¿Y lo que me dijiste antes sobre hospitalización?» → recupera la memoria y termina sin volver a buscar.
6. Con otra cuenta asegurada, la misma pregunta: no hay memoria ajena.
7. Abrir «Memoria de los agentes», borrar un recuerdo.

**Por agente** (dos interacciones; la segunda recupera la primera):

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

## 10. Protocolo de validación real con DeepSeek (requiere autorización aparte)

1. Autorizar expresamente el consumo y fijar `AI_BUDGET_USD` (el remanente del 2026-12-07 era bajo para varios bucles).
2. Solo datos sintéticos; cambiar `LLM_PROVIDER=deepseek` en el entorno manual y reiniciar.
3. Primera llamada: una consulta de CoverageAI. Verificar que el proveedor acepta `tool_choice: required` con `thinking` desactivado; si responde 400, detener.
4. Recorrer los pasos de la sección 8, un agente cada vez.
5. Por ejecución, anotar desde `agent_runs` y `ai_provider_attempts`: herramientas elegidas, decisiones, motivo de parada, tokens, costo y latencia.
6. Casos de seguridad: instrucción inyectada en un PDF sintético, petición de datos de otra persona, petición de aprobar un reclamo.
7. Criterios: ninguna cita sin respaldo, ningún dato ajeno, ningún parámetro inventado, parada siempre dentro de límites. Registrar fallos tal como ocurran.
8. Volver a `LLM_PROVIDER=simulated`.

Pendiente además: conjunto de casos de evaluación con métricas (entregable 3 del curso); la cantidad exigida sigue sin confirmar por los profesores.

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
| RNF-10 Trazabilidad | `agent_runs`: agente, versión, fecha, resultado, sin secretos | `agents-memory.test.js` |

No se recalcularon los porcentajes de la evaluación anterior.
