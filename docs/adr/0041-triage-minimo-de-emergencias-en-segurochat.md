# ADR 0041 · Triage mínimo de emergencias en SeguroChat

- Estado: **Aceptado** (2026-12-15). Ajusta el filtro de consejo médico de `social-intents.js`; no cambia la regla 2 de `CLAUDE.md` (la IA no diagnostica).
- Complementa: ADR 0032 (motor compartido) y el aviso del 911 de `assistance.service.js` (M06).

## Contexto

SeguroChat rechazaba el consejo médico («No puedo ofrecer diagnósticos…») y trataba como pregunta de póliza lo demás. Una persona que escribe «me duele el pecho y no puedo respirar» recibía, en el mejor caso, un rechazo de consejo médico y, en el peor, una consulta al modelo sobre su cobertura. M06 ya declara que SegurIA no es un servicio de emergencias y muestra el 911; el chat no lo hacía.

## Decisión

1. **El 911 va antes de cualquier otro filtro.** `classifyLocalMessage` evalúa primero el triage, antes del límite de 120 caracteres, del filtro de consejo médico y del de tema ajeno. Respuesta local de tipo `emergency`: sin modelo, sin cuota, sin consentimiento de IA y sin citas.
2. **Mensaje fijo:** llamar al 911 (Costa Rica) o acudir al servicio de emergencias más cercano; SegurIA no despacha asistencia ni da indicaciones clínicas; después, avisar a la aseguradora y conservar facturas. No diagnostica, no receta, no menciona coberturas ni promete pagos, y no cita plazos de la póliza.
3. **Detección por patrones de situación aguda en primera persona o presente** (dolor de pecho, no poder respirar, atragantamiento, desmayo o pérdida del conocimiento, convulsión, sangrado intenso, sospecha de infarto, derrame, sobredosis o intoxicación, accidente grave, «tengo una emergencia», petición de ambulancia). Una variante de **autolesión** usa un texto propio y menciona solo el 911: no se inventan líneas de ayuda que no se hayan validado.
4. **Las preguntas de póliza no activan el triage.** «¿Mi seguro cubre emergencias?», «¿cubre un infarto?» o «mi papá tuvo un infarto el año pasado, ¿cómo pido el reembolso?» siguen su camino normal: sin señal de inmediatez (ahora, ya, urgente, ayuda, ambulancia, no responde…) y con vocabulario de póliza, el triage se omite.
5. El estado de la respuesta es `answered`; el tipo `emergency` se agrega a `LocalReplyKind`.

## Consecuencias

- **Limitación principal:** la detección es por patrones y puede no reconocer una emergencia escrita de otra forma (falso negativo); no sustituye al servicio de emergencias ni garantiza detectarlas todas. También puede activarse con una frase ambigua (falso positivo), lo que se considera aceptable frente al riesgo contrario.
- Cada patrón nuevo debe acompañarse de casos positivos y de preguntas de póliza que no deban activarlo (`chat-emergency-triage.test.js`).
- No se registran ni guardan datos clínicos: el intercambio se guarda como el resto de respuestas locales del chat.
- Queda pendiente validar con la responsable el texto del mensaje de autolesión y si procede agregar una línea de ayuda oficial.
