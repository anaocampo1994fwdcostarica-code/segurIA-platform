# ADR 0035 · Autorización explícita del consumo real de IA y presupuesto compartido

- Estado: **Propuesto**. Implementado en local (rama Ana) por encargo de la responsable; la propuesta de base central (final) requiere decisión aparte.
- Fecha: 2026-12-09
- Contexto: ADR 0024 (presupuesto), 0034 (motores internos).

## Problema

Con `LLM_PROVIDER=deepseek`, el solo arranque del backend gastó dinero: el reconciliador encoló y ejecutó trabajos que nadie había pedido (USD 0,003162, conservado en el registro). Además, cada base de datos solo veía su propio gasto.

## Decisión

1. **`AI_REAL_EXECUTION=off|manual|automatic`, por defecto `off`.** `off`: ninguna llamada real. `manual`: solo lo que pide una persona con sesión. `automatic`: también eventos automáticos, recuperados y reintentos.
2. **Un único punto de control**, `deepseek.service.js`, antes de reservar o enviar. «Lo pidió una persona» solo lo marca `attachAccessContext` (`initiator`); los contextos del sistema no lo llevan.
3. **Cuatro situaciones distinguibles:** recuperación de pendientes (siempre permitida, no consume); procesamiento simulado (`LLM_PROVIDER=simulated`, no necesita autorización); ejecución real autorizada (`manual`); ejecución automática real autorizada (`automatic`).
4. **Sin autorización el trabajo no se pierde:** queda `queued` con motivo `AWAITING_AUTHORIZATION`, sin consumir intentos (migración `20261218000001`). Uno pedido en línea queda `skipped` y reabrible. La pantalla lo dice y no muestra resultado nuevo. Nunca se sustituye por el simulador.
5. **La autorización de una persona vive en memoria del proceso** y cubre su cadena (DocumentCheck → ClaimAssistant). Tras un reinicio, el pendiente espera.
6. **Un resultado simulado no se considera vigente con proveedor real:** se encola uno nuevo.
7. **Tope total compartido** (`AI_TOTAL_CAP_USD=0.10`): cada reserva se anota en `%LOCALAPPDATA%\SegurIA\ai-ledger.jsonl`, de solo anexado y bajo bloqueo exclusivo. Falla cerrado si falta, no se lee o está bloqueado. Se crea una sola vez con `npm run ai:ledger -- init --confirm`, que toma como línea base el gasto verificado. Los presupuestos por base y el libro de evaluaciones se mantienen.
8. Los informes de evaluación nunca se sobrescriben; las pruebas ya no borran registros de consumo ni reinician contadores, y no pueden contactar al proveedor.

## Límites

- El libro cubre procesos de **un equipo** que usen el mismo archivo. No cubre otros equipos ni despliegues: demo y producción deben permanecer en `off`.
- Un bloqueo huérfano (`.lock`) detiene la IA real hasta que una persona lo revise.
- El tope local no es la factura del proveedor.
- En `automatic`, arrancar procesa el atraso acumulado.

## Propuesta no implementada: fuente central transaccional

Una base `seguria_ai_ledger` con una fila de presupuesto, tabla de reservas, rol propio con permisos mínimos y reserva atómica por `UPDATE … WHERE committed + amount <= cap`. Cubriría varios equipos y despliegues. Exige una segunda conexión, aprovisionamiento, respaldo y decidir dónde vive (no Supabase de demo sin autorización). Sustituiría el archivo del punto 7.

## Reversión

`AI_REAL_EXECUTION=automatic` y `AI_SHARED_LEDGER_FILE=''` devuelven el comportamiento anterior; `db:*:migrate:undo` retira el motivo nuevo.
