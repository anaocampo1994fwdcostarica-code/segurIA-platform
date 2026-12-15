# Mis beneficios: rediseño según el objetivo visual (11 de diciembre de 2026)

## Qué cambia
- Encabezado azul con aseguradora, producto, póliza enmascarada y vigencia tomados del PDF vigente (`documentData`). Si el documento no lo dice: «No consta en el documento». Desaparecen «Aseguradora no registrada», «Sin confirmar» y «No consta la vigencia» cuando el dato existe.
- Tres indicadores: Beneficios contratados (leídos del PDF, sin los opcionales), Con seguimiento (con usos registrados) y Pendientes de confirmar (resolución contractual existente).
- Una tarjeta por beneficio: ícono, nombre, límite, «% Cobertura», Contratadas / Utilizadas / Disponibles estimadas con barra (solo si el límite es un número de sesiones o usos), «Cita verificada · página N» y «Ver condiciones».
- Estado vacío con «Analizar mi póliza». La confirmación de cláusulas queda como paso opcional.

## Origen de los datos
- Nuevo `GET /api/ai/policies/:policyId/versions/:versionId/benefits` (solo titular, 404 si es ajeno): relee el PDF con el lector determinista (`benefit-overview.js`), une las filas partidas por el salto de línea y no llama a ningún modelo ni guarda nada. Comparte el límite `pageReads`.
- El análisis guardado de la póliza demo (modo simulado) solo traía 14 cláusulas y ningún beneficio de la tabla; por eso la pantalla no podía depender de él.
- Cobertura: porcentaje explícito del beneficio si existe; si no, 100 − coaseguro indicado para ese beneficio; «sin coaseguro»/«sin costo» si el documento lo dice; y, si no, la derivada del coaseguro de la póliza (solo si el PDF rotula red y fuera de la red) con la etiqueta «según el coaseguro de su póliza».
- Utilizadas: suma de `benefit_usages` del titular para el `policy_benefit` contratado cuyo nombre coincide. Disponibles = contratadas − utilizadas, solo en límites de conteo.

## Límites conocidos
- Registrar usos exige un `policy_benefit` con evidencia contractual; los beneficios leídos solo del PDF muestran «Utilizadas 0» y el diálogo lo explica.
- Se retiró de esta pantalla la consulta por otra fecha y el bloque «Orientación» (CoverageAI/ExclusionAI); no se tocó su backend.
- La coincidencia por nombre entre PDF y `policy_benefits` es literal/por inclusión.
- No se modificó `.env`, `LLM_PROVIDER`, `AI_REAL_EXECUTION`, migraciones ni datos de `seguria_manual`.
