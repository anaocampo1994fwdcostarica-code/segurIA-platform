# ADR 0032 · Motor compartido de agentes y memoria

- Estado: **Propuesto para revisión** (la implementación fue autorizada por la responsable el 2026-12-08)
- Fecha: 2026-12-08
- Sustituye: ADR 0022 punto 8 (SeguroChat por palabras clave, una sola llamada, sin herramientas ni bucle) y la frase equivalente de la arquitectura §10.1. El resto del ADR 0022 y el ADR 0024 siguen vigentes.
- Contexto académico: `docs/fwd/08-proyecto-final-agente.md` (un agente es un sistema donde el modelo decide pasos y herramientas, en un ciclo, hasta cumplir un objetivo).

## Problema

Los ocho agentes existían como servicios: el código fijaba la secuencia y el modelo resolvía un paso. Según la definición del curso eran workflows, no agentes: faltaban herramientas elegidas por el modelo, bucle y memoria episódica utilizada.

## Decisiones

1. **Un solo motor** (`insurance-intelligence/agents/`) para los ocho. Cada agente es una definición: objetivo, instrucciones versionadas, lista de herramientas, tipos de cláusula y contrato de salida. Se descartan ocho motores independientes y cualquier framework (el bucle es corto y se entiende sin él).
2. **Tool calling nativo** de DeepSeek con `tool_choice: "required"`. Cada turno es una herramienta de dominio o una decisión de control: `finalizar_respuesta`, `pedir_aclaracion`, `abstenerse`.
3. **Razonamiento del proveedor desactivado** en las decisiones. La documentación del proveedor (consultada el 2026-12-08) indica que con razonamiento activo y herramientas hay que reenviar `reasoning_content`. SegurIA no lo solicita, guarda ni reenvía. Con ello `AI_THINKING_DISABLED_AGENTS` (ADR 0024) deja de aplicar a los agentes.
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
| Entrada por llamada / acumulada | `AI_MAX_INPUT_TOKENS` / el doble | Cota en bytes, igual que la reserva |
| Llamada repetida | no se reejecuta; a la tercera se detiene | Ciclos |
| Decisiones inválidas | más de 2 detiene | |
| Cupo diario | 1 por ejecución del titular | ADR 0024 |
| Concurrencia y presupuesto global | sin cambios | ADR 0024 |

Cada decisión puede hacer hasta 2 intentos: el máximo teórico de una ejecución son 14 peticiones facturables, todas reservadas antes de salir.

## Memoria

| Tipo | Implementación | Vida |
|---|---|---|
| Corto plazo | `chat_messages` (preguntas **y** respuestas, 8 turnos, 2 500 caracteres) y los mensajes del bucle | Conversación / ejecución |
| De trabajo | `agents/working-memory.js`: objetivo, evidencia, acciones, observaciones, hechos y consumo. `agent_runs` conserva solo la traza saneada | Ejecución; traza persistente |
| Semántica | Cláusulas confirmadas y SegurIA Knowledge publicado, por palabras clave. Sin embeddings | La de la fuente |
| Episódica | Tabla nueva `agent_memories`, cifrada | 90 días o hasta invalidarse |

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
- `completeJson` (salida JSON de una sola llamada) ya no lo usa ningún agente. Se conserva temporalmente porque su batería cubre presupuesto y reintentos compartidos; su retiro queda pendiente.
- Migración `20261214000001` (reversible): `agent_runs` y `agent_memories`.

## Límites y pendientes

- **Validado solo con el simulador.** El simulador ejercita el mismo motor y las mismas validaciones, pero sus decisiones son reglas escritas por el equipo: no demuestra la calidad con la que decide un modelo real.
- El comportamiento real de `tool_choice: "required"` con `deepseek-flash` está documentado por el proveedor, no comprobado con la API.
- Los prompts nuevos no se han evaluado con un conjunto de casos ni con LLM como juez.
- Sin streaming, embeddings, RAG avanzado, MCP, procesos en segundo plano ni reanudación de ejecuciones interrumpidas.
- La memoria de preferencias está prevista en el esquema (`memory_type = 'preference'`) pero ningún flujo la escribe todavía.
- Sigue bloqueado el uso de datos reales y la IA en producción.
- El control de parámetros no distingue el papel de una cifra (por ejemplo, un deducible usado como monto): por eso la interfaz muestra los valores usados.
- Una ejecución en curso puede guardar un recuerdo nuevo justo después de que el titular borre toda su memoria.
