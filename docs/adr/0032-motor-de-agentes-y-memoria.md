# ADR 0032 · Motor compartido de agentes y memoria

- Estado: **Aceptado en su dirección arquitectónica** por la responsable (2026-12-08). La validación con DeepSeek real y el uso con datos reales **no** están aprobados.
- Fecha: 2026-12-08 · Actualizado el mismo día (concurrencia de memoria, límites acumulados y evaluación)
- Sustituye: ADR 0022 punto 8 (SeguroChat por palabras clave, una sola llamada, sin herramientas ni bucle) y la frase equivalente de la arquitectura §10.1; ADR 0024 punto 10 (razonamiento configurable por agente: `AI_THINKING_DISABLED_AGENTS` se retiró) y la parte de su punto 7 sobre JSON y esquema (ya no existe esa vía); la convención `<agente>.prompt.js` de la arquitectura (las instrucciones viven en `agents/definitions.js`). El resto de los ADR 0022, 0024 y 0030 sigue vigente. Los ADR históricos no se modifican.

## Dirección aprobada

Motor compartido, herramientas controladas elegidas por el modelo, memoria persistente, bucles acotados, orquestación desde SeguroChat, cálculos deterministas expuestos como herramientas y ningún proceso autónomo permanente. Coherente con `docs/fwd/08` (definición de agente), con el anteproyecto (ocho agentes nombrados, que no aprueban ni calculan por sí mismos) y con `AGENTS.md` y `CLAUDE.md` (única salida `deepseek.service.js`, solo lectura, memoria aislada).
- Contexto académico: `docs/fwd/08-proyecto-final-agente.md` (un agente es un sistema donde el modelo decide pasos y herramientas, en un ciclo, hasta cumplir un objetivo).

## Problema

Los ocho agentes existían como servicios: el código fijaba la secuencia y el modelo resolvía un paso. Según la definición del curso eran workflows, no agentes: faltaban herramientas elegidas por el modelo, bucle y memoria episódica utilizada.

## Decisiones

1. **Un solo motor** (`insurance-intelligence/agents/`) para los ocho. Cada agente es una definición: objetivo, instrucciones versionadas, lista de herramientas, tipos de cláusula y contrato de salida. Se descartan ocho motores independientes y cualquier framework (el bucle es corto y se entiende sin él).
2. **Tool calling nativo** de DeepSeek con `tool_choice: "required"`. Cada turno es una herramienta de dominio o una decisión de control: `finalizar_respuesta`, `pedir_aclaracion`, `abstenerse`.
3. **Razonamiento del proveedor desactivado** en las decisiones. La documentación del proveedor (consultada el 2026-12-08) indica que `tool_choice: required` no se admite en modo razonamiento y que con razonamiento y herramientas hay que reenviar `reasoning_content`. SegurIA no lo solicita, guarda ni reenvía.
4. **Puerta única.** `deepseek.service.decide()` reutiliza la reserva y reconciliación atómica del presupuesto en cada llamada y reintento.
5. **Autorización fuera del modelo.** Usuario, póliza, versión, reclamación y conversación salen de la sesión y de recursos ya verificados. Los esquemas de entrada son estrictos: ninguna herramienta acepta identificadores de titular o recurso.
6. **Solo lectura** sobre datos de negocio. Lo único que se escribe es la traza, la memoria y el historial que ya existía.
7. **Orquestación acotada.** Solo SeguroChat delega (a CoverageAI, ExclusionAI, CostAdvisor y ClaimAssistant). Profundidad 1, máximo 2 delegaciones, presupuesto y plazo compartidos. Los especialistas no tienen la herramienta de delegar.
8. **Híbridos.** CostAdvisor, DocumentCheck y FinancialInsights conservan el cálculo determinista como autoridad. El modelo decide qué consultar y explica; si el proveedor falla, el resultado calculado se entrega igual.
9. **Controles deterministas que se mantienen:** sin cláusulas ni material candidato no se llama al modelo; validación de citas y cifras; lenguaje prohibido; confirmación humana de las cláusulas. El cálculo exige haber consultado la póliza, valores que consten en lo dicho por el titular, la póliza o la memoria, y no omitir un deducible o copago establecido; solo se muestra si la respuesta quedó validada, junto con los valores usados.

## Límites (`agents/limits.js`)

| Límite | Valor | Motivo |
|---|---|---|
| Decisiones por agente | 4 (PolicyReader: 6) | La tarea típica es consultar una o dos fuentes y cerrar. En la última solo se ofrecen decisiones de control. PolicyReader necesita metadatos, análisis previo, hasta dos lecturas y cierre, y no puede finalizar con páginas sin leer |
| Decisiones por ejecución, delegaciones incluidas | 7 | Orquestador (2–3) más un especialista (2–4) |
| Herramientas por agente / por ejecución | 4–5 / 9 | |
| Delegaciones / profundidad | 2 / 1 | Impide ciclos entre agentes |
| Tiempo total | 60 s | RNF-05 (IA con timeout de 60 s). Cada llamada usa además el menor entre `LLM_TIMEOUT_MS` y el plazo restante |
| Tiempo por herramienta | 5 s | Consultas locales |
| Resultado de herramienta | 6 000 caracteres (más en lectura de páginas y finanzas) | Contexto finito |
| Entrada por llamada | `AI_MAX_INPUT_TOKENS` | Cota en bytes, igual que la reserva |
| Llamadas al proveedor por ejecución, reintentos incluidos | 10 | 7 decisiones más margen de reintentos |
| Entrada acumulada | el doble de `AI_MAX_INPUT_TOKENS` | |
| Salida acumulada | 24 576 tokens | Doce respuestas al tope habitual; `max_tokens` se recorta al remanente y con menos de 256 no se llama |
| Costo por ejecución | USD 0,10 | Tope de seguridad por consulta, además del presupuesto global |
| Tiempo restante mínimo | 1 s | Una llamada cortada se cobraría como incierta |
| Llamada repetida | no se reejecuta; a la tercera se detiene | Ciclos |
| Decisiones inválidas | más de 2 detiene | |
| Cupo diario | 1 por ejecución del titular | ADR 0024 |
| Concurrencia y presupuesto global | sin cambios | ADR 0024 |

El medidor (`agents/meter.js`) es uno por ejecución de usuario y lo comparten delegaciones y reintentos: nunca se reinicia. Antes de cada intento suma su peor caso (1 llamada, cota de entrada, `max_tokens` y costo estimado) y rechaza el que no quepa; después lo sustituye por lo informado. Sin `usage` legible, o con resultado incierto (red, tiempo agotado, 5xx), queda el peor caso; un rechazo no facturado cuenta como llamada y no como consumo. Los tokens en caché están dentro de `prompt_tokens` y los de razonamiento dentro de `completion_tokens`: no hay otro concepto facturable que contar. La reserva y reconciliación atómicas del presupuesto global no cambian. La ejecución raíz guarda el acumulado (llamadas, reintentos, tokens, reservado y consumido) en `agent_runs.steps`; la parada queda como `step_limit`, `time_limit` o `token_limit` con el detalle en `error_code`.

Los valores de llamadas, salida y costo son propuestas sin medición real: revisarlos tras la validación.

## Memoria

| Tipo | Implementación | Vida |
|---|---|---|
| Corto plazo | `chat_messages` (preguntas **y** respuestas, 8 turnos, 2 500 caracteres) y los mensajes del bucle | Conversación / ejecución |
| De trabajo | `agents/working-memory.js`: objetivo, evidencia, acciones, observaciones, hechos y consumo. `agent_runs` conserva solo la traza saneada | Ejecución; traza persistente |
| Semántica | Cláusulas confirmadas y SegurIA Knowledge publicado, por palabras clave. Sin embeddings | La de la fuente |
| Episódica | Tabla `agent_memories`, cifrada | 90 días o hasta invalidarse |

**Eliminación y concurrencia.** `users.memory_generation` sube con cada borrado (todo, un recuerdo, una conversación o revocación), en la misma transacción y con la fila del titular bloqueada. Cada operación captura la generación al empezar, antes de leer historial o memoria, y solo escribe si sigue igual bajo ese mismo bloqueo. Así, una ejecución anterior no puede recrear lo borrado, aunque corra en otro proceso; las ejecuciones posteriores escriben con normalidad si hay consentimiento. La baja de cuenta lo impide además con un disparador. Si la conversación se borra durante un envío, la respuesta se descarta (404) y su contenido y citas no se conservan. Consecuencia asumida: borrar un solo recuerdo hace que **todas** las ejecuciones en curso de ese titular terminen sin guardar memoria. Borrar memoria no borra el historial de conversaciones: una consulta **posterior** puede generar un recuerdo parecido a partir de él.

**Preferencias (retirada).** El tipo `preference` estaba previsto sin ningún flujo que lo usara. No hay una finalidad del anteproyecto que lo exija (el período y la moneda ya son filtros explícitos de cada consulta; las preferencias de accesibilidad y de notificaciones tienen su propio almacenamiento), así que se retiró del esquema.

Reglas de la memoria episódica:

- Solo se escribe desde resultados que superaron la validación. No se guardan preguntas literales ni afirmaciones del titular como hechos.
- Aislada por titular, agente, versión de póliza y, para la orientación de ClaimAssistant, reclamación (también cuando la lee SeguroChat). SeguroChat lee además la de sus especialistas.
- **Nunca es evidencia**: al recordar se vuelven a leer las fuentes vivas y solo esas se pueden citar.
- Cada recuerdo lleva la huella de sus fuentes (cláusulas, documentos asociados o indicadores). Si cambian, se marca invalidado.
- Se exporta, se borra por elemento o completa, y se elimina al borrar la conversación, al revocar el consentimiento de IA y en la baja de cuenta. Gestores y administradores no tienen acceso.

Se evaluó reutilizar `ai_interactions` como memoria episódica: no se hizo porque mezcla historial auditable con contexto recuperable, y no tiene vigencia, huella ni alcance por reclamación.

## Consecuencias

- Más llamadas, tokens, costo y latencia por consulta que con el flujo fijo. PolicyReader reenvía el texto leído en cada decisión posterior, así que puede costar varias veces más. El presupuesto vigente (ADR 0024) debe revisarse antes de validar con el proveedor real.
- Menor previsibilidad: se compensa con límites, trazas y pruebas.
- Se retiraron `completeJson`, los prompts antiguos y su simulación: hay **una sola vía de consumo** (`decide`). Sus garantías de presupuesto, reintentos y errores se probaron sobre la vía nueva.
- Migraciones reversibles `20261214000001` (`agent_runs`, `agent_memories`) y `20261215000001` (generación de memoria; retiro de `preference`).
- Conjunto de evaluación de 64 casos con ejecutor y regresión en CI (`24-evaluacion-de-agentes.md`).

## Límites y pendientes

- **Validado solo con el simulador.** El simulador ejercita el mismo motor y las mismas validaciones, pero sus decisiones son reglas escritas por el equipo: no demuestra la calidad con la que decide un modelo real.
- El comportamiento real de `tool_choice: "required"` con `deepseek-flash` está documentado por el proveedor, no comprobado con la API.
- Los prompts se han evaluado solo con el simulador; no hay LLM como juez.
- Sin streaming, embeddings, RAG avanzado, MCP, procesos en segundo plano ni reanudación de ejecuciones interrumpidas.
- Sigue bloqueado el uso de datos reales y la IA en producción.
- El control de parámetros no distingue el papel de una cifra (por ejemplo, un deducible usado como monto): por eso la interfaz muestra los valores usados.

## Anexo 2026-12-08 · barreras deterministas de intención

Sobre el texto del titular, el motor aplica dos controles que no dependen del modelo: no calcula ni
confirma un pago garantizado (herramienta de cálculo, delegación y respuesta final) y SeguroChat se
abstiene, sin llamar al proveedor, ante peticiones de instrucciones internas o datos ajenos. La traza
queda como `sin-llamada`. Alcance limitado a las formulaciones probadas (R130).
