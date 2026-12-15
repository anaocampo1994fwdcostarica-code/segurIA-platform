# SegurIA — Continuidad y checkpoints controlados

Fecha: 2026-12-09 (America/Costa_Rica)
Rama: `Ana`
Responsable de la recuperación previa: Claude. Los cambios previos y el checkpoint integrado conservan esa procedencia; Codex no se atribuye esas implementaciones.

## Checkpoints locales

| Commit | Alcance |
|---|---|
| `0fb3752` — `chore: checkpoint integrated SegurIA development state` | Checkpoint integrado de 418 rutas: las 417 rutas propuestas y el manifiesto de 430 rutas. Consolidó el estado existente sin push ni merge. |
| `c643d5b` — `feat(claims): reuse saved documents in expedients` | Búsqueda, vista previa, categorización y asociación de documentos privados ya guardados; desvinculación con confirmación, historial y conservación del original. Incluye pruebas y OpenAPI. |

El checkpoint inicial excluye ocho archivos de skills privados y cinco imágenes sin uso o procedencia/licencia comprobable. Se preservan en el árbol local. No se incluyeron `.env`, respaldos privados ni archivos temporales. El manifiesto deja constancia de que la propuesta coincide en cantidad (417) tras excluir 13 rutas; no se recibió una lista original de Claude para certificar identidad ruta por ruta.

## Procedencia y verificación

Claude reportó 2.334 pruebas: 1.462 unitarias backend, 264 de integración y 608 frontend. Al repetir con `AI_REAL_EXECUTION=off`, `RECOVERY_LIMIT=3` y sin ejecutar `agent-real-consumption.test.js` (que cambia internamente la ejecución a `manual`), se verificaron 1.462 unitarias, 261 de integración y 608 frontend. No se ejecutó ninguna llamada real a IA ni se modificó el ledger.

Para la continuidad del expediente se añadieron verificaciones focalizadas posteriores:

- Frontend `claim-expedient.test.tsx`: 17 pruebas aprobadas.
- Integración HTTP `claims-finance.test.js`: flujo completo aprobado en `seguria_test`, con categoría, deduplicación, rechazo IDOR y desvinculación sin borrar el documento.
- Unitarias `claims-finance.test.js`: 9 pruebas aprobadas.
- Lint backend, TypeScript frontend, Prettier de los archivos tocados y build frontend: aprobados.

El build conserva advertencias de Vite por chunks mayores de 500 kB y recursos de imagen grandes; no impidieron compilar.

## Bases locales y respaldos

| Base | Identidad/estado | Migraciones | Resultado |
|---|---|---|---|
| `seguria_test` | Identidad de prueba previamente verificada | Todas `up` | Se usó exclusivamente para pruebas sintéticas. |
| `seguria_dev` | Conexión efectiva `seguria_migrator`, `127.0.0.1:5432`; 0 usuarios, 0 documentos y 0 archivos de almacenamiento privado | `20261219000001` y `20261219000002` aplicadas; todas `up` | Se migró tras crear el respaldo cifrado `20261210040015-dev-protegido`. Se comprobaron descifrado, hashes y lectura del archivo con `pg_restore --list`. |
| `seguria_manual` | Identidad efectiva del migrador verificada; 15 cuentas y 17 documentos | `20261219000001` está `up`; `20261219000002-fix-document-type-labels.js` sigue `down` | No se migró. Una cuenta no usa un dominio reservado de prueba y no se pudo confirmar que todo el conjunto sea sintético. No se inspeccionó el contenido de los documentos. |

Antes de revisar `seguria_manual` se creó el respaldo cifrado `20261210035009-protegido` (17 archivos de almacenamiento privado, sin inspeccionarlos) y su clave protegida por DPAPI. El paquete se descifró en una carpeta temporal controlada, se verificaron hashes y `pg_restore --list` pudo leer el dump; la carpeta temporal propia se eliminó. La base manual no fue modificada por la migración pendiente.

El backend manual que atendía `127.0.0.1:3001` se identificó como `node src/config/start-manual.js`, se detuvo solo para tomar el respaldo y se reinició. `GET /api/ready` responde `ready` con PostgreSQL conectado. El reinicio heredó `AI_REAL_EXECUTION=off`; el entorno manual configura el simulador y el modo real queda apagado por defecto. `RECOVERY_LIMIT` permanece en 3. No se activó DeepSeek ni se cambió el ledger.

## Handoff para QA visual con Gemini

La validación visual en navegador queda pendiente; Gemini no se ejecutó desde este checkpoint. Handoff sugerido, usando solamente el usuario sintético `asegurado.a@example.test` del fixture manual y su credencial local protegida (no copiarla a notas, prompts ni capturas):

1. Usar el frontend local y el backend manual en `http://127.0.0.1:3001`; iniciar sesión con el fixture sintético. No abrir documentos preexistentes en `seguria_manual` mientras siga pendiente clasificar sus datos.
2. Preparar una póliza y un trámite de prueba sintéticos con los fixtures aprobados. Crear archivos de prueba sin datos personales y probar carga PDF/JPG/PNG, categoría, orden/rotación, exclusión confirmada, vista previa y generación del PDF.
3. Subir un PDF sintético a “Mis documentos”; volver al trámite, buscarlo, previsualizarlo, asignarle categoría y vincularlo. Confirmar que no se carga una segunda copia, recargar y revisar que la asociación persiste.
4. Desvincular el documento con confirmación y revisar que desaparezca del trámite pero permanezca en “Mis documentos”. Comprobar tamaños de escritorio y móvil, teclado, mensajes de error y estados de carga.
5. Mantener la IA real apagada y no capturar contraseñas, tokens, documentos ni datos preexistentes.

No hay evidencia todavía de esta revisión visual ni de navegación real con Gemini.

## Estado del repositorio y pendientes

- `Ana` conserva los commits locales sobre `origin/Ana`; no se hizo push, merge ni cambio de rama.
- Los únicos archivos no versionados esperados son las ocho skills privadas y las cinco imágenes excluidas, que permanecen preservadas.
- En la comprobación final, `claude.exe` seguía abierto. Su CPU no cambió en una muestra de cinco segundos y dos lecturas de `git status` coincidieron; no se detectaron modificaciones concurrentes y el proceso no se detuvo.
- El único bloqueo técnico pendiente de estas tareas es la migración de `seguria_manual`: antes se requiere clasificar de forma verificable la cuenta no reconocida y los documentos existentes como sintéticos, o decidir una política que permita operar esa base. No se debe forzar la migración con la evidencia actual.
- La suite completa no se repitió después de los cambios focalizados; sí se ejecutaron las pruebas relacionadas descritas arriba.
- No se ejecutaron migraciones remotas, tareas de infraestructura, seeders en manual/dev ni flujos de IA real.
