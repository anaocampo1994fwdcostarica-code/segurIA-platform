# ADR 0039 · Validación de respuestas de agentes: promesas, no vocabulario

- Estado: **Aceptado** (2026-12-15). Ajusta la implementación de la regla 2 de `CLAUDE.md` («nunca aprueba, garantiza, diagnostica ni calcula montos»); la regla no cambia.
- Complementa: ADR 0032 (motor compartido) y ADR 0034 (activación por eventos).

## Contexto

En la demo, con un análisis confirmado de la póliza sintética, CoverageAI terminó `blocked_by_validator`, ExclusionAI `insufficient_info` y ClaimAssistant `blocked_by_validator`, todas tras llamar al proveedor y con cero citas. Los datos de la base (herramientas ejecutadas, `stop_reason = final`, tokens) mostraban que el modelo había encontrado las cláusulas y que la respuesta terminaba sin puntos válidos. **Causa probable, no demostrada:** el descarte pudo ocurrir en la validación posterior (que es lo que este ADR corrige), pero el resultado se guarda cifrado y las corridas de esa tarde no registraban el motivo, de modo que no se puede distinguir de una variación de la respuesta del modelo.

La validación prohibía palabras sueltas (`diagnostic*`, `aprobad[oa]s?`) y rechazaba **toda la respuesta** si un solo punto las contenía. Una póliza médica las usa de forma legítima («Diagnóstico ambulatorio en red», «continuidad aprobada por escrito», «el pago aprobado se realizará…»). Además, una cifra dicha con palabras («₡12 millones») o una referencia estructural («cláusula 15») hacía caer el punto por no figurar literalmente en la cita.

## Decisión

1. **Lenguaje prohibido por patrones de promesa.** Se bloquea que la IA resuelva o prometa: «está/queda/será aprobado», «su reclamo aprobado», «aprobamos», «garantizamos», «le pagarán», «sin duda está cubierto», «su diagnóstico es…», el verbo diagnosticar en primera persona. Una negación inmediata («no garantiza», «no puedo garantizar») exime la frase. El vocabulario descriptivo de la póliza se permite.
2. **Descarte por punto.** Un punto con una promesa se omite y el resto se conserva, con la nota «Se omitió un punto…». Solo si todos los puntos verificables la contienen, el resultado es `blocked_by_validator`.
3. **Cifras.** Se aceptan importes dichos con palabras («12 millones», «600 mil») y referencias a la estructura del documento («cláusula 15», «página 5») sin ampliar los importes admitidos: todo importe debe constar en la cita.
4. **Las citas siguen siendo literales.** Sin cambios en `verifyCitations`.
5. **Observabilidad sin contenido.** Cada corrida registra en `agent_runs.steps` un paso `validation` con cantidades: recibidos, conservados y descartados por `citation_not_verified`, `number_unsupported` o `forbidden_language`, más el desenlace declarado. Nunca textos ni citas.

## Consecuencias

- Menos falsos rechazos en cobertura, exclusiones y trámites; la IA sigue sin aprobar, garantizar ni diagnosticar.
- La lista de patrones es deliberadamente conservadora: una frase ambigua se sigue bloqueando. Cada patrón nuevo debe acompañarse de casos permitidos y bloqueados en `agent-validation-demo-policy.test.js`.
- La causa exacta del rechazo de las corridas de la demo del 15/12 no se puede reconstruir (el resultado se guarda cifrado). Este cambio es **preventivo**: elimina falsos rechazos que el vocabulario de una póliza médica hace posibles y comprobables con pruebas, pero no se probó que fueran la causa de aquellos fallos.
- **Evidencia de la verificación del 15/12 (demo publicada, código ya desplegado).** Las tres corridas con validación nueva (CoverageAI, ExclusionAI y SeguroChat) terminaron `answered` con citas y **0 puntos descartados** por cualquiera de los tres motivos: las reglas nuevas no tuvieron que rescatar nada. Además, las mismas preguntas ya habían salido bien con el código anterior (ExclusionAI a las 14:02 y CoverageAI a las 14:25), lo que apunta a que parte de los fallos de la tarde pudo deberse a variación del modelo y no solo a la validación.
- Si un agente vuelve a terminar sin puntos, el paso `validation` de `agent_runs.steps` indica por motivo cuántos se descartaron (`forbidden_language`, `number_unsupported`, `citation_not_verified`) y permite distinguir entre una validación demasiado estricta y una respuesta sin material.
