# ADR 0024 — Consumo, presupuesto y razonamiento de DeepSeek

- Estado: Aceptado con límites · pendiente de ratificación de la responsable
- Fecha: 2026-12-07
- Complementa: ADR 0001, 0022 y 0023. Sustituye los puntos 12 y el primer límite del ADR 0022.

## Decisiones

1. **Modelo.** `deepseek-flash` por defecto, configurable con `LLM_MODEL`. En modo real se rechaza el arranque si el modelo no tiene precio en `config/ai-pricing.js`.
2. **Presupuesto global.** `AI_BUDGET_USD` es acumulado y vive por base de datos. Valor por defecto `0`: no se llama al proveedor.
3. **Aritmética.** Enteros en nano-USD (`BIGINT`/`BigInt`); sin coma flotante.
4. **Reserva atómica.** Antes de cada intento se reserva el costo máximo posible (un token por byte de entrada y el tope de salida, a tarifa pico) con un `UPDATE` condicional sobre la fila única de `ai_budget`.
5. **Reconciliación.** Con `usage` legible se cobra lo informado. Tiempo agotado, error de red, 5xx, respuesta ilegible o proceso caído dejan la reserva cobrada. 400, 401, 402, 422 y 429 se liberan (se asume que no se facturan).
6. **Registro.** `ai_provider_attempts` guarda agente, modelo, tokens, costo, estado y motivo. Sin usuario, prompts, documentos ni respuestas, para que el gasto no se pierda al suprimir una cuenta.
7. **Reintento.** Como máximo uno por operación ante 429/5xx, truncamiento, contenido vacío, JSON inválido o esquema incumplido; cada intento reserva y paga lo suyo. Tras un truncamiento se duplica el tope hasta `LLM_MAX_TOKENS`; sin margen no se repite.
8. **Cuota diaria atómica.** Candado consultivo por titular sobre `ai_quota_usage`. Se consume solo cuando la llamada va a salir; las respuestas sin modelo no cuentan.
9. **Otros límites.** `AI_RATE_LIMIT_PER_MINUTE`, `AI_MAX_CONCURRENCY`, `AI_MAX_INPUT_TOKENS`, tope de salida por agente y `LLM_TIMEOUT_MS` compartido por los dos intentos.
10. **Razonamiento.** Desactivado por defecto en CostAdvisor, DocumentCheck y FinancialInsights (`AI_THINKING_DISABLED_AGENTS`), que solo explican un resultado calculado. Activo en los demás.
11. **Agentes de cálculo.** Si no hay evidencia o movimientos, no se llama al modelo. Si el proveedor falla o no hay presupuesto, entregan el cálculo con un aviso.

## Medición que sustenta el punto 10

Datos sintéticos, adaptador real, cinco agentes por dos repeticiones y modo:

| | Con razonamiento | Sin razonamiento |
|---|---|---|
| Salidas válidas | 10 de 11 (1 truncada, 2048 tokens de razonamiento) | 9 de 10 (1 error de red) |
| Tokens de salida por respuesta | 220 a 4750 | 70 a 160 |
| Tiempo | 1,7 a 23 s | 0,9 a 1,7 s |

La muestra es pequeña: no justifica desactivarlo en agentes que interpretan texto.

## Límites reales

- Es un tope local, no la factura del proveedor. Los precios están fijos en código y pueden cambiar.
- Cobrar a tarifa pico y retener lo incierto sobreestima el gasto.
- El gasto real podría superar el tope si el proveedor facturara más que la estimación o cobrara rechazos que se liberan.
- Recrear o restaurar la base reinicia el contador. El rol de la aplicación puede actualizar estas tablas: no son un registro inmutable.
- No hay presupuesto por usuario, alertas, panel ni purga del registro.
- La concurrencia y el candado de envío del chat viven en memoria: valen para un solo proceso.
- **Pendiente:** validación jurídica y contractual de DeepSeek (conservación, entrenamiento, transferencia internacional). Solo datos sintéticos.

## Nota posterior (2026-12-08, ADR 0032)

El punto 10 y `AI_THINKING_DISABLED_AGENTS` quedaron sin efecto: las decisiones de los agentes van
siempre sin razonamiento. El resto del control de presupuesto sigue vigente y se complementa con
límites acumulados por ejecución.
