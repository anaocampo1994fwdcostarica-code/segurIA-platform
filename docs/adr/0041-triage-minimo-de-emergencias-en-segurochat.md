# ADR 0041 · Triage de emergencias, accidentes y atención urgente en SeguroChat

- Estado: **Aceptado** (2026-12-15). Ajusta el filtro de consejo médico de `social-intents.js`; no cambia la regla 2 de `CLAUDE.md` (la IA no diagnostica ni indica tratamientos).
- Complementa: ADR 0032 (motor compartido) y el aviso del 911 de `assistance.service.js` (M06).

## Contexto

SeguroChat rechazaba el consejo médico («No puedo ofrecer diagnósticos…») y trataba lo demás como pregunta de póliza. Una persona que escribe «me duele el pecho y no puedo respirar» recibía, en el mejor caso, un rechazo de consejo médico y, en el peor, una consulta al modelo sobre su cobertura. M06 ya declara que SegurIA no es un servicio de emergencias y muestra el 911; el chat no lo hacía.

## Decisión

1. **El triage va antes de cualquier otro filtro.** `classifyLocalMessage` lo evalúa primero, antes del límite de 120 caracteres y de los filtros de consejo médico y de tema ajeno. Las respuestas son **locales: sin modelo, sin cuota, sin consentimiento de IA y sin citas**, y se guardan como el resto de respuestas locales del chat.
2. **Cuatro respuestas, todas con el pie «Ante peligro inmediato llame al 911.»:**
   - `emergency` (situación aguda): llamar al 911 o acudir a emergencias; SegurIA no despacha asistencia ni da indicaciones clínicas.
   - `emergency` por **autolesión**: tono cálido y breve; primero el 911 si hay peligro inmediato; luego la línea gratuita «Aquí Estoy» (800-AQESTOY, 800-2737869), aclarando que **no atiende las 24 horas** y que fuera de su horario, o ante peligro, se llame al 911. No se citan horarios exactos porque las fuentes difieren.
   - `accident_howto` («tuve un choque, ¿qué hago?»): seguridad primero (ponerse a salvo y señalizar), 911 si hay heridos o peligro, y enlaces a Mis reembolsos, Asistencias y Red de atención. **El contacto de la aseguradora solo se muestra si hay uno verificado**: viene de `contactsForPolicy` (directorio publicado, verificado y vigente de la aseguradora vinculada a esa póliza) y su rol debe ser de siniestros, reclamaciones, asistencia, aseguradora, emergencia o cabina. Si no hay, el texto dice «No hay un número verificado de su aseguradora en sus datos.» No se inventa ni se deduce un número.
   - `urgent_care` («tengo fiebre muy alta y necesito un médico»): buscar atención médica, señales de alarma genéricas que requieren urgencias o el 911 (dificultad para respirar, dolor fuerte en el pecho, convulsiones, confusión, rigidez de cuello, pérdida de conciencia) y enlace a Red de atención. **Sin diagnóstico ni medicamentos**, con la nota visible de que el texto está **pendiente de validación por una persona responsable**.
3. **Detección por patrones de situación aguda en primera persona o presente.** Una señal grave (dolor de pecho, no poder respirar, desmayo, convulsión, sangrado, heridos…) gana siempre sobre `accident_howto` y `urgent_care`. `accident_howto` exige un evento vial ya ocurrido y una petición de pasos; `urgent_care`, un síntoma presente y la búsqueda de un médico.
4. **Las preguntas de póliza no activan el triage.** «¿Mi seguro cubre emergencias?», «¿qué cubre si tengo un choque?» o «me duele un poco la cabeza, ¿qué me cubre?» siguen su camino normal: con vocabulario de póliza y sin señal de inmediatez (ahora, ya, urgente, ayuda, ambulancia, no responde…), el triage se omite.
5. Los enlaces viajan en `links` de la respuesta y la interfaz solo enlaza rutas internas.

## Fuentes de la línea «Aquí Estoy»

- Línea telefónica gratuita del Colegio de Profesionales en Psicología de Costa Rica para atención de crisis emocionales; 800-AQESTOY equivale a 800-2737869. Consultada el 2026-12-15 en [Find A Helpline](https://findahelpline.com/organizations/linea-aqui-estoy-del-colegio-de-profesionales-en-psicologia) y en el [Directorio de la UCR (agosto 2026)](https://obs.ucr.ac.cr/wp-content/uploads/2026/08/Directorio-agosto-2026.pdf).
- Las fuentes describen un horario de oficina (lunes a viernes) y no 24 horas; otras guías institucionales (MEP, UTN) listan números distintos del Colegio. **Antes de la demo conviene confirmar el número y el horario con el propio Colegio.**

## Consecuencias

- **Limitación principal:** la detección es por patrones y puede no reconocer una emergencia escrita de otra forma (falso negativo); no sustituye al servicio de emergencias. También puede activarse con una frase ambigua (falso positivo), aceptable frente al riesgo contrario.
- Los textos de salud (`urgent_care` y los avisos de emergencia) están **pendientes de validación por una persona responsable**; el de `urgent_care` lo declara en pantalla.
- Cada patrón nuevo debe acompañarse de casos positivos y de preguntas de póliza que no lo activen (`chat-emergency-triage.test.js`). Las evaluaciones simuladas SOC-07 a SOC-11 (`evals/cases-social`) cubren los casos; **no se ejecutaron en esta tarea** (requieren la base de pruebas), pero sus mensajes se comprueban en las pruebas unitarias contra la respuesta real.
- No se registran datos clínicos fuera del propio intercambio cifrado del chat.
