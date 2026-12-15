# ADR 0033 · Reanálisis controlado de un análisis de póliza confirmado

- Estado: **propuesto** (implementado en la rama de trabajo con la migración autorizada por la responsable; pendiente de aceptación formal y de su aplicación en `seguria_dev`, `seguria_manual` y Supabase demo).
- Fecha: 2026-12-09
- Contexto: ADR 0002 (confirmación obligatoria), ADR 0022 y ADR 0032 (motor de agentes y memoria), ADR 0027 (baja de cuenta).

## Problema

La pantalla de análisis mostraba «Actualizar estado», que solo ejecutaba un `GET` sin retroalimentación, y el
servidor rechazaba con `409 ANALYSIS_ALREADY_CONFIRMED` cualquier reproceso de un análisis confirmado. No existía
un camino para obtener una lectura real después de un resultado simulado.

La primera solución (sin migración) reemplazaba las cláusulas confirmadas al terminar el reanálisis. Eso tenía
tres defectos: `ai_citations.extracted_clause_id` tiene `ON DELETE CASCADE`, así que se perdía el vínculo de las
citas de respuestas anteriores; tras reanalizar no había cláusulas confirmadas hasta confirmar (el Copilot dejaba
de responder); y un trámite que ya usaba un requisito (`claim_requirements.source_clause_id`, `ON DELETE
RESTRICT`) hacía fallar el reemplazo. Además, un reanálisis interrumpido se recuperaba como `failed`.

## Decisión

Versionado por vigencia en `extracted_clauses`, con la columna `superseded_at` (migración reversible
`20261216000001-extracted-clauses-superseded`). Se descartó una tabla `analysis_run` aparte: la unidad de análisis
ya es la versión de póliza, la confirmación ya es atómica por versión y una tabla nueva obligaría a migrar citas,
trámites y exportación sin aportar nada que no resuelvan tres estados.

Cada cláusula está en uno de tres estados:

| Estado     | Condición                                     | Quién lo ve                                         |
| ---------- | --------------------------------------------- | --------------------------------------------------- |
| vigente    | `confirmed_at` no nulo y `superseded_at` nulo | Copilot, agentes, trámites, memoria: **solo esto**  |
| pendiente  | `confirmed_at` nulo y `superseded_at` nulo    | Solo el titular, en la pantalla de revisión         |
| sustituida | `superseded_at` no nulo                       | Histórico: citas antiguas y exportación del titular |

Una restricción de base (`extracted_clauses_superseded_ck`) impide sustituir lo que nunca se confirmó.

1. `POST .../analysis` con `reprocess: true` se admite sobre un análisis confirmado y consume un intento (máximo 3 por
   documento).
2. **Mientras se revisa, lo vigente sigue vigente.** Copilot y los agentes continúan usando las cláusulas confirmadas
   anteriores; el resultado nuevo queda pendiente (estado `needs_review`). Esto elimina la ventana sin cláusulas
   confirmadas.
3. `GET`/`POST analysis` devuelve en `clauses` lo que se revisa (pendiente) o, si no hay revisión, lo vigente; y en
   `currentClauses` lo vigente mientras hay una revisión. Cada cláusula incluye `state` y `confirmed` (solo `true`
   para lo vigente).
4. **Confirmar es un intercambio atómico** en una sola transacción, con el documento bloqueado: se marcan como
   sustituidas las cláusulas vigentes, se confirman las pendientes y se invalidan los recuerdos de agentes ligados a
   la versión (`invalidateForVersion`). Lo recordado solo se invalida cuando realmente cambia lo vigente.
5. **Un reanálisis fallido, sin cláusulas citables o interrumpido no cambia nada.** Lo que se conserva se deduce de
   los datos (qué cláusulas existen), no del estado del trabajo. Un `processing` obsoleto (más de 5 minutos) se
   informa según lo que existe (`succeeded` si hay vigente, `needs_review` si hay pendiente) con
   `errorCode: ANALYSIS_INTERRUPTED`, nunca como `failed` engañoso salvo que no exista ningún resultado.
6. **Se conserva el histórico.** Un reanálisis exitoso solo reemplaza el resultado _pendiente_ (nunca citable ni usado
   por un trámite); lo vigente pasa a sustituido al confirmar y no se borra. Las citas antiguas
   (`ai_citations.extracted_clause_id`) siguen resolviendo a su cláusula, página, sección y cita textual. La
   exportación del titular (`/api/privacy/export`) incluye todas las cláusulas con su `state` y, en cada cita de
   cláusula, el bloque `clause` (estado, página, versión) para no confundir una cita sustituida con una vigente. La
   resolución (`clause.service.describeOwn`) solo devuelve cláusulas de pólizas del propio titular.
7. **Privacidad y baja de cuenta (RF-17).** El histórico es dato personal del titular: `eraseOwn` de pólizas borra
   las versiones y, en cascada, todas las cláusulas (vigentes, pendientes y sustituidas); las interacciones y sus
   citas se borran antes. No hay consultas cruzadas: toda lectura parte de una versión propia validada
   (`getOwnVersion`) y el histórico solo se expone al titular.
8. El versionado de pólizas no cambia: el reanálisis actúa sobre la misma versión y su documento. Una versión nueva
   de la póliza tiene su propio documento y su propio análisis.
9. `GET`/`POST analysis` expone además `model` (solo con `mode: "live"`) y `analyzedAt`. No se añaden rutas.

## Límite de intentos y recuperación

El máximo es 3 intentos por documento (`PROCESSING_ATTEMPTS_EXCEEDED`); un fallo por indisponibilidad del proveedor
sin gasto devuelve el intento. Cuando se agotan, el análisis vigente sigue intacto y consultable. Para obtener un
nuevo análisis hay dos caminos, ninguno automático ni expuesto por API:

- **Del titular:** subir una versión nueva de la póliza (nuevo documento, su propio contador de 3 intentos).
- **Operativo (soporte, con solicitud del titular, solo datos sintéticos en desarrollo y demo):** con respaldo previo
  y la aplicación detenida o en mantenimiento, restablecer el contador del documento y registrar la acción en el
  expediente de soporte:

  ```sql
  UPDATE document_processing_jobs SET attempts = 0, last_error_code = NULL
   WHERE job_type = 'policy_reading' AND document_id = '<id del documento>' AND status <> 'processing';
  ```

  No se añadió un endpoint de administración: el administrador de plataforma no debe operar sobre datos
  `individual_policy` (`AGENTS.md`) y reiniciar el contador no requiere nada que la base no permita con un
  procedimiento controlado. Un restablecimiento no borra cláusulas ni citas.

## Consecuencias y límites

- `ai_citations.extracted_clause_id` conserva `ON DELETE CASCADE`: la protección de las citas depende de que el código
  nunca borre cláusulas vigentes ni sustituidas (solo el pendiente y la baja de cuenta). Cambiarlo a `RESTRICT`
  exigiría reordenar los borrados de pruebas y de la baja; queda como mejora (R133).
- La columna se agrega sin relleno: las filas existentes quedan como vigentes o pendientes según su `confirmed_at`.
- `down` se detiene si ya existe histórico o un reanálisis pendiente junto a lo vigente, para no perder datos; se
  puede revertir sin pérdida en una base donde aún no se ha reanalizado.
- Un trámite creado con un requisito conserva su `source_clause_id` apuntando a la cláusula (ahora sustituida) con la
  que se creó; los trámites nuevos usan lo vigente.
- Una consulta en vuelo durante la confirmación puede usar el análisis anterior; es coherente (la respuesta registra
  sus citas y la cláusula sustituida se conserva).

## Aplicación

- `seguria_test`: aplicada (`npm run db:test:migrate`; `down` y `up` verificados).
- `seguria_dev` y `seguria_manual`: pendiente, con respaldo y el backend detenido:
  `npm run db:migrate` (dev) y `npm run db:manual:migrate` (manual). Reversión: `npm run db:migrate:undo` y
  `npm run db:manual:migrate:undo`.
- Supabase demo: pendiente (`npm run db:demo:migrate`), no aplicada.

## Nota del 2026-12-11

El estado mostrado y el que valida la confirmación salen de la misma regla, basada en las cláusulas existentes (ADR 0034, enmienda del 2026-12-11, punto 6). Antes, un reanálisis interrumpido mostraba un resultado pendiente que la confirmación rechazaba. Sin petición expresa de reanalizar, una versión con resultado no se vuelve a leer.
