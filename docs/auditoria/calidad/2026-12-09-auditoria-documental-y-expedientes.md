# Auditoría del flujo documental y preparación de reembolsos — 2026-12-09

## Alcance y método

Inspección estática de la rama y del código local para identificar capacidades existentes antes de proponer cambios. No se modificó código funcional, configuración, bases de datos ni documentos fuente. No se ejecutaron suites automatizadas, no se hicieron llamadas a proveedores de IA y no se inspeccionaron documentos médicos de referencia. Los documentos mencionados en la solicitud no estaban adjuntos a este espacio; sus escenarios se consideran requisitos de aceptación y deben reproducirse con datos sintéticos.

Fuentes consultadas: `AGENTS.md`, `CLAUDE.md`, copia académica autorizada del anteproyecto, ADR 0008, 0009, 0013 y 0021, arquitectura 08 y plan 10, modelo de datos 22, matriz HU/RF del 7 de diciembre, auditoría M02/M09 y el informe de persistencia y consumo del 9 de diciembre.

## Estado verificado

- Rama: `Ana`. HEAD: `654eb7e` (`docs: registrar recuperación, abstención, validación en navegador y riesgos`), coincide con el commit base informado.
- Git muestra 354 rutas pendientes en total: 203 rastreadas modificadas y 151 rutas no rastreadas o eliminadas. No se hizo staging ni se alteró ese estado. El informe de persistencia citado también aparece como no rastreado y sus contenidos duplican la nota de cierre recibida.
- `git diff --check` no reportó errores. Git emitió advertencias de lectura del ignore global del usuario (`C:\Users\HP8D3\.config\git\ignore`); no afectan la inspección del árbol.
- No hay listener visible en los puertos 3001 o 5173 en la consulta local. Hay procesos `node`, pero no se atribuyeron a SegurIA. Por tanto, la disponibilidad manual reportada no queda verificada en esta sesión. No se iniciaron ni detuvieron procesos.
- El balance USD 0,021632 y las 1404/252/586 pruebas son datos históricos del informe, no se recalcularon. No se consultó `ai:spend` para evitar ejecutar lógica que pudiera alterar el libro. Se observó `RECOVERY_LIMIT = 3` en `agents/limits.js`; las plantillas `.env.example` y `.env.manual.example` contienen `AI_REAL_EXECUTION=off`, pero `LLM_PROVIDER=disabled`, no `simulated`. No se leyeron secretos ni archivos `.env` reales, así que el entorno manual activo no se verificó.
- La referencia de anteproyecto disponible es la copia abreviada autorizada y está rastreada. La póliza ASSA, el formulario, la autorización y las facturas/recetas no se encontraron disponibles como material adjunto identificado; no se abrió ningún archivo personal o médico.

## Hallazgos principales

| Capacidad | Estado | Evidencia local y límite comprobado |
|---|---|---|
| Guardado y descarga privada de documentos | Comprobada en código | M09 `document.service.js` y `document-storage.service.js`; almacenamiento privado, propietario/organización, hash SHA-256 y endpoint autenticado. La auditoría M02/M09 reporta pruebas previas, no repetidas aquí. |
| PDFs con texto: validación y extracción | Comprobada en código | PDF.js backend lee página por página; firma y MIME PDF, 15 MiB, 200 páginas y 1 000 000 caracteres. El texto no se persiste. |
| PDF escaneado / OCR | Ausente | Si el PDF no tiene texto, queda `needs_review` con `NO_EXTRACTABLE_TEXT`; PolicyReader reporta `DOCUMENT_WITHOUT_TEXT`. ADR 0013 y 0021 excluyen OCR. No se encontró motor OCR en dependencias examinadas. |
| Clasificación de documento | Parcial | Se clasifica por categorías de producto y privacidad (`personal_private`, `individual_policy`, `institutional_document`); no hay tipo semántico de reembolso por archivo/página ni extracción de entidades para evidencia. |
| Clasificación por página y documentos mixtos | Ausente | La extracción devuelve texto por número de página de PDF, pero no asigna tipo documental a cada página, compara identidad ni ofrece revisión de hallazgos. |
| Lectura de cláusulas | Parcial | PolicyReader utiliza agente interno y citas por página, con revisión humana y autorización de IA; opera sobre versiones de póliza con texto extraíble. No es OCR ni control determinista integral del expediente. No se invocó. |
| Seguimiento de reembolsos | Comprobada para seguimiento | M07 crea/consulta estados, requisitos, montos y documentos asociados. `/api/claims/:claimId/documents` asocia un documento privado ya existente. No presenta ni transmite el trámite a una aseguradora. |
| Carga de archivos al flujo M07 | Parcial | La interfaz `ClaimAttachDocument` selecciona un documento cargado previamente en Mis documentos. M09 acepta un PDF por carga, no JPG/JPEG/PNG. |
| Visor y previsualización | Parcial | Existe visor PDF.js frontend con navegación, zoom y descarga. No se identificó edición de expediente, miniaturas/ordenamiento documental, rotación ni exclusión de páginas en el flujo de reembolso. |
| Conversión y consolidación de expediente | Ausente | No se encontró librería de composición PDF ni endpoint/servicio de unión o conversión. La póliza puede consultarse por separado y no se añade automáticamente al trámite actual. |
| Persistencia/versionado del expediente compuesto | Ausente | Hay documentos originales inmutables y SHA-256, más asociaciones a reembolsos; falta una entidad/versión que represente el PDF compilado, su manifiesto, orden y hash propio. |
| Validaciones de negocio sobre conjunto documental | Parcial | Hay requisitos marcables, referencias de póliza/aseguradora y montos declarados/aprobados/recibidos. No se halló reconciliación determinista entre documentos, detección de duplicados por contenido ni advertencia de secuencia impresa incompleta. |
| Aislamiento entre usuarios | Comprobada estructuralmente | `AccessContext`, consultas por titular y FK compuestas de `claim_tracking_documents` prueban mismo titular para trámite, adjunto y documento. No se reejecutaron pruebas HTTP. |
| Aislamiento entre aseguradoras | Parcial para el caso requerido | Póliza y producto referencian organización/aseguradora, pero no existe flujo que compruebe que los documentos de un claim declaran la misma aseguradora. La FK de adjunto garantiza propietario, no aseguradora documental. |
| Seguridad de ficheros | Parcial | Hay límites de tamaño/páginas, firma PDF, límites Multer, hash e integridad al descargar. ADR 0021 reconoce que no se acredita detección de malware/sanitización; no hay evidencia aquí de PDF cifrado, límites de recursos del parser, análisis antivirus, límites por expediente, idempotencia de cargas o ensayo de concurrencia. |
| Logs y datos médicos | Parcial / no verificada | Los servicios de almacenamiento muestran códigos técnicos saneados; el flujo entero de errores, logs de dependencias y futuros resultados OCR requiere revisión específica. No se verificó mediante pruebas dinámicas. |

## Correspondencia con las historias de usuario

La matriz de trazabilidad relaciona HU-05/RF-05 con pólizas y M02/M09; HU-10/RF-10 con seguimiento de trámites M07; HU-12/RF-12 con gestión documental M09; HU-29/RF-29 con PolicyReader; HU-33/RF-33 con ClaimAssistant; HU-34/RF-34 con DocumentCheck. La matriz histórica asigna nivel 5 a HU-05/10/12 y nivel 6 a agentes, pero no prueba los requisitos ampliados de esta solicitud.

La carga de documentos ya se apoya en HU-12 y su asociación en HU-10. OCR, lectura a nivel página de mezcla documental, armado de expediente descargable y validaciones cruzadas son una evolución de esos módulos, no evidencia de que las HU actuales ya los cubran. Debe comprobarse contra los 36 criterios de aceptación del anteproyecto antes de incorporarlo al alcance. No asumir que la auditoría documental faculta a modificar requisitos aprobados.

## Escenarios de referencia convertidos a criterios

1. **Paciente distinto (página 3):** comparar campos extraídos por página; distinguir discrepancia confirmada, posible y no verificable; citar archivo/página/campo y evidencia mínima redactada. No afirmar fraude.
2. **Aseguradoras distintas:** bloquear el uso de condiciones de ASSA para interpretar formularios/autorizaciones que indiquen Pan-American Life. Permitir asociación manual documentada, sin inferencia automática de cobertura.
3. **Páginas faltantes:** detectar secuencia impresa observada 2/39…38/39 pese a 37 hojas físicas y presentar advertencia de probable incompletitud. No asumir que faltan exactamente documentos concretos.
4. **Montos:** mantener por separado solicitado (USD 4.000), autorizado (USD 2.133) y pagado (desconocido hasta evidencia); diferencia informativa, no señal automática de fraude/error.
5. **Escaneos y manuscrito:** medir OCR por página con confianza y cajas/regiones; señalar ilegible como no verificable y pedir revisión humana. OCR no confirma identidad ni interpretación contractual por sí mismo.
6. **Formatos mixtos:** aceptar PDF/JPG/JPEG/PNG con límites y validación real del contenido, conservar originales, permitir revisar orden/rotación/exclusión explícita y generar un PDF legible con manifiesto y hash.

## Plan incremental propuesto

| Fase | Alcance | Criterio para avanzar |
|---|---|---|
| 0. Contratos y amenaza | Confirmar los criterios del anteproyecto/HU, fuentes de campos, clasificación de datos, retención/borrado, almacenamiento y análisis de archivos. Documentar decisión y límites OCR. | Matriz de trazabilidad aprobada; sin ambigüedad sobre datos reales, proveedor o presentación legal. |
| 1. Ingesta segura local | Integrar la carga de varios PDF e imágenes sintéticas al flujo M07/M09; comprobar MIME por contenido, tamaño agregado, páginas, dimensiones, PDF corrupto/cifrado y recursos. Mantener originales inmutables, nombres aleatorios y límites por propietario. | Pruebas negativas de archivos malformados, aislamiento, límites y cero datos sensibles en logs. |
| 2. Extracción/OCR local | Mantener PDF.js para texto digital; añadir OCR local seleccionable solo tras decisión de dependencia/operación. Detectar orientación, calidad/confianza, manuscrito e ilegibilidad por página. No persistir texto completo salvo necesidad y política aprobada. | Conjunto sintético de evaluación, métricas por idioma/impreso/manuscrito, abstención bajo umbral y proveedor externo bloqueado. |
| 3. Revisión y validaciones deterministas | Añadir al dominio M07 un resultado estructurado por documento/página: tipo, aseguradora, campos, fuente, nivel de confianza. Comparar paciente, aseguradora, póliza/certificado, fechas/vigencia, moneda/montos; detectar requisitos faltantes, duplicados y discontinuidad de foliado. Separar confirmado/posible/no verificable. | Fixtures sintéticos ASSA/Pan-American Life prueban todos los casos sin confundir solicitado, autorizado y pagado. Hallazgo siempre incluye evidencia localizable, severidad y acción. |
| 4. Editor de expediente | Dentro de ClaimsPage: lista y preview página a página, mover, girar, sustituir documento, excluir página solo con confirmación explícita. Mostrar póliza como referencia fuera de selección inicial. Nunca sobrescribir originales. | Teclado/móvil accesibles; historial de acciones; usuario ve exactamente qué entra en el PDF final. |
| 5. Compilación y persistencia | Conversión de imágenes y unión local en backend; orden estable, calidad legible, metadatos saneados, manifiesto de fuentes/páginas, versión inmutable y SHA-256. Descarga autenticada; idempotencia y recuperación de fallos. | PDF reabierto y comparado página por página; reintento no duplica; descarga y recuperación verificadas tras reinicio. |
| 6. Endurecimiento/despliegue | Escaneo de malware, cifrado en reposo, quotas/concurrencia, limpieza por política legal, respaldo y restore, observabilidad saneada y adaptador de almacenamiento persistente. | Pruebas de amenaza, privacidad e integridad en entorno equivalente al despliegue. |

## Archivos/componentes que probablemente cambiarían

- Backend existente: `modules/document-management/document.routes.js`, `document.service.js`, `document-storage.service.js`, modelos y migraciones; `modules/claims-tracking/claims.routes.js`, `claims.service.js`, `claims.schema.js`, modelos y migraciones; `database/models.js`, `app.js`, OpenAPI y permisos de almacenamiento.
- Interfaz existente: `pages/private/ClaimsPage.tsx`, `components/claims/ClaimAttachDocument.tsx`, servicios `claimsService.ts` e `insuranceService.ts`, `components/pdf/` y estilos del flujo de claims.
- Pruebas: unitarias de almacenamiento/extracción/validación, integración PostgreSQL y API para aislamiento, frontend de carga/editor y pruebas de reconstrucción del PDF. Agregar solo con la autorización de implementación; en esta etapa no se ejecutaron ni añadieron.
- Gobernanza según decisión: ADR nuevo o actualización aprobada de ADR 0013/0021, matriz HU/RF y modelo de datos 22. No modificar archivos de agentes/configuración de agentes para una solución determinista.

## Seguridad y riesgos técnicos

- OCR puede confundir manuscrito, cédulas, fechas y montos. Con baja confianza, resultado `no verificable`; todo hallazgo debe guardar origen por página y evitar lenguaje acusatorio.
- PDF e imágenes son entradas no confiables. PDF.js y OCR consumen CPU/memoria; MIME declarado no basta. Necesarios límites de concurrencia, dimensiones/píxeles, timeouts, límites por archivo/expediente y análisis de contenido malicioso.
- Rotación o conversión puede degradar legibilidad; el PDF final debe ser reproducible y no alterar el original. La exclusión cambia evidencia y exige confirmación y bitácora.
- Extracción/OCR puede exponer datos médicos en trazas, errores, cachés o telemetría. Redactar logs, minimizar retención y usar únicamente documentos sintéticos/anonimizados en CI.
- La asociación actual garantiza mismo propietario mediante FK compuesta; la consistencia de aseguradora debe comprobarse con campos declarados y confianza, no confiar solo en una etiqueta manual.
- La persistencia local está limitada a entornos locales. La auditoría M02/M09 advierte que demo/producción no permiten carga hasta resolver almacenamiento privado duradero y respaldado. No asumir compatibilidad de nueva salida con ese despliegue.
- OCR de manuscrito de calidad y clasificación semántica compleja pueden requerir una evaluación avanzada; un MVP acotado con OCR impreso y reglas deterministas no exige Claude si la precisión se mide y la abstrención se valida.

## Dependencias candidatas (no añadidas)

No se recomienda instalar nada hasta revisar política de dependencias, licencia, mantenimiento, soporte Windows/Linux, recursos y reproducción offline.

- OCR local: evaluar Tesseract.js o binario Tesseract empaquetado, incluyendo español, orientación y calidad manuscrita. Tesseract no debe prometer lectura fiable de manuscritos por defecto; medir primero.
- Unión/creación PDF: evaluar `pdf-lib` (o motor equivalente) para composición sin rasterizar PDFs textuales. Confirmar manejo de formularios, firmas digitales y PDF cifrado antes de adoptar.
- Imágenes/HEIC: HEIC no está en los formatos requeridos (PDF/JPG/JPEG/PNG). Mantener rechazo claro inicialmente; evaluar conversor dedicado solo si se aprueba compatibilidad y se valida la superficie de riesgo de decodificación.
- Antivirus: integrar escáner local/operado del despliegue cuando exista infraestructura; no mandar documentos a servicios públicos.

## Complejidad y distribución del trabajo

| Capacidad | Complejidad | Puede implementarse directamente tras aprobación | Revisión avanzada aconsejable |
|---|---|---|---|
| Carga multiformato con límites y preview en flujo actual | Media | Sí | No |
| Unión PDF y manifiesto/versionado sin IA | Media-alta | Sí, tras seleccionar y aprobar dependencia/contrato | Revisión de seguridad e integridad antes de despliegue |
| Reglas deterministas de montos, aseguradora, fechas y secuencia | Media | Sí, con campos fuente y casos sintéticos definidos | No |
| OCR impreso local con confianza por página | Alta | Prototipo/evaluación sí, tras decisión de dependencia | Evaluación de precisión, rendimiento y despliegue |
| OCR manuscrito robusto y clasificación semántica compleja | Alta | No prometer como regla simple | Sí; requiere evaluación especializada y límites medibles |
| Política de datos reales, retención, almacenamiento productivo y efectos legales | Alta | No se decide por código | Revisión jurídica/operativa; no delegable solo a Claude |

## Criterios de aceptación para implementación futura

- Todas las pruebas usan documentos sintéticos; proveedor de IA bloqueado en tests; ningún uso de DeepSeek. Para la sesión manual, verificar sin imprimir secretos `AI_REAL_EXECUTION=off`, `LLM_PROVIDER=simulated`, `RECOVERY_LIMIT=3` y que el gasto/libro no cambia.
- Propietario A no lee/adjunta/descarga expediente de B; gestor de aseguradora no lee documentos privados; rutas ajenas devuelven 404 según contrato.
- Caso paciente distinto se detecta por página con evidencia enmascarada; proveedor diferente bloquea interpretación contextual automática.
- La foliación física/impresa genera advertencia con certeza calibrada.
- Montos solicitado, aprobado y pagado conservan roles separados y moneda; una diferencia no genera acusación ni bloqueo automático.
- El PDF compuesto conserva legibilidad, orden confirmado, originales intactos, exclusiones explícitas, manifiesto, versión y SHA-256 verificable.
- PDFs corruptos/cifrados y cargas con contenido/MIME discrepante fallan de forma segura; no hay errores crudos ni datos médicos en logs.
- Tras reiniciar servicio se conserva expediente; cargas/reintentos concurrentes no duplican ni publican versiones parciales.

## Aprobaciones y siguientes pasos

Esta entrega es diagnóstico y plan. No se implementaron funciones ni se realizaron pruebas de modificación. La siguiente fase requiere aprobar alcance y criterios, resolver contradicción del estado de `LLM_PROVIDER` manual reportado frente a plantillas (`disabled`), y confirmar disponibilidad de los documentos de referencia o autorizar fixtures sintéticos equivalentes. La recomendación es comenzar con carga/preview y compilación PDF sin IA; mantener OCR como evaluación local separada hasta tener resultados medibles y aprobación de la dependencia.
