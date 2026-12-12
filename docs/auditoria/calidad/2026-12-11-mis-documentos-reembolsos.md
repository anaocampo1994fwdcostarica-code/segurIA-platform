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
