# Mis documentos como biblioteca del expediente de reembolsos (2026-12-11)

Rama `Ana`, solo commits locales (sin push). Datos 100 % sintéticos; no se llamó a ningún modelo.

## 1. Causa del estado anterior

- `/asegurado/documentos` era un formulario de un solo PDF y una lista plana de `GET /api/documents`.
- Ese endpoint lista todo lo que posee la persona, incluidas las pólizas (`individual_policy`), por eso salían mezcladas.
- El motor de expediente (`claim_tracking_documents`, `claim_expedient_versions`, `expedient-pdf.service`) funciona
  **por reembolso**; no existía una biblioteca previa al reembolso.
- Los documentos de reembolso no guardaban nombre legible (`documento-<8hex>`), por lo que no se podía buscar ni renombrar.

## 2. Decisiones

| Tema | Decisión | Por qué |
|---|---|---|
| Tamaño | **Se mantiene 15 MB por archivo** y el texto del diseño (30 MB) se ajustó a 15 MB. | Límite impuesto en multer, `validatePdfUpload`, `validateClaimUpload`, el CHECK `documents_size_ck` (1..15 728 640 B) y el plan Render/Supabase. Subir a 30 MB exigiría cambiar el CHECK (no aditivo), multer en memoria, pdf-lib en memoria y el tope del consolidado. |
| Pólizas | **Se separan.** La biblioteca filtra en servidor `classification = personal_private`; las pólizas siguen en Analizar mi póliza. Sin categoría «Pólizas». | Una póliza nunca aparece ni se puede consolidar o asociar (404). Es más seguro que una categoría que dependa de que la persona no se equivoque. |
| Ediciones de páginas | Solo se aplican al **PDF consolidado** (manifest), nunca al original. El manifest se guarda en `document_consolidations`. | Los originales no se tocan. Las ediciones no se guardan entre sesiones si no se consolida. |
| Nombre visible | La persona lo confirma al subir (se propone el del dispositivo); se guarda en `display_name`. Sin confirmar, se muestra «Documento <fecha>». | El nombre del dispositivo se evitaba a propósito por privacidad. |
| Borrado | Duro, pero 409 si el documento está asociado a un reembolso, es versión de expediente o evidencia. | No se pierden asociaciones ni versiones. |

## 3. Qué se cambió

- **Migración** `backend/src/database/migrations/20261224000001-document-library.js` (FINAL, solo aditiva): columnas nulas
  `documents.display_name` y `documents.doc_category` con CHECK, tabla `document_consolidations` (FK compuesta con el titular),
  tres índices. No modifica datos existentes. El `down` se niega si hay datos.
- **API** `/api/document-library` (rol `insured`): `GET /`, `GET /:id`, `POST /` (un archivo por petición),
  `PATCH /:id`, `DELETE /:id`, `POST /consolidate` (idempotente por `generationKey`), `POST /:id/associate`
  (reutiliza `claims.attachDocument`). Reutiliza `prepareClaimFiles`, `createClaimDocuments`, `createGeneratedPdf` y
  `expedient-pdf.compose`. JPG/PNG se convierten a página A4 al consolidar sin perder el original.
- `Content-Disposition` de la descarga saneado (ASCII + `filename*`), también para `/api/documents/:id/content`.
- Cuenta: `eraseOwn` borra `document_consolidations` antes que `documents`; `exportOwn`/privacidad incluyen nombre, categoría y consolidaciones.
- **Interfaz**: `DocumentsPage` elige por rol; `InsuredDocumentLibrary` (carga múltiple, lista agrupada, buscador y filtros, editor de páginas, barra inferior) e
  `InstitutionalDocuments` (código anterior sin cambios). Con `?reembolso=<id>` hay pestañas «Documentación del reembolso» (panel existente) y «Mis documentos».

## 4. Hash de commits (locales en `Ana`)

- `bed2c05` feat backend (módulo, migración, privacidad, OpenAPI)
- `be838fd` feat interfaz
- `5a9a093` pruebas
- documentación: ver el commit que contiene este archivo.

## 5. Evidencia (resultados reales)

- Backend, contra `seguria_test` (migración aplicada ahí): `document-library` 19/19, sanitizado 5/5, `claim-expedient`, `policies-documents`,
  `privacy`, `account-deletion`: 60/60 en la última corrida, tras las correcciones de la revisión.
- Revisión independiente (agente revisor, solo lectura): sin hallazgos críticos ni altos; titularidad, SQL, cabeceras, zod y migración resisten.
  Corregidos: texto falso de «archivo reutilizado» (ahora «se cargó otra copia»), vista previa que no se recuperaba tras un fallo, título «null – …»,
  comprobación explícita de rol en `DocumentsPage`, carrera asociar/borrar (ahora 404 y no 500), aviso cuando hay más documentos de los mostrados.
- Frontend: `documents-library` 20/20; `lint` y `typecheck` limpios sobre mis archivos; ver limitaciones para la suite completa y el build.

## 6. Migración en seguria_manual

**No aplicada** (no se tocó `seguria_manual` ni el 3001). Hasta aplicarla, cualquier consulta a `documents` del código nuevo da 500
(Sequelize incluye `display_name` y `doc_category`). Comandos de respaldo verificado, estado y aplicación entregados a la responsable en la conversación.

## 7. Cómo probar con Valeria Solís (tras aplicar la migración)

1. Entrar como Valeria, abrir `/asegurado/documentos`.
2. Subir 3 archivos sintéticos (PDF, JPG, PNG), confirmando el nombre; subir uno dañado y uno `.txt` y ver el mensaje claro.
3. Agrupar por trámite, buscar, seleccionar dos, abrirlos en el editor, reordenar y rotar una página, excluir otra.
4. «Unificar en un solo PDF», «Descargar PDF consolidado» y comprobar sus páginas.
5. «Asociar a un reembolso existente» y verlo en Mis reembolsos → Preparar documentación.
6. Con otro asegurado, confirmar que no ve esos documentos (404).

## 8. Limitaciones reales

- **No se verificó en navegador real** (1280/1024/768/390 px, consola, arrastrar con ratón, barra fija con el scroll real). Pendiente de aplicar la migración en `seguria_manual`.
- Backend: la suite completa tenía 14 suites en rojo según el agente (agentes/IA, `api-exposure`, `data-dictionary` por `benefit_usages` sin anotar). Se comprobó que las rutas sin clasificar de `api-exposure`
  ya existían en HEAD; para el resto **no hay línea base confirmada**.
- Frontend: otro proceso edita en paralelo archivos de inteligencia (`PolicyInsights`, `AnalysisView`, `intelligence.test`, `insights-modules.test`); durante la verificación aparecieron fallos de lint/typecheck/build ajenos a este trabajo.
  `insights-modules.test.tsx` quedó **sin commitear** porque ese proceso lo reescribió entero (el bloque de revisión documental del asegurado ya no existe en su versión).
- Se retiró de la lista de documentos del asegurado el estado de revisión documental por documento (`DocumentReviewStatus`); restaurarlo es decisión de producto.
- Duplicados por contenido: se avisa pero se guarda otra copia (cuenta para el tope de 200). El tope de 200 cuenta también documentos de reembolso que la biblioteca muestra.
- Consolidar ejecuta `inspectPdf` y la subida del objeto dentro de la transacción (retiene conexión y bloqueo del usuario); mejora pendiente.
- Límites de tasa en memoria por proceso; sin límite en PATCH/DELETE/associate; la cola de composición no tiene tiempo máximo.
- Un PDF sin trabajo de procesamiento no se puede consolidar (teórico con los datos actuales).
- Reordenar páginas en el cliente usa botones y arrastre HTML5; el arrastre no se probó con ratón real.
- No se probó con almacenamiento remoto (Supabase) ni se regeneró `22-modelo-de-datos.md` (requiere anotar `benefit_usages`, trabajo ajeno).
- «Eliminar», «Asociar a un trámite cerrado»: `attachDocument` no distingue estados, igual que hoy.

## 9. Actualización: prueba en navegador real y línea base (tras aplicar la migración en seguria_manual)

Migración 20261224000001 aplicada por la responsable en `seguria_manual` (respaldo previo hecho). Prueba con Chrome real
(Playwright, sin interceptar llamadas), frontend 5173 y backend 3001, cuenta Valeria Solís; archivos sintéticos generados con
`backend/tests/support/*`. Evidencia (capturas) en el scratchpad de la sesión, fuera del repo.

| Prueba | Resultado |
|---|---|
| Subir 6 archivos a la vez (PDF 2 págs, PDF 3 págs, PNG, JPG, PDF dañado, .txt) | 4 cargados; el dañado se rechazó con «El PDF está dañado, protegido con contraseña o incompleto» (servidor, 400); el .txt con «Formato no permitido» (cliente) |
| Lista agrupada por trámite («Sin trámite» y reembolsos) con contadores | Correcto; los nombres elegidos persisten tras recargar |
| Búsqueda por nombre | «Factura médica E2E» → 1 resultado |
| Seleccionar 2, rotar una página, excluir otra, mover página y documento | Barra: «2 documentos seleccionados · Total: 4 páginas» |
| Unificar y descargar | PDF descargado con 4 páginas, una con giro de 90°, en el orden elegido (verificado con pdf-lib) |
| Asociar a un reembolso existente | Se asoció el consolidado y los originales a «RE-2026 – Consulta de Psicologia»; visibles en la pestaña «Documentación del reembolso» |
| Borrar un documento sin asociar / asociado | El primero se borra con confirmación; el segundo da 409 con «Este documento está en uso en un reembolso…» |
| Otro asegurado (Daniel Rojas) | No ve ni busca los documentos de Valeria; con su sesión real, GET, descarga, renombrar, borrar, asociar, consolidar y leer el expediente de un reembolso ajeno → 404 (7 de 7) |
| Anchos 1280, 1024, 768, 390 px | Sin desborde horizontal (0 px) en los cuatro; paneles apilados a 390 px |
| Consola y red | Sin errores de JavaScript. Solo aparecen los 4xx de las pruebas negativas esperadas (400 PDF dañado, 409 borrado en uso, 404 acceso ajeno) |

Defectos hallados en la prueba y corregidos (commit `f1174f5`): en el expediente del reembolso los documentos se veían como
`documento-xxxx.pdf` (ahora muestran el nombre elegido) y la etiqueta de la barra inferior se partía en columnas estrechas a 1280 px.
Además, un servidor con la base sin migrar responde ahora `503 MIGRATION_PENDING` en lugar de un 500 anónimo (`3f95598`; solo códigos 42703/42P01,
sin tocar el arranque).

### Línea base de las suites del backend (padre de bed2c05 frente al árbol actual)

De las 14 suites que fallaban, **ninguna es nueva**: las mismas fallan con los mismos tests en el commit anterior a Mis documentos
(`api-exposure` unit e integración, `data-dictionary`, `agent-evals`, `agent-outbox-reliability`, `agent-real-consumption`, `agents-memory`,
`agents-race`, `ai-engine-admin`, `contract-policy-reader`, `insights-routes`, `intelligence`, `intelligence-flow`, `business-routes`).
Causa común probable (no investigada): la carga de póliza falla en el entorno de pruebas (409 y `undefined.id`). Aparecieron dos fallos solo en el árbol actual
(`deterministic-reader-policy-layout` y un test nuevo de `intelligence-flow`); pertenecen a los cambios sin commit del otro proceso en
`insurance-intelligence`, no a este trabajo.

### Limitaciones que siguen vigentes

- No se probó el arrastre con ratón, ni la navegación solo con teclado de punta a punta; la prueba de navegador usó clics y botones.
- El botón flotante de accesibilidad (global) se superpone al borde derecho de la barra inferior.
- Un documento asociado sin nombre elegido sigue viéndose como `documento-xxxx` en el reembolso (comportamiento previo).
- Con `?reembolso=<id>` la barra «Asociar» actúa sobre lo seleccionado; para asociar el PDF unificado hay que dejarlo seleccionado o usar su botón propio.
