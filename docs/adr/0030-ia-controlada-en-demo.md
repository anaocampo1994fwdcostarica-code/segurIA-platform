# ADR 0030 · IA controlada en la demostración con datos sintéticos

- Estado: Propuesto (preparado y probado con simulación; **no activado**)
- Fecha: 2026-12-08 · Complementa ADR 0001, 0022 y 0024

## Contexto

La configuración prohibía cualquier IA en `demo` y `production`, así que una demostración desplegada
no podía mostrar los agentes.

## Decisión

La IA sigue deshabilitada por defecto. Solo `APP_ENV=demo` puede habilitarla, y exige todo lo
siguiente (el servidor no arranca si falta algo):

| Control | Cómo se aplica |
| ------- | -------------- |
| Configuración explícita | `AI_DEMO_ENABLED=true` además de `LLM_PROVIDER` |
| Datos sintéticos | Solo cuentas `@…example.test`; las demás reciben `AI_DEMO_SYNTHETIC_ONLY` |
| Consentimiento | El vigente de `ai_processing`, sin cambios |
| Presupuesto global | `AI_BUDGET_USD` > 0 y ≤ 1 con proveedor real |
| Límites por usuario y concurrencia | ≤ 20 consultas/24 h, ≤ 5/min, ≤ 2 simultáneas |
| Timeout, JSON validado, citas, abstención, minimización, texto como dato | Sin cambios (ADR 0022) |
| Trazabilidad | `ai_interactions` e `integration_logs`, sin prompts ni respuestas en claro |

`APP_ENV=production` permanece bloqueado: exige validación jurídica, contractual, técnica y operativa.

## Pendiente

Decisión expresa de la responsable para activar DeepSeek en demo (R43/R89, validación del
proveedor). La restricción por dominio de correo no impide que alguien escriba datos reales en una
cuenta sintética: se mantiene el aviso al usuario y la prohibición de datos reales.
