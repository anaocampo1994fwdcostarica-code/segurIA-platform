# Preanálisis de cobertura: diseño aprobado y funcional (11 de diciembre de 2026)

## 1. Causa de la pantalla anterior
`PreAnalysisPage` solo mostraba una descripción, los selectores técnicos de póliza y versión y un botón «Abrir preanálisis de esta póliza» que enviaba a Analizar mi póliza. No consultaba nada ni entregaba un resultado: era un enlace, no un módulo, y repetía lo que ya hace Analizar mi póliza.
Los agentes existentes no se podían invocar desde una consulta suelta: DocumentCheck y ClaimAssistant leen un **trámite** (`loadClaim`, `claimItems`, `requirementEvidence`) y se disparan por eventos del trámite, y CoverageAI/ExclusionAI leen las cláusulas **confirmadas** del análisis guardado. El análisis guardado de la póliza demo (modo simulado) trae 14 cláusulas sin beneficios ni requisitos; la lectura directa del PDF sí los encuentra.

## 2. Qué se hizo
- **Lectura y aplicación** (`preanalysis.js`, sin modelo, sin persistir, sin crear trámites): reutiliza la lectura del PDF de Mis beneficios (commit 1d17271) y el lector determinista para aplicar a **una situación** (servicio, etapa, fecha, descripción) lo que el documento dice: beneficio o mención relacionada, exclusiones y períodos de espera que nombran el servicio, autorización previa (plazo y posible reducción), orden médica, documentos del reclamo (contrastados por nombre de archivo con Mis documentos), pagos según la red, pasos en orden y plazos. Cada afirmación lleva página y cita literal verificada; lo que falta se declara en «Lo que su documento no indica».
- **Formulación**: si el servicio no figura, «No consta como beneficio específico en su póliza… no significa que no esté cubierto». Nunca aprueba ni rechaza.
- **La etapa cambia el resultado**: antes (orden médica, autorización, carnet o documentos de reembolso, plazo), después (documentos, fecha límite del reclamo, respuesta, aviso sobre la reducción si no se pidió autorización) y autorización previa (solicitud con 3 días hábiles y fecha límite estimada; admite que el procedimiento y el tiempo de respuesta no constan).
- **Endpoints** (solo titular, sin consentimiento de IA, sin migración): `GET /api/policies/:id/preanalysis-setup` y `POST /api/policies/:id/preanalysis`. El texto libre se rechaza si trae correos, teléfonos o números de identificación y se trata siempre como dato.
- **Interfaz** según las capturas: título «Preanálisis de cobertura» (también en el menú), descripción, «Propuesta interactiva con información ficticia» solo en demostración, tarjeta azul con selector discreto (prefiere la póliza con servicios y análisis confirmado), formulario directo (sin versión, sin botón intermedio, sin texto de IA), resultado en secciones con «Fuente: póliza · Página N», accesos a Estimar costos (con el servicio ya elegido), Red de atención, Reembolsos (rellena póliza, título, fecha y descripción) y SeguroChat, y el aviso fijo.
- Dependencias estrictas: Estimar costos acepta `serviceKey`, Reembolsos acepta datos de prellenado por la URL, y se retiró la prueba del botón antiguo.

### Sobre los ocho agentes
No se creó ninguno. La consulta cumple, de forma determinista, los roles del flujo (CoverageAI: coberturas aplicables; ExclusionAI: exclusiones y restricciones; DocumentCheck: requisitos y documentos aportados; PolicyReader: información contractual; ClaimAssistant: pasos y plazos) pero **no invoca esos agentes**: exigen un trámite o un análisis confirmado y su salida con el simulador no aporta nada sobre el PDF. Para respetar «sin crear trámites automáticamente» se evitó el trámite y no se llamó a ningún modelo. Si se quiere una explicación redactada por el modelo real, sería un paso aparte y autorizado.

## 3. Evidencia (navegador real, backend reiniciado, sin interceptar)
Póliza demo Vida Plena (••••0123), caso «Resonancia magnética», antes de la atención, 15/12/2026:
- **¿Está contemplado?** «“Resonancia magnética” no consta como beneficio específico en su póliza. Sin embargo, el beneficio “Exámenes de laboratorio y gabinete” lo menciona (página 3)». Cita: «Con orden médica. Resonancia y TAC requieren autorización previa.»
- **Autorización previa**: «Sí: … al menos 3 días hábiles antes de este servicio. Si no se solicita, la aseguradora puede reducir el pago en un 30 %.» Fuente página 6 (9.2).
- **Documentos para un reembolso (fuera de la red)**: formulario de reclamo completo y firmado, facturas originales, informe médico con diagnóstico y receta u orden médica, resultados de exámenes; página 6. Plazo: 90 días naturales (hasta el 15/03/2027); respuesta máxima de 15 días hábiles.
- **Pagos**: dentro de la red (carnet, deducible ₡150 000, coaseguro 10 %); fuera de la red (reembolso, deducible ₡250 000, coaseguro 30 %).
- **Pasos**: orden médica → solicitar la autorización previa → carnet en la Red Preferente o documentos si es fuera de la red → reclamo en 90 días.
- Etapa «ya recibí»: documentos, plazo de 90 días, respuesta de 15 días y aviso de la posible reducción del 30 %, sin pedir una autorización futura. Etapa «autorización previa»: solicitud con 3 días hábiles y la aclaración de que el procedimiento y la respuesta no constan.
- «Trasplante de córnea»: «no consta como beneficio específico en su póliza. Esto no significa que no esté cubierto».
- Datos personales en la descripción: «No incluya datos personales (correos, teléfonos o números de identificación)…».
- Enlaces comprobados: Estimar costos llega con el servicio elegido; Reembolsos rellena póliza, título, fecha y descripción; Red de atención abre con el servicio; SeguroChat conserva póliza y versión. Menú: «Preanálisis de cobertura», «Agentes IA» y «Notificaciones» presentes. Sin desbordes en 390 px.

## 4. Pruebas
- Nuevas: `preanalysis` (14 unitarias), `preanalysis` de integración con PDF sintético con tablas en `seguria_test` (6: servicios sin análisis previo, resonancia, etapas, servicio no encontrado, validación, aislamiento 404/403, sin registros de IA) y `preanalysis-page` del frontend (11).
- **Ya fallaban en HEAD** (verificado en checkout limpio): backend unitario `intelligence-flow`, `business-routes` y `api-exposure` (rutas ajenas sin clasificar); cobertura del backend bajo el umbral (72,7 % ramas / 77,96 % funciones; antes 72,07 / 77,64); frontend `phase-7-8-dashboards`.
- Lint, typecheck y build del frontend y lint del backend: correctos.

## 5. Limitaciones
- Depende del formato del PDF (secciones numeradas y tablas); en pólizas sin ellas el resultado se abstiene y lo dice. Las pólizas ••••1234 (sin texto) y las que no traen tabla de beneficios muestran el aviso o solo «Otro servicio».
- Mis documentos no guarda el tipo de documento: la coincidencia es por nombre de archivo y se rotula como «posible».
- La fecha límite para pedir la autorización cuenta días hábiles sin feriados.
- No se guarda la consulta (no hay historial del preanálisis) ni se crea un trámite.

## 6. Cómo probarlo
1. Backend 3001 con simulador y `AI_REAL_EXECUTION=off`, frontend en `http://localhost:5173`.
2. Ingresar como Valeria Solís → **Preanálisis de cobertura** (póliza Vida Plena ••••0123 elegida sola).
3. «Otro servicio» → «Resonancia magnética», etapa «Todavía no he recibido…», fecha 15/12/2026 → Consultar cobertura y requisitos.
4. Cambiar la etapa y repetir; probar «Trasplante de córnea» y una descripción con un correo.
5. Probar los cuatro botones de acceso.
