# ADR 0041 · Asistencia integrada en SeguroChat

- Estado: **Propuesto** (2026-12-15). La versión mínima descrita en «Implementado ahora» está en la rama `fix/asistencia-triage-emergencia`; el resto es trabajo futuro y no está aprobado.
- Complementa: ADR 0002 (911 primero en emergencias en Costa Rica), ADR 0034 (agentes como motores internos), ADR 0037 (lectura determinista) y ADR 0038 (clasificación de los ocho agentes).
- Nota de numeración: el 0040 lo ocupa «Vínculo explícito de la póliza con una aseguradora» (ya en `develop`), por eso este ADR es el 0041.

## Contexto

RF-08/HU-08 (M06 «SegurIA Asistencia») pide consultar guías de los cinco ramos, con prioridad al servicio local de emergencias (911 en Costa Rica) y sin revelar datos privados. Ningún RF, RNF, HU ni ADR exige el ítem de menú «Asistencias» ni la ruta `/asegurado/asistencia`: lo que se exige es la capacidad.

Hoy SeguroChat no detecta emergencias. Ante «tengo fiebre muy alta» el filtro de consejo médico (`MEDICAL_ADVICE`) responde «fuera de alcance» y no menciona el 911. Tampoco consulta el módulo `assistance`: su intent `network` solo enlaza a la Red de atención.

## Decisión

SeguroChat orquesta y presenta; `assistance` sigue siendo la fuente de las guías, los contactos y la red. Los agentes siguen siendo motores independientes. La seguridad ante una emergencia es determinista: sin modelo, sin consentimiento de IA, sin cuota y sin póliza.

**No se retira nada por ahora:** se conservan la ruta `/asegurado/asistencia` y su ítem de menú «Asistencias». Quitarlo requeriría una enmienda al ADR 0038 que no se propone todavía.

## Implementado ahora (versión mínima)

1. **Triage por reglas** (`assistance-triage.js`) que corre **antes** del filtro médico y de los mensajes sociales. Intents: `emergency_medical`, `accident_howto` y `urgent_care`. Una pregunta de póliza sin urgencia («¿cubre un choque?») no se clasifica y sigue su camino.
2. **Respuestas deterministas** con 911 primero y el pie «Ante peligro inmediato llame al 911.» en toda respuesta de salud o accidente:
   - Choque: seguridad, 911 si hay heridos, el contacto de la aseguradora **solo** si existe uno activo con teléfono, fuente, fecha de la fuente y verificación (si no: «No hay un número verificado de su aseguradora en sus datos.») y enlaces a Mis reembolsos, Asistencias y Red de atención.
   - Fiebre o urgencia: buscar atención, señales de alarma genéricas, 911 y enlace a la Red de atención.
   - Nunca diagnostica ni recomienda medicamentos; si se los piden, lo dice.
3. **Registro** en `ai_interactions` con `engine: 'assistance-playbook.v1'`, `promptVersion: 'sin-llamada'` y sin modelo.
4. **Sin póliza:** `POST /api/ai/emergency-triage` responde sin conversación, sin consentimiento y sin cuota, y devuelve `reply: null` si el mensaje no es una emergencia. En una conversación existente el triage corre también antes del límite de mensajes.
5. **Interfaz mínima:** `AssistantAnswer` destaca el 911 y enlaza solo rutas internas. Sin rediseño.
6. **Pruebas:** unitarias del triage, integración del endpoint y la suite de evals `asistencia` (4 casos, simulada).

### Limitaciones conocidas

- **Señales de alarma:** el listado es genérico y **está pendiente de validación por una persona responsable**. No se cita ninguna fuente, porque ninguna se ha verificado.
- El triage es por reglas: una emergencia expresada con otras palabras no se detecta y cae en el flujo normal. Por eso toda respuesta de salud o accidente repite el 911.
- La pantalla del chat aún no llama a `/api/ai/emergency-triage`: sin póliza no hay conversación y el chat no se puede abrir. El endpoint queda listo para que la interfaz lo use.
- El límite por minuto (`AI_RATE_LIMIT_PER_MINUTE`) sigue aplicando a los mensajes de una conversación; no aplica al endpoint sin póliza.
- No hay catálogo de números de emergencia por país: solo Costa Rica/911.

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
