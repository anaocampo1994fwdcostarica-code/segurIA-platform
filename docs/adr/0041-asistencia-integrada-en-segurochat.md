# ADR 0041 · Asistencia integrada en SeguroChat

- Estado: **Aceptado** (2026-12-15) para la versión mínima descrita en «Implementado ahora»; el trabajo futuro no está aprobado. Consolida en una sola rama (`feature/chat-triage-emergencias`) dos implementaciones paralelas del triage.
- Complementa: ADR 0002 (911 primero en emergencias en Costa Rica), ADR 0034 (agentes como motores internos), ADR 0037 (lectura determinista) y ADR 0038 (clasificación de los ocho agentes).
- Nota de numeración: el 0040 lo ocupa «Vínculo explícito de la póliza con una aseguradora» (ya en `develop`), por eso este ADR es el 0041.

## Contexto

RF-08/HU-08 (M06 «SegurIA Asistencia») pide consultar guías de los cinco ramos, con prioridad al servicio local de emergencias (911 en Costa Rica) y sin revelar datos privados. Ningún RF, RNF, HU ni ADR exige el ítem de menú «Asistencias» ni la ruta `/asegurado/asistencia`: lo que se exige es la capacidad.

Antes de este ADR SeguroChat no detectaba emergencias. Ante «tengo fiebre muy alta» el filtro de consejo médico (`MEDICAL_ADVICE`) responde «fuera de alcance» y no menciona el 911. Tampoco consulta el módulo `assistance`: su intent `network` solo enlaza a la Red de atención.

## Decisión

SeguroChat orquesta y presenta; `assistance` sigue siendo la fuente de las guías, los contactos y la red. Los agentes siguen siendo motores independientes. La seguridad ante una emergencia es determinista: sin modelo, sin consentimiento de IA, sin cuota y sin póliza.

**No se retira nada por ahora:** se conservan la ruta `/asegurado/asistencia` y su ítem de menú «Asistencias». Quitarlo requeriría una enmienda al ADR 0038 que no se propone todavía.

## Implementado ahora (versión mínima)

1. **Triage por reglas** (`assistance-triage.js`) que corre **antes** del filtro médico y de los mensajes sociales, y antes del límite de mensajes de la conversación. Intents: `emergency_medical`, `accident_howto`, `urgent_care` y `self_harm`. Una pregunta de póliza sin urgencia («¿cubre un choque?», «¿cubre un infarto?», «mi papá tuvo un infarto el año pasado, ¿cómo pido el reembolso?», «me duele un poco la cabeza, ¿qué me cubre?») no se clasifica y sigue su camino. Una señal grave gana sobre `accident_howto` y `urgent_care`. «Infarto», «derrame» o «sobredosis» solo cuentan si se dicen en presente. El triage evalúa mensajes de hasta 800 caracteres, el máximo que admite el esquema.
2. **Respuestas deterministas**, con el pie «Ante peligro inmediato llame al 911.» en toda respuesta de salud o accidente:
   - **Emergencia médica:** 911 primero; nunca medicamentos ni diagnóstico.
   - **Autolesión:** tono cálido y breve; primero el 911 si hay peligro inmediato; luego la línea gratuita «Aquí Estoy» del Colegio de Profesionales en Psicología de Costa Rica (800-AQESTOY, 800-2737869), aclarando que **no atiende las 24 horas** y que fuera de su horario, o ante peligro, se llame al 911. No se citan horarios exactos porque las fuentes difieren.
   - **Choque:** seguridad, 911 si hay heridos, el contacto de la aseguradora **solo** si existe uno activo con teléfono, fuente, fecha de la fuente y verificación y con rol de asistencia, siniestros, emergencia, reclamaciones o cabina («24» solo cuenta como horario: «24 h», «24 horas», «24/7»). Si no: «No hay un número verificado de su aseguradora en sus datos.» Enlaces a Mis reembolsos, Asistencias y Red de atención.
   - **Fiebre o urgencia:** buscar atención, señales de alarma genéricas (dificultad para respirar, dolor fuerte en el pecho, convulsiones, confusión, rigidez de cuello, pérdida de conciencia, sangrado abundante) con «llame al 911», y enlace a la Red de atención. Sin diagnóstico ni medicamentos; si se los piden, lo dice.
3. **Registro** en `ai_interactions` con `engine: 'assistance-playbook.v1'`, `promptVersion: 'sin-llamada'` y sin modelo. No se guarda el texto del titular en esa fila.
4. **Sin póliza:** `POST /api/ai/emergency-triage` responde sin conversación, sin consentimiento y sin cuota, y devuelve `reply: null` si el mensaje no es una emergencia. En una conversación existente el triage corre antes del límite de mensajes y **no toma el candado de «consulta en proceso»**: una emergencia no espera a la consulta anterior.
5. **Límite por minuto.** `consumptionChat` exime del límite de IA solo a los mensajes del chat que el triage clasifica (se responden sin modelo y no consumen proveedor). `consumption` no se modificó: en las demás rutas un campo `message` no esquiva la cuota (prueba `consumption-limit.test.js`). El endpoint sin póliza tiene su propio límite de 60 por minuto.
6. **Interfaz mínima:** `AssistantAnswer` destaca el 911 y enlaza solo rutas internas. Sin rediseño.
7. **Pruebas y evals:** unitarias del triage y del límite, integración del endpoint, y la suite de evals `asistencia` (7 casos, simulada). La clasificación de los casos nuevos también se comprueba en pruebas unitarias.

### Datos de demo

La central de asistencia 24/7 de «SegurVida Costa Rica S.A. (ficticia)» es un proveedor y un contacto **ficticios** (rol «Asistencia y siniestros 24/7 (ficticio)», número inventado) cargados con `generar-sql-proveedores.js --solo=asistencia`, para que en la demo «tuve un choque» muestre un contacto. Requiere que la póliza esté vinculada a esa aseguradora (ADR 0040).

### Fuentes de la línea «Aquí Estoy»

- Línea telefónica gratuita del Colegio de Profesionales en Psicología de Costa Rica para atención de crisis emocionales; 800-AQESTOY equivale a 800-2737869. Consultada el 2026-12-15 en [Find A Helpline](https://findahelpline.com/organizations/linea-aqui-estoy-del-colegio-de-profesionales-en-psicologia) y en el [Directorio de la UCR (agosto 2026)](https://obs.ucr.ac.cr/wp-content/uploads/2026/08/Directorio-agosto-2026.pdf).
- Las fuentes describen un horario de oficina (lunes a viernes) y no 24 horas; otras guías institucionales (MEP, UTN) listan números distintos del Colegio. **Antes de la demo conviene confirmar el número y el horario con el propio Colegio.**

### Limitaciones conocidas

- **Señales de alarma y textos de salud:** el listado es genérico y **está pendiente de validación por una persona responsable**. No cita fuentes clínicas porque ninguna se ha verificado.
- El triage es por reglas: una emergencia expresada con otras palabras no se detecta (falso negativo) y cae en el flujo normal, y una frase ambigua puede activarlo sin necesidad (falso positivo; se acepta frente al riesgo contrario). Por eso toda respuesta de salud o accidente repite el 911. No sustituye al servicio de emergencias.
- La pantalla del chat aún no llama a `/api/ai/emergency-triage`: sin póliza no hay conversación y el chat no se puede abrir. El endpoint queda listo para que la interfaz lo use.
- La exención del límite permite enviar sin tope mensajes que el triage clasifica; no consumen proveedor, pero sí escriben una fila de `ai_interactions` y un intercambio del chat.
- No hay catálogo de números de emergencia por país: solo Costa Rica/911.
- Las pruebas de integración y los evals no se ejecutaron en la tarea de consolidación (requieren la base de pruebas).

## Trabajo futuro (no aprobado)

- Delegar en `coverage_ai` y `exclusion_ai` desde el playbook de choque para citar las coberturas aplicables, y en `claim_assistant` si hay reclamación, solo con consentimiento y presupuesto.
- Documentos y pasos de la reclamación desde artículos `procedure` de `knowledge`.
- Herramienta del chat para leer `assistance` (guías, contactos, Red de atención) también en el camino con modelo.
- Tarjetas de contacto y proveedor en el chat; llamar al endpoint sin póliza desde el botón flotante.
- Catálogo de números de emergencia por país (viaje).
- Evaluar con una persona responsable el texto clínico y, si procede, citar una fuente institucional verificada.
- Enmienda al ADR 0038 si se decide retirar el ítem «Asistencias» del menú.

## Consecuencias

- Una emergencia nunca espera a la IA, al consentimiento ni a la cuota; el costo por consulta es cero.
- Se mantiene la regla de no inventar números ni proveedores (arquitectura §13).
- No cambian permisos, el modelo de datos ni los agentes.
