# Integración de inteligencia especializada — Fase 2

## Estado inicial

Rama `Ana`, checkpoint `3a78c63`. El motor interno conserva ocho agentes y cola persistente. La primera brecha comprobada fue `DocumentCheck`: `claimItems` asignaba por posición documentos de un trámite a requisitos marcados por el titular. Un adjunto no probaba que correspondiera al requisito.

La Fase 2 incluye ampliaciones profesionales autorizadas por la responsable del proyecto. Su autorización no constituye aprobación académica del profesor. Se conservan RF-29 a RF-36, M05 y la arquitectura compartida. La tensión entre el catálogo explícito solicitado y ADR 0034 se resolverá sin duplicar motores; la confirmación académica sigue pendiente.

## Fase 2A — Corrección documental

Se creó `claim_requirement_evidence` con relación explícita entre trámite, requisito, documento y titular; estado, nota, fechas y restricciones de propiedad. La migración no asigna documentos históricos. Los vínculos admiten varios documentos por requisito y un documento para varios requisitos. El titular puede asociar o retirar vínculos, pero no emitir una revisión orientativa ni aprobación oficial. Retirar un archivo del expediente marca sus vínculos como retirados y conserva el documento original.

`DocumentCheck` solo considera vínculos explícitos activos y registra sus cambios en la huella de invalidación. La pantalla de trámites muestra los archivos asociados y permite asociar o retirar cada vínculo. El contrato OpenAPI declara el nuevo endpoint.

| Capacidad | Agente | Ramo | Perfil | Tipo | Inicial | Final | Evidencia |
| --- | --- | --- | --- | --- | --- | --- | --- |
| Relación requisito–documento verificable | DocumentCheck | Todos | Asegurado | Ampliación profesional | Parcial | Implementado sin validación integral | Migración, servicio, endpoint y pruebas HTTP sintéticas |
| Asociación histórica sin inferencia | DocumentCheck | Todos | Asegurado | Ampliación profesional | Ausente | Cumplido y comprobado | Prueba unitaria sin vínculo explícito |
| Revisión semántica del contenido | DocumentCheck | Todos | Asegurado | Ampliación profesional | Ausente | Ausente | Requiere flujo de revisión y texto extraíble autorizado |

### Límites de esta fase

El estado `associated` solo acredita la asociación declarada. No prueba autenticidad, suficiencia ni aceptación de la aseguradora. Los estados de revisión más avanzados están modelados pero requieren un flujo autorizado con evidencia; no están expuestos al titular como decisiones. El expediente contractual multidocumento, vigencia, precedencia, beneficios contratados y especialización integral de agentes corresponden a las fases siguientes.

## Validación y migraciones

Migración `20261220000001-claim-requirement-evidence.js` aplicada únicamente a `seguria_test` tras la guarda de identidad. `seguria_dev`, `seguria_manual` y entornos remotos permanecen sin migrar. Se utilizaron solo datos sintéticos y `AI_REAL_EXECUTION=off`; no se llamó a proveedores reales.

Pruebas focales: `agent-handlers`, `api-exposure`, `claims-finance`, `openapi`, `claim-expedient`, `insights-routes`, pantallas de trámites y expediente; lint backend/frontend y build frontend. La suite completa se ejecuta antes del checkpoint. La calidad semántica con proveedor real sigue pendiente de autorización independiente.

## Fase 2B — Expediente contractual multidocumento

Se añadió `policy_contract_documents` con tipo documental, vínculo a póliza, titular y original, hash accesible por el documento, fechas declaradas, fuente, estado de extracción, estado de confirmación, relación con documento modificado y cláusulas afectadas. La migración conserva las versiones históricas como `unclassified`: no atribuye condiciones generales ni beneficios contratados por inferencia. Las altas futuras de versiones antiguas se reflejan también en el expediente nuevo.

El asegurado puede cargar un PDF contractual o reutilizar un PDF propio de su biblioteca. El backend verifica propiedad, tipo PDF, fechas y ausencia de duplicidad. Los gestores y administradores no obtienen acceso a este expediente privado. La interfaz muestra estado y SHA-256, y permite incorporar un PDF tipado sin confirmarlo automáticamente. El contrato OpenAPI recoge las rutas.

| Capacidad | Agente | Ramo | Perfil | Tipo | Inicial | Final | Evidencia |
| --- | --- | --- | --- | --- | --- | --- | --- |
| Varios documentos por póliza | PolicyReader | Todos | Asegurado | Ampliación profesional | Ausente | Implementado sin validación integral | Modelo, migraciones, API, interfaz y prueba HTTP sintética |
| Migración conservadora de versiones previas | PolicyReader | Todos | Asegurado | Ampliación profesional | Ausente | Cumplido y comprobado | Backfill sin clasificación supuesta y prueba HTTP |
| Interpretación conjunta de documentos | PolicyReader | Todos | Asegurado | Ampliación profesional | Ausente | Ausente | Pendiente de la fase de resolución e integración del agente |

Las migraciones `20261220000002` y `20261220000003` se aplicaron únicamente a `seguria_test`. La segunda conserva el orden de supresión autorizada al eliminar pólizas o versiones y sus referencias contractuales. No se ha migrado `seguria_dev`, `seguria_manual` ni ningún entorno remoto.

## Fase 2C — Vigencia y beneficios documentados

Se incorporó un resolvedor determinista por fecha. Separa documentos aplicables, futuros y vencidos; registra conflictos e incertidumbre; una renovación futura no altera un incidente anterior. Las adendas y endosos afectan únicamente los beneficios indicados expresamente, sin imponer una jerarquía legal universal. El resultado es orientativo y conserva las fuentes en conflicto.

La tabla `policy_benefits` distingue opciones ofrecidas, seleccionadas, contratadas, no contratadas y sin constancia. Cada registro manual exige documento contractual propio, página y cita literal verificable contra el texto extraíble. Las cifras declaradas deben constar en la página. La confirmación de fuente es una declaración del titular sustentada en cita, no una certificación de la aseguradora. Un PDF sin texto extraíble requiere otra evidencia verificable.

La prueba sintética incluye condiciones generales con opciones de 100, 250 y 500 millones y un certificado individual que acredita 100 millones. La resolución presenta 100 millones como contratado según el documento y conserva las otras tres cifras como oferta; rechaza una cifra inexistente. También prueba propiedad, conflicto de fuentes y alcance parcial de adendas. Esto no valida una decisión oficial de cobertura ni la calidad de un proveedor de IA.

| Capacidad | Agente | Ramo | Perfil | Tipo | Estado | Evidencia |
| --- | --- | --- | --- | --- | --- | --- |
| Vigencia documental por fecha y conflicto explícito | PolicyReader | Todos | Asegurado | Ampliación profesional | Implementado sin validación integral | Servicio puro, API y pruebas unitarias/HTTP |
| Oferta frente a contratación documentada | PolicyReader | Todos | Asegurado | Ampliación profesional | Cumplido y comprobado para carga manual verificable | Modelo, API, interfaz y caso sintético de tres planes |
| Extracción automática de cláusulas tipadas | PolicyReader | Todos | Asegurado | Ampliación profesional | Ausente | Pendiente de integración del agente |

Las migraciones `20261220000004` a `20261220000007` se aplicaron solo a `seguria_test`. `seguria_dev`, `seguria_manual` y entornos remotos permanecen sin migrar. Pruebas focales de backend e interfaz, lint de ambos proyectos y compilación frontend pasaron con ejecución real de IA desactivada. La validación integral de las fases posteriores sigue pendiente.

## Fase 2D — Integración inicial de beneficios con agentes

CoverageAI, ClaimAssistant y SeguroChat disponen de una herramienta de solo lectura para consultar beneficios contratados por fecha. La fecha debe constar explícitamente en la consulta del titular; una fecha inventada por el modelo no dispara la búsqueda. El servicio reutiliza la resolución contractual, conserva el control de propiedad y entrega una cita verificable solo cuando el beneficio está documentado como contratado. Las ofertas sin constancia de contratación no generan citas de cobertura.

Las respuestas con citas de beneficios no se guardan todavía en memoria episódica: la política de memoria actual solo revalida cláusulas y Knowledge, y podría reutilizar un resultado para otra fecha. La interacción y sus citas sí quedan registradas por el motor. La consulta funciona en modo simulado sin activar proveedores reales. Quedan pendientes la revalidación temporal de la memoria, la especialización restante de los ocho agentes y la validación cruzada de los cinco ramos.

Los cambios de expediente contractual y beneficios invalidan ahora, dentro de la transacción, los recuerdos de esa póliza y aumentan la generación de memoria del titular. Esto impide que una ejecución iniciada antes del cambio vuelva a guardar orientación basada en fuentes anteriores. Se comprobó con prueba unitaria del alcance de invalidación y con una prueba HTTP que crea un recuerdo sintético y verifica su invalidación al incorporar otra fuente contractual. No se eliminan los recuerdos históricos; se marcan como inválidos.

### Continuidad de 2D — especialización e invalidación temporal de memoria (2026-12-10)

- `ExclusionAI` puede consultar la herramienta existente de beneficios contratados por fecha. La herramienta mantiene la restricción de fecha escrita por el titular y no afirma que el beneficio aplique a una exclusión ni determina una decisión de la aseguradora. Commit `25799c1`; prueba focal unitaria.
- Las respuestas citadas de beneficios pueden guardarse como episodios con identificadores y fecha. Al recuperar, el sistema exige que la consulta actual incluya la misma fecha y resuelve otra vez el beneficio contra las fuentes actuales. Si ya no consta como contratado, falta la fecha o las fuentes no se resuelven, no se devuelve la cita como evidencia. La memoria sigue siendo contexto, no fuente contractual.
- Verificación local: lint focal limpio; pruebas unitarias de memoria, beneficio y runtime, 35/35; `tests/integration/agents-memory.test.js` contra `seguria_test`, 16/16, IA simulada. No se llamó a proveedores reales ni se modificó el ledger.
- Suite unitaria completa: 108 suites y 1487/1489 pruebas aprobadas. Fallaron 2 comprobaciones de sincronización del borrador local de cláusulas sin seguimiento: rutas `contract-clauses` no clasificadas en `api-exposure.test.js` y tablas del diccionario faltantes en `demo-supabase-sql.test.js`. No son regresiones de esta unidad; requieren integrar la migración, matriz de rutas y verificación remota/local de esquema del trabajo pendiente.
- Lint global bloqueado por referencias al modelo `PolicyContractClause` no declarado en `backend/eslint.config.js` en dos servicios del borrador local sin seguimiento. El lint focal de los archivos de esta unidad sí pasa.
- No se declara cerrada la Fase 2D ni la Fase 2.

### Continuidad de 2C/2D — cláusulas tipadas y fuentes fechadas (2026-12-10)

Se integró `policy_contract_clauses`: el titular registra citas literales verificadas contra la página extraíble del PDF propio, con tipo, clave y vigencia. La resolución por fecha conserva el estado de conflicto y solo expone cláusulas documentadas con fuente resuelta. La interfaz permite registrar, volver a listar y consultar las cláusulas por fecha; OpenAPI, diccionario, borrado de datos propios y verificación estática de esquema quedan sincronizados.

CoverageAI, ExclusionAI, ClaimAssistant, CostAdvisor y DocumentCheck consultan cláusulas contractuales mediante listas de tipos permitidos por agente. Las herramientas de costos y requisitos exigen que la fecha ISO también aparezca en la consulta del titular. CostAdvisor pasa únicamente citas de deducible/copago/límites a la validación determinista; no convierte el texto en cifras numéricas certificadas. DocumentCheck usa los requisitos contractuales resueltos al comprobar faltantes y no incorpora cláusulas si la fuente tiene conflicto. El texto de cláusulas sigue siendo evidencia orientativa, no decisión de cobertura ni aceptación documental.

| Capacidad | Agente | Ramo | Perfil | Estado | Evidencia |
| --- | --- | --- | --- | --- | --- |
| Registro y resolución por fecha de cláusulas contractuales | PolicyReader | Todos | Asegurado | Implementado con evidencia literal y fuente privada | API, PDF sintético, control de propiedad, conflicto y fechas |
| Consulta de coberturas, exclusiones y red | SeguroChat, CoverageAI, ExclusionAI, ClaimAssistant | Todos | Asegurado | Integración inicial; sin validación integral de los cinco ramos | Allowlist por agente, fecha explícita, cita y página |
| Parámetros para estimación | CostAdvisor | Todos | Asegurado | Integración inicial; aritmética permanece determinista | Fecha requerida, cita contractual y pruebas focales |
| Requisitos para faltantes | DocumentCheck | Todos | Asegurado | Integración inicial; sin revisión semántica ni decisión de aseguradora | Fecha requerida, estado de conflicto y pruebas focales |

Verificación: migraciones de `seguria_test` hasta `20261220000008-policy-contract-clauses.js`; suite unitaria backend 112/112 suites y 1499/1499 pruebas; pruebas focales de integración `policies-documents` 5/5; interfaz contractual/documentos 12/12; lint backend/frontend, TypeScript y build frontend aprobados. El build conserva el aviso existente de chunk JS superior a 500 kB. No se ejecutó OCR ni proveedor real, no se migraron bases fuera de `seguria_test` y no se contactó un servicio remoto. La revisión cruzada por ramo y perfil, la validación de los ocho agentes y el resto de Fase 2 permanecen pendientes.

### Continuidad de 2C — propuestas automáticas de PolicyReader (2026-12-10)

PolicyReader ahora puede analizar, por acción explícita, el texto extraíble de un documento contractual tipado. Cada candidato conserva página, cita, vigencia y `analysis_run_id`; queda como `needs_review`. La UI ofrece cotejar la cita de nuevo contra el PDF y confirmarla. El resolvedor por fecha omite propuestas y solo incorpora registros `literal_verified`. El análisis se hace por documento y reutiliza el motor compartido, con consentimiento, límites y trazabilidad de ejecución; no se activa al abrir la pantalla. PDFs sin texto extraíble se rechazan con insuficiencia de evidencia. No hay OCR.

Esto reduce el registro manual de cláusulas pero **no completa la lectura conjunta de todos los documentos en una sola síntesis**: el titular dispara el análisis de cada documento tipado por separado, y la detección de precedencia/conflictos sigue dependiendo del resolvedor y del alcance documentado por la persona titular. La clasificación documental sigue siendo una selección del titular. No se marca 2C ni PolicyReader como completos.

La migración `20261220000009-contract-clause-analysis.js` se aplicó únicamente a `seguria_test`, después de la guarda de identidad. La prueba HTTP sintética cubre propuesta, persistencia, exclusión del resolvedor mientras está pendiente y promoción tras cotejar el PDF. Bloques focales: backend 216/216 unitarias; integración `policies-documents` 5/5; frontend 13/13; lint, TypeScript y build aprobados. El build conserva el aviso de chunk superior a 500 kB. La suite unitaria completa está pendiente en este checkpoint; todo uso del motor en pruebas usa simulación, sin proveedores reales ni cambios del ledger.
