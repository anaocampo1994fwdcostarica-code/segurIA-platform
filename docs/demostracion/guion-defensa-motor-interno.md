# Guion de defensa técnica · Agentes como motores internos (9 de diciembre de 2026)

Complementa `guion-segundo-avance.md` (requisitos previos, cuentas y contingencias, que no se repiten) y `docs/arquitectura/28-motor-interno-de-agentes.md`. ADR 0034: **aceptado por la responsable el 2026-12-09** (ejecución posterior a la respuesta, persistente, acotada y recuperable); implementado en local y **no validado con DeepSeek**.

## 0. Qué se puede y qué no se puede afirmar

| Se puede decir | No se puede decir |
| --- | --- |
| Los agentes se activan por procesos de negocio y no por un catálogo | Que la calidad de DeepSeek en estos flujos esté validada |
| El motor, la cola, las guardas, el aislamiento y el panel funcionan de extremo a extremo **con el simulador** | Que el costo por póliza o por trámite esté medido |
| El código decide qué se guarda, qué se cita y qué se muestra | Que el modelo «razona» en CostAdvisor, DocumentCheck o FinancialInsights (su cálculo es del código) |
| La arquitectura de ejecución posterior a la respuesta, persistente, acotada y recuperable está aceptada por la responsable (2026-12-09); la orquestación automática sigue apagada por defecto en demo y producción | Que esté validada con DeepSeek, ni que su activación en demo esté autorizada |
| El evento de negocio no se pierde: se guarda en la misma transacción que el cambio (`agent_events`) y un reconciliador lo recupera tras un cierre; un trabajo desplazado no escribe (fencing) | Que esa recuperación esté probada con el proveedor real: solo con simulador |

**Modo de la demostración:** `LLM_PROVIDER=simulated` (comprobar en el panel de administración, «Motor de inteligencia artificial», que el origen sea «simulado»). Dígalo al empezar. Con `AGENT_JOBS_ENABLED` sin valor, el entorno manual tiene lo automático **activo** (solo demo y producción lo apagan). Usar la cuenta sintética `asegurado.a@example.test` con el consentimiento de IA otorgado. Datos exclusivamente sintéticos (`backend/scripts/synthetic-policy-pdf.js`).

## 1. Recorrido (≈ 20 minutos)

| Min | Proceso real | Qué hacer | Qué se observa | Qué agente actúa (decirlo tras mostrarlo) |
| --- | --- | --- | --- | --- |
| 0–2 | Entrada | En el menú del asegurado mostrar que **no hay «Agentes IA»**; escribir `/asegurado/agentes` | Redirige a «Mis pólizas» | Ninguno: los agentes no se eligen |
| 2–6 | Subir póliza → análisis → confirmar | Subir el PDF ficticio; abrir el análisis; revisar y **confirmar** | Tras confirmar, en la póliza aparecen solas «Coberturas de su póliza» y «Exclusiones, límites y plazos», con citas a página; mientras se preparan dicen «En proceso» | PolicyReader (lectura), luego CoverageAI y ExclusionAI al confirmar. Antes de confirmar la póliza muestra «Primero revise y confirme…» |
| 6–9 | Asociar documento a un trámite | En Reembolsos crear un trámite, asociar un documento; abrir el trámite | «Qué le falta entregar» y «Orientación sobre su trámite»; en Mis documentos, estado de revisión | DocumentCheck (la lista de faltantes la calcula el código), encadenado a ClaimAssistant |
| 9–11 | Cambio de estado del trámite | Cambiar el estado o marcar un requisito | Los resultados quedan «Desactualizados» o se rehacen; con estado terminal no hay más orientación | DocumentCheck → ClaimAssistant solo si cambió el estado o el cumplimiento |
| 11–13 | Finanzas | Registrar un gasto; en Finanzas pedir las observaciones | «Observaciones sobre sus finanzas»; sin gastos: «No hay información suficiente» sin llamar al modelo | FinancialInsights (solo en línea, acción del titular) |
| 13–15 | Estimación en la póliza | En la póliza pedir una estimación con monto y moneda | Cálculo exacto más explicación; sin garantía de pago | CostAdvisor (cálculo determinista; el modelo lo explica) |
| 15–16 | Asistente | Preguntar por una cobertura y luego por un gasto | El Asistente **orquesta**: delega en especialistas; muestra «Cómo se obtuvo esta respuesta» | SeguroChat (único conversacional) |
| 16–18 | Panel del administrador | Entrar como `admin.plataforma@example.test`; abrir «Motor de inteligencia artificial» | Ejecuciones, trabajos, omitidos por motivo, origen simulado/real, costo, sin contenido de documentos ni conversaciones | Todos, solo agregados |
| 18–20 | Revocar consentimiento | Como asegurado, en Privacidad revocar el uso de IA; confirmar un análisis o crear un trámite | Los trabajos se omiten con «necesitamos su autorización»; lo ya guardado sigue visible; el panel cuenta el motivo | Ninguno actúa: guardas previas a la llamada |

Comprobaciones negativas rápidas (2 min, opcional): asegurado B abre una póliza o trámite de A (404); gestor o administrador llaman a una ruta `…/insights` (403); recargar pantallas no genera ejecuciones nuevas en el panel (**los `GET` nunca activan IA**).

## 1 bis. Evidencia de agentes en procesos reales: cola persistente, bandeja de salida y fencing (3 minutos)

Mensaje central: los agentes no son botones; son motores que trabajan **después** de un proceso de negocio y que no pierden trabajo si algo falla. Mostrar, en el panel «Motor de inteligencia artificial» (administrador) y con la pantalla del proceso, lo siguiente (todo con simulador):

| Qué decir | Qué mostrar | Evidencia técnica |
|---|---|---|
| El evento y el cambio se guardan **juntos** | Tras confirmar un análisis o crear un trámite, el panel cuenta trabajos «en cola» o «ejecutados» sin que el titular los pida | `agent_events` se escribe en la transacción del servicio de dominio (`agent-outbox.service`, `orchestration/outbox.js`); si la transacción falla, no hay evento |
| Aunque el servidor cierre entre el commit y el encolado, el trabajo no se pierde | Reiniciar el backend: al arrancar, el reconciliador convierte lo pendiente en trabajos (solo titulares con consentimiento y hechos de menos de 24 h) | `bootstrap()` + `reconciler.js`; migración `20261217000002` |
| La cola es **persistente y acotada**, no un demonio | El panel muestra cola, ejecutados y omitidos por motivo; cada vaciado procesa pocos trabajos y termina | `agent_jobs`, `SKIP LOCKED`, `AGENT_JOBS_DRAIN_BATCH`, máximo 3 intentos |
| Un trabajo lento o caído no pisa a otro ni deja resultados dobles | Explicarlo; no se puede forzar en vivo sin riesgo | Arrendamiento de 90 s con `lease_token` (fencing): un trabajo desplazado no escribe estado ni resultado y no vuelve a llamar al modelo |
| Cada trabajo se traza hasta su ejecución | En el panel, ejecuciones por agente, herramientas usadas y costo; sin contenido | `agent_jobs.run_id` -> `agent_runs` -> `ai_provider_attempts` |
| El gasto está acotado y conciliado | Presupuesto restante en el panel | Tope total 0,10; remanente 0,024793; libro externo descontado; reserva por ejecución sin cambios (`24` §6.3) |

No se afirma que la recuperación o el costo estén medidos con DeepSeek: son pruebas con simulador. La validación real está planificada y **no ejecutada** (requiere autorización independiente de la responsable).


## 2. Qué decide el modelo y qué decide el código

| Decide el modelo (acotado) | Decide el código (siempre) |
| --- | --- |
| Qué herramienta de solo lectura consultar en cada turno, o si cerrar o abstenerse | Qué eventos activan IA (lista cerrada) y para quién (propiedad en servidor) |
| Qué cláusulas leer o buscar y cómo redactar la explicación | Si hay consentimiento, cuota, presupuesto y fuentes **antes** de llamar al modelo |
| Si pedir aclaración | Cuántas decisiones, herramientas, tokens y USD puede gastar |
| | Si la cita es literal y de una página realmente leída; las cifras contra lo calculado; el lenguaje prohibido |
| | Los faltantes de DocumentCheck, el cálculo de CostAdvisor y los totales de FinancialInsights |
| | Qué se guarda, cuándo un resultado está desactualizado y cuándo se omite o falla un trabajo |
| | Confirmación humana de las cláusulas antes de que CoverageAI y ExclusionAI las usen |

## 3. Preguntas de defensa

1. **¿Dónde está el «agente» si todo se dispara por eventos?** El evento solo decide *cuándo*; dentro del motor el modelo elige herramientas turno a turno. El código no conoce la secuencia de antemano.
2. **¿Por qué Coverage y Exclusion esperan a la confirmación?** Solo leen cláusulas vigentes (ADR 0033); una cláusula pendiente puede reemplazarse y una cita sobre ella dejaría de resolver.
3. **¿Eso no es «segundo plano»?** `CLAUDE.md` excluye demonios, temporizadores propios y bucles sin evento; **la responsable autorizó expresamente el 2026-12-09** los motores internos activados por eventos con ejecución posterior a la respuesta, persistente, acotada y recuperable (ADR 0034, punto 7). No hay demonio ni temporizador: cada vaciado lo inicia un evento o el arranque, procesa pocos trabajos y termina, y una continuación acotada procesa lo que quede.
4. **¿Qué pasa si el servidor se cae a mitad de un trabajo o entre el commit y el encolado?** El evento ya está en `agent_events` (misma transacción): al arrancar, `bootstrap()` y el reconciliador lo convierten en trabajos. Un trabajo `running` cuyo arrendamiento (90 s) venció se recupera y, con el token de cerco (`lease_token`), el ejecutor antiguo no puede escribir estado ni resultado. Máximo 3 intentos. Un trabajo en línea huérfano no se reanuda: queda como fallido y el titular pulsa «Actualizar».
5. **¿Cómo evita gastar de más?** Lista cerrada de eventos, huella de entrada y caché del resultado vigente, consentimiento en tres puntos, cuota diaria más un tope automático (12), reserva de presupuesto y un interruptor (`AGENT_JOBS_ENABLED`, apagado por defecto en demo y producción).
6. **¿Y si el titular revoca el consentimiento?** Se cancelan los trabajos en cola y la guarda de cada decisión detiene el que esté en marcha.
7. **¿Por qué Finanzas y la estimación no usan la cola?** Su entrada (filtros, escenario) no se almacena en `agent_jobs`, por privacidad; el titular espera el resultado y se ejecutan en línea.
8. **¿Qué ve el administrador?** Solo conteos y códigos: ni contenido, ni conversaciones, ni memoria, ni prompts, ni titulares.
9. **¿Esto está validado con DeepSeek?** **No.** Todo está probado con el simulador. La validación real está planificada por procesos de negocio, acotada por el remanente (USD 0,024793) y **no ejecutada**; requiere autorización independiente (ver `docs/auditoria/calidad/2026-12-09-motor-interno-agentes.md`).
10. **¿Qué significa el 64/64 de la evaluación?** Que el motor ejecuta sus controles con un simulador escrito por el equipo; no mide la calidad del modelo real (`24` §4).
11. **¿Qué limita el bucle y qué es `RECOVERY_LIMIT`?** Hasta 3 turnos de corrección no consumen los pasos propios del agente, pero sí el tope global de 7 decisiones. No es un tope duro. Se analizó (`28` §13) y no se cambió.
12. **¿Cómo cubre esto los RF-29 a RF-36?** Mantiene los criterios de aceptación de cada historia; cambia el modo de activación. La palabra «ejecutar» del anteproyecto se cubre con las acciones explícitas (`28` §19). **Criterio a confirmar con el profesor:** si la rúbrica exige ejecución directa de cada agente por el asegurado.
13. **¿Y el perfil gestor?** Sin cambios: no accede a estas rutas ni a pólizas individuales.

## 4. Si algo falla en vivo

| Problema | Respuesta |
| --- | --- |
| Un análisis sigue «En proceso» | Mostrar el panel: trabajos en cola y omitidos; recargar no lo acelera (nada se activa con un `GET`). Pulsar «Actualizar» |
| «No está activo» o «autorización» | Revisar consentimiento de IA y `AGENT_JOBS_ENABLED`; es el comportamiento diseñado |
| Presupuesto agotado | Mostrar los resultados guardados; subir el presupuesto es decisión de la responsable |
| Nada aparece tras confirmar | Probar «Actualizar»; comentar la guarda que lo omitió en el panel |

No usar DeepSeek en vivo en la defensa: su validación no está autorizada.
