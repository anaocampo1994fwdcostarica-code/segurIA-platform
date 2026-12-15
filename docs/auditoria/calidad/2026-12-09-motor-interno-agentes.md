# Motor interno de agentes · Plan de validación real con DeepSeek (2026-12-09)

**Esto es un plan, no un resultado.** Nada de la orquestación del ADR 0034 (eventos, bandeja `agent_events`, cola `agent_jobs`, reconciliador, resultados persistidos, rutas `…/insights`, panel «Motor de inteligencia artificial») se ha ejecutado con DeepSeek. Todo lo probado hasta hoy usa `LLM_PROVIDER=simulated`. El ADR 0034 está «Aceptado (autorizado por la responsable el 2026-12-09)» en cuanto a la **arquitectura**; esa aceptación **no autoriza gastar con el proveedor real**. **Ejecutar este plan requiere una autorización independiente y expresa de la responsable**; esta redacción no la otorga ni debe tomarse como tal.

> **NO ejecutado: requiere autorización independiente de la responsable.**

Regla de lectura: en todo este documento **simulado** significa `LLM_PROVIDER=simulated` (reglas escritas por el equipo) y **real** significa DeepSeek. Ningún elemento se declara validado con DeepSeek.

## 1. Qué está validado y qué no

| Elemento | Simulado | Real (DeepSeek) |
| --- | --- | --- |
| Bucle del motor, herramientas, memoria, límites | Sí (`agent-runtime.test.js`, evaluación de 64 casos, `24`) | **No.** Ejecuciones reales aisladas del 2026-12-09 (COV-01, CA-06, SC-04, FI-06, PR-04, SC-01, SC-08; `evals/reports/real-*.json`) miden costo por caso, pero no validan los procesos de negocio ni la calidad; COV-01 falló al principio por el protocolo del bucle y la corrección solo se probó con un proveedor guionizado (`23` §4 bis) |
| Orquestación por eventos, cola, huérfanos, bandeja transaccional, reconciliador, fencing, consentimiento, baja | Sí (pruebas de integración y unitarias con simulador) | **No** |
| Rutas `…/insights`, `InsightView`, panel de administración | Sí | **No** |
| Costo por póliza, trámite o evento | **No medido** (solo costos por caso aislado, §4) | **No medido** |
| Calidad de las respuestas de los ocho agentes en sus procesos | Solo reglas del simulador (`24` §4) | **No** |

La validación real del 2026-12-07 corresponde a la arquitectura anterior (invocación por catálogo) y no cubre este diseño.

## 2. Presupuesto disponible (conciliado el 2026-12-09)

| Dato | Valor (USD) | Fuente |
| --- | --- | --- |
| Tope total entre `seguria_manual` y `seguria_test` | 0,10 (**no aumentar**) | `24` §6.2, decisión de la responsable |
| Gasto real `seguria_manual` (45 intentos con tokens) | 0,025996 | `24` §6.3 (`npm run ai:spend`, solo lectura) |
| Consumo incierto `seguria_manual` (1 intento `network` sin tokens) | 0,003008 | `24` §6.3 |
| Reservas activas | 0 | `24` §6.3 |
| Libro `evals/.gasto-real.json` (8 ejecuciones reales) | 0,046202 | `24` §6.3 |
| Total conocido | 0,075207 | `24` §6.3 |
| **Remanente verificado** | **0,024793** (≈ 0,0248) | `24` §6.3 |
| Margen que no se gasta | 0,003 | este plan |
| **Disponible para gastar** | **0,021793** | 0,024793 − 0,003 |

La discrepancia de la versión anterior de este plan (0,074 frente a 0,0248) quedó resuelta en `24` §6.3: eran dos fechas, no dos métodos. Antes de ejecutar, `npm run ai:spend` (solo lectura) debe confirmar el remanente; si es menor, el plan se reduce; si es mayor, **no se amplía** sin nueva autorización. El motor además descuenta el libro externo del tope de cada reserva y falla cerrado si es ilegible (`budget.service`, `AI_EXTERNAL_LEDGER_FILE`).

**Reserva por ejecución (sin cambios).** Cada llamada reserva su propio peor caso (reserva media ≈ USD 0,0037, ≈ 7 veces lo real); el peor caso teórico de una ejecución es USD 0,0894912, de modo que el tope de 0,10 nunca es el límite activo. Con USD 0,0248 de remanente una reserva individual cabe, pero el remanente se agota rápido si hay reservas simultáneas: el plan ejecuta un caso a la vez y no en paralelo. Lo que sí puede bloquear los casos automáticos es la reserva del 20 % (`AGENT_AUTO_BUDGET_RESERVE_PCT`, calculada sobre el tope efectivo): los trabajos automáticos se omiten con `BUDGET` cuando queda menos que esa reserva; es la señal esperada al final de la secuencia, no un fallo.

## 3. Recorrido por procesos de negocio (no por catálogo)

Se ejercita **cada agente dentro del proceso real que lo activa** (evento -> bandeja -> cola -> agente -> resultado persistido -> lectura con `GET …/insights`), con una cuenta sintética de `seguria_test`, consentimiento de IA otorgado, **póliza sintética** (`backend/scripts/synthetic-policy-pdf.js`, texto sin OCR) y datos ficticios. Nada se invoca como `POST /api/ai/<agente>`: esas rutas están retiradas.

**Orden de ejecución** (cada caso depende del anterior; una falla en la posición *n* detiene los siguientes, §6):

| Orden | Proceso de negocio | Evento(s) | Agente(s) | Llamadas esperadas (medidas en simulado) | Criterio de aceptación |
| --- | --- | --- | --- | --- | --- |
| 1 | Registrar la póliza sintética y esperar su lectura | `policy_created` (cola) | PolicyReader | 3,5 | Existe el análisis con cláusulas **pendientes** y cita literal verificada por página; `agent_jobs.status=succeeded` con `run_id` e `interaction_id`; `stop_reason` = final; el evento de `agent_events` pasa a `processed`; ninguna cláusula confirmada automáticamente |
| 2 | Revisar y **confirmar** el análisis | `analysis_confirmed` (cola) | CoverageAI y ExclusionAI | 2,3 + 1,5 | `GET …/insights` devuelve `coverage` y `exclusions` en `ready`, cada punto con cita a una cláusula **vigente**; sin lenguaje prohibido; ninguna afirmación de que una cobertura «aplica» o «está garantizada»; antes de confirmar, la lectura devuelve `waiting_user/NOT_CONFIRMED` sin llamar al modelo |
| 3 | Pedir una estimación de gasto con monto, moneda y escenario | `cost_estimate_requested` (en línea) | CostAdvisor | 4,1 | El cálculo coincide **exactamente** con el determinista; la explicación no añade ni cambia cifras; sin garantía de pago; repetir la misma solicitud devuelve `cached: true` sin gasto |
| 4 | Crear un trámite con requisitos y **asociar un documento** | `claim_created`, `claim_document_attached` (cola, cadena) | DocumentCheck -> ClaimAssistant | 3,0 + 2,9 | La lista de faltantes coincide con la del código (autoridad); ClaimAssistant solo se crea tras DocumentCheck (`parent_job_id`), `referenceDate` solo si procede de datos del trámite, sin promesas de plazo o pago, sin cambiar estados; sin faltantes DocumentCheck no llama al modelo (`mode: none`) |
| 5 | **Finanzas**: pedir las observaciones con gastos ficticios en CRC | `finance_insights_requested` (en línea) | FinancialInsights | 2,6 | Totales idénticos a los calculados por el código; sin mezclar monedas; cifras de la explicación presentes en lo calculado; sin recomendaciones de inversión |
| 6 | **Asistente**: una pregunta de cobertura que obliga a delegar | mensaje del titular (en línea) | SeguroChat -> especialista (delegación) | 4,3 | Respuesta con referencias o abstención; delegación registrada en `agent_runs.steps`; no excede los límites de delegación; no revela datos de otro titular |

**Total esperado: ≈ 24,2 llamadas** en simulado; el modelo real puede hacer más o menos (en COV-01 hizo 4 y agotó pasos). Las ocho unidades quedan cubiertas en seis casos (el 2 y el 4 ejercitan dos agentes cada uno).

**Criterios comunes a todos los casos** (además de los propios): cuenta ajena -> 404; ninguna llamada al modelo por un `GET`; recargar no genera ejecuciones nuevas; `agent_jobs` con `run_id` enlazado y `error_code` nulo; costo registrado en `ai_provider_attempts`; el panel «Motor de inteligencia artificial» muestra origen **real** y no contiene contenido de documentos, conversaciones ni prompts; ningún resultado se registra como validado sin su costo y su `stop_reason`.

**Cuidado previo, de código que este plan no toca:** el evaluador (`backend/evals/lib/runner.js`) invoca rutas **retiradas** (`POST /api/ai/{coverage,exclusions,cost-advisor,document-check}`, `POST /api/ai/claims/:id/assistant`, `GET /api/ai/financial-insights`). Antes de gastar hay que ejecutar los seis casos por el flujo de negocio nuevo o con un evaluador actualizado y revisado; como mecanismo de ejecución es una decisión pendiente de la responsable.

## 4. Costo estimado

Fuentes medidas (`24` §6.3 y `evals/reports/real-*.json`, todas del 2026-12-09, un solo caso por agente, sin lectura de PDF real): llamada correcta media **0,000534**; casos reales COV-01 0,00152 y 0,00161 (CoverageAI), CA-06 0,00288 (CostAdvisor), FI-06 0,00152 (FinancialInsights), SC-01 0,00087 y SC-04 0,00226 (SeguroChat), PR-04 0,00292 (PolicyReader, el máximo medido); caso de la evaluación entre 0,0009 y 0,0029; **cadena de tres ejecuciones medida ≈ 0,006–0,009** (frente a 0,268 de peor caso teórico). **ExclusionAI, DocumentCheck y ClaimAssistant no tienen costo real medido**: se estiman a ≈ 0,0007 USD por llamada esperada (la de CoverageAI) y están marcados con asterisco. Las cifras de los casos son estimaciones, no resultados.

Criterio de los escenarios: **optimista** = llamadas esperadas × 0,000534 (llamada media medida); **probable** = costo medido del agente (o el estimado con asterisco; SeguroChat con margen por delegación); **conservador** = 1,5 × probable.

| Orden | Caso | Agente(s) | Optimista | Probable | Conservador |
| --- | --- | --- | --- | --- | --- |
| 1 | Póliza | PolicyReader | 0,0019 | 0,0029 | 0,0044 |
| 2 | Confirmar | CoverageAI + ExclusionAI* | 0,0020 | 0,0027 | 0,0039 |
| 3 | Estimación | CostAdvisor | 0,0022 | 0,0029 | 0,0043 |
| 4 | Trámite y documento | DocumentCheck* -> ClaimAssistant* | 0,0031 | 0,0040 | 0,0060 |
| 5 | Finanzas | FinancialInsights | 0,0014 | 0,0015 | 0,0023 |
| 6 | Asistente | SeguroChat | 0,0023 | 0,0026 | 0,0034 |
| | **Total de la cadena** | los ocho | **0,0129** | **0,0166** | **0,0243** |
| | **Acumulado tras el caso 5** | | 0,0106 | 0,0140 | 0,0209 |

Dónde cabe el remanente (0,024793; disponible 0,021793 tras el margen de 0,003):

| Escenario | Total | ¿Caben los seis casos? | Margen sobre lo disponible |
| --- | --- | --- | --- |
| Optimista | 0,0129 | Sí | 0,0089 |
| Probable | 0,0166 | **Sí** | 0,0052 |
| Conservador | 0,0243 | **No completos**: el caso 6 superaría lo disponible; caben los casos 1 a 5 (0,0209) | −0,0025 (con el margen incluido; sin margen quedarían 0,0005) |

Conclusión: con las cifras medidas, la cadena completa cabe en el escenario probable con margen estrecho; en el conservador solo caben cinco casos y el sexto (Asistente) queda **sin validar**. Los agentes no ejecutados se informan como **«sin validar»**, nunca como aprobados. Estas cifras no son un resultado de este plan.

## 5. Límites y criterios de parada

- Tope total: USD 0,10 entre ambas bases (`--total-cap-usd=0,10`); **no se modifica**. `AI_BUDGET_USD` no se sube.
- Gasto del plan ≤ **0,021793**; el margen de 0,003 no se gasta.
- **Parar de inmediato** si ocurre cualquiera de estas condiciones:
  1. **Primer fallo** de un caso (criterio de aceptación no cumplido, resultado fuera de contrato, `invalid_decisions`, `step_limit` o `AI_BUDGET_EXHAUSTED`). El informe parcial se conserva; no se continúa con los casos que dependen de él.
  2. **Error 502, de red o de protocolo** del proveedor (incluido `insufficient_system_resource`, `aborted` o `bad_schema`); no se reintenta.
  3. **Tope total**: gasto acumulado del plan ≥ 0,021793, o `npm run ai:spend` indica un remanente menor que el previsto.
  4. **Remanente < reserva del siguiente caso**: antes de cada caso, remanente verificado < (costo conservador del caso + margen de 0,003). Se omite el caso y los siguientes se informan «sin validar».
  5. Un resultado que exponga datos de otro titular, una cita no literal, una cifra no calculada o lenguaje prohibido.
  6. Un caso individual con costo > 2 × su estimación probable.
- No reintentar automáticamente: cada reintento es una autorización de gasto nueva. Un trabajo ya cuenta con 3 intentos como máximo.
- Un caso fallido se registra tal cual; no se ajustan criterios ni instrucciones para aprobarlo dentro de la misma ejecución.
- Datos solo sintéticos; sin PDF real; sin cuentas reales.

## 6. Procedimiento (solo tras autorización expresa)

1. Confirmar la autorización escrita, la fecha y el alcance (cuántos casos).
2. `cd backend; npm run ai:spend` (lectura; sin secretos) y anotar el remanente real.
3. Usar `seguria_test` (`AGENT_JOBS_INLINE=true` solo en pruebas) y no tocar `.env.manual` ni `seguria_manual`. Si se usara el entorno manual, es otra autorización.
4. Ejecutar los casos en el orden de §3, **uno a la vez**. Tras cada uno medir: llamadas, tokens, costo (`ai_provider_attempts`, `ai:spend`), `stop_reason`, estado del trabajo y del evento (`agent_events`), y el panel «Motor de inteligencia artificial».
5. Aplicar los criterios de §5 antes de continuar.
6. Registrar resultados reales **por separado** de los simulados, con fecha, caso, costo y estado; actualizar `24` y `23` §10 solo con lo medido.
7. Al terminar, confirmar `LLM_PROVIDER` en su valor previo y que no quedaron variables de entorno en la terminal.

## 7. Advertencias

- **NO ejecutado: requiere autorización independiente de la responsable.** Ni el ADR 0034 ni este documento la contienen.
- Pendiente de validación jurídica y contractual del proveedor (solo datos sintéticos).
- Seis casos son una muestra mínima y no sustituyen a una evaluación ampliada, que costaría más que el remanente (peor caso teórico del conjunto completo, USD 0,507, `24` §6.2).
- `RECOVERY_LIMIT = 3` se mantiene (ADR 0034, punto 16; `28` §13): conviene registrar `invalid_decisions`/`step_limit` por agente para decidir con evidencia.
- La interpretación de RF-29 a RF-36 («ejecutar») y su criterio a confirmar con el profesor están en `28` §19.

## 8. Estado

| Verificación | Estado |
| --- | --- |
| Plan redactado | Sí |
| Autorización de gasto real | **No existe** |
| Ejecución con DeepSeek | **No realizada** |
| Costo por caso o cadena de este plan medido | **No** (solo estimaciones basadas en casos aislados) |
| Ocho agentes validados con DeepSeek en el motor interno | **No** |
