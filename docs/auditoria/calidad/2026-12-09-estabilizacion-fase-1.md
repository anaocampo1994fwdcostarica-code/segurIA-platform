# SegurIA — estabilización de Fase 1.1

Fecha de revisión: 2026-12-09 (hora local del usuario). Rama: `Ana`.

## 1. Estado del repositorio

La revisión de inicio reportó 206 archivos rastreados modificados, 367 entradas pendientes y staging vacío. El último recuento local vuelve a mostrar 206 rutas en `git diff` y 368 entradas de `git status --porcelain` tras añadir fixtures/tests; parte de la diferencia proviene de rutas no rastreadas, eliminadas y existentes antes de esta fase. Se preservaron todos los cambios y no se ejecutaron `reset`, `clean`, `stash`, `restore`, staging, commit, push ni cambio de rama. Rama final: `Ana`. Staging final: vacío.

Git no permite atribuir ediciones sin commit a Claude, Gemini u otro autor. La lista de procesos no mostró nombres de esos agentes, pero `node`, Chrome/Edge y Codex estaban activos; no se interrumpió ninguno. No hay evidencia suficiente para asignar cambios por autor.

## 2. Respaldo y recuperación

Se conservó el respaldo anterior a Fase 1 y se creó un respaldo privado adicional fuera del repositorio:

`%TEMP%\seguria-phase11-20261210T011629Z-c0ba57`

Incluye patch de archivos rastreados, ZIP de rutas nuevas relevantes, estado y resumen Git. Se excluyeron `.env*`, dependencias, `.git`, archivos médicos/documentales, respaldos privados, temporales y archivos de consumo. El ZIP contenía 197 entradas y ninguna coincidencia con las exclusiones; SHA-256 del patch: `DE25977BC1E812C93B00AB317B7D45B7A0FBD8A86AE2204F8EEE1F6FCB68698C`; SHA-256 del ZIP: `1447714E820A00751D89B7C10F9C5FA7EAAA9EFF3EDDFBB3C5A3CF45495679C`. El patch pasó `git apply --check --ignore-space-change` contra HEAD. No se sobrescribieron respaldos previos.

## 3. Recuperación frontend

El respaldo contiene diez declaraciones `it/test` (dos parametrizadas; 17 escenarios concretos); la versión actual conservaba tres. Las tres actuales permanecen: cargar/seleccionar sin disparar IA automáticamente, leer insights persistidos sin refresco automático, y cargar finanzas sin solicitar explicación automáticamente.

| Prueba anterior | Comportamiento | Vigencia / API anterior | API actual | Resultado de recuperación |
|---|---|---|---|---|
| seguimiento personal con filtros, requisitos, documentos y asistentes | filtrar, ver requisitos/citas y actualizar estado | Mixta; `checkClaimDocuments`, `askClaimAssistant`, `attachClaimDocument` | `getClaimInsights`, `refreshClaimInsights`; carga en expediente | Reemplazo parcial; filtros, historial/citas y acciones actuales necesitan más pruebas |
| crear reclamo sin pólizas | aviso y alta luego de agregar póliza | Vigente; `listOwnPolicies`, `createClaim` | Igual | Pendiente de adaptar |
| finanzas por moneda y registrar movimientos | resumen, selector CRC/USD, gasto | Vigente; `getFinanceSummary`, `createExpense` | Igual | Pendiente de adaptar |
| estado vacío de finanzas | no inventar movimientos | Vigente | Igual | Aún cubierto de forma básica por el caso actual |
| separar otros gastos de gasto directo | presentación contable | Vigente | resumen vigente | Pendiente de adaptar |
| `it.each` estados FinancialInsights (5) | estados live/simulado/error/validator/sin datos | Interfaz anterior síncrona | lectura `getFinanceInsights`, acción explícita `requestFinanceInsights` y vistas persistidas | API obsoleta; deben adaptarse sus estados a `InsightView` |
| `it.each` errores IA finanzas/reclamos (4) | errores y consentimiento | APIs de solicitud antigua | errores del refresh/solicitud actuales | API anterior obsoleta; cobertura vigente pendiente |
| cita en versión activa y falta de requisitos confirmados | citas navegables y aviso | `checkClaimDocuments`, `askClaimAssistant` | `ClaimInsights`/citas actuales | Adaptar; pendiente |
| adjuntar documento existente | asociación documental heredada | `attachClaimDocument` | flujo de carga del expediente | UI reemplazada; la API heredada permanece, no se debe restaurar el test sin aclarar su uso |
| carga de original | carga real y sin IA | `uploadClaimExpedientFiles` ya no estaba comprobada por el test actual | API nueva de expediente | Se añade test de componente, ver abajo |

Se añadieron cuatro pruebas de componente sintéticas: carga PDF+PNG y respuesta exitosa, error de carga conservando pendiente, actualización de categoría/orden y manifiesto con rotación/exclusión en preview, confirmación de exclusión y generación/descarga/versionado. Las tres pruebas existentes de página siguen pasando. No se alteró código de producto. El test nuevo no demuestra HTTP, PostgreSQL ni almacenamiento remoto.

## 4. Pruebas y resultados reales

- Backend: `npm test -- --runInBand tests/unit/claim-expedient-input.test.js tests/unit/claim-expedient-pdf.test.js tests/unit/document-storage.test.js --selectProjects unit`: 3 suites, 31 tests pasados. Incluye JPEG sintético 2×2 y validaciones PDF/PNG/JPEG, hash y composición local.
- Frontend: `npm test -- --runTestsByPath tests/claims-finance-pages.test.tsx tests/claim-expedient.test.tsx --runInBand --silent`: 2 suites, 7 tests pasados.
- Frontend TypeScript: `npm run typecheck`: pasó.
- ESLint selectivo: `npx eslint tests/claims-finance-pages.test.tsx tests/claim-expedient.test.tsx` y `npx eslint tests/support/synthetic-image.js tests/unit/claim-expedient-input.test.js`: pasaron.
- El lint de paquete que ejecuta `eslint .` se interrumpió porque recorre el árbol amplio; no se usó como verificación selectiva.
- No se ejecutó suite de integración en esta fase. El `globalSetup` existente invoca `db:migrate` y `db:seed:all`; ejecutarlo violaría la restricción expresa de no ejecutar migraciones. La base de pruebas ya mostraba la migración objetivo como `up`, pero esa observación es solo lectura y no sustituye pruebas HTTP nuevas.
- No se ejecutó navegador; no se declara validación visual.

La suite completa previamente tenía fallas/timeout. La consulta estática encontró Jest integration serial, `statement_timeout` PostgreSQL 15 s, conexiones con `acquire` configurable y `forceExit` desactivado. Se había reparado una falla de orden de rollback de catálogo, y una ejecución completa posterior pasó catálogo 6/6; persiste timeout/falla en la suite amplia. No se puede atribuir con evidencia concluyente a PostgreSQL, pool, bloqueos, fixture compartido o regresión sin logs de handles/DB. No se subieron timeouts ni se desactivaron pruebas.

## 5. Supabase, almacenamiento y migraciones

- Supabase CLI no está disponible en PATH ni en dependencias locales; Docker CLI existe, pero el daemon no está disponible. No se intentó iniciar/reinstalar servicios.
- PostgreSQL local y API escuchaban en 5432 y 3001; 5173 y puertos Supabase locales no escuchaban. No había stack Supabase local operativo detectable.
- La base manual y la base de pruebas reportaban `20261219000001-claim-expedients` como `up`. No se ejecutó SQL de migración, migrate ni seed en esta fase.
- Identificador `20261219000001` es posterior a la fecha del cliente 2026-12-09 (19 de diciembre). Es riesgo de cronología/orden; no se renombró ni modificó porque figura aplicada.
- Storage privado local existe, propietario coincide con el usuario actual y la ACL consultada no mostró permisos de escritura/lectura a principales amplios. No se abrieron documentos ni se comprobó coherencia fila-objeto para documentos persistidos. El test de integración no está ejecutado, por lo que esa coherencia queda pendiente.
- No se verificó un bucket Supabase remoto privado; el servicio no estaba operativo.

## 6. IA y datos

En el código, `AI_REAL_EXECUTION` tiene default `off` y `RECOVERY_LIMIT` vale 3. El setup Jest de integración fuerza proveedor simulado, bloquea llamadas de red de proveedor en Jest, elimina claves DeepSeek heredadas y no usa ledger compartido. No fue posible certificar sobrescrituras del proceso manual activo: no se encontró archivo de runtime de esa instancia ni se leyó `.env` real. Por eso el entorno activo queda no verificado y no se ejecutó integración. No se activó DeepSeek, no se hicieron llamadas reales y no se modificó/reinició el ledger.

## 7. Riesgos y límites de seguridad

- A nivel estático, expediente y metadata filtran por propietario y rol; rutas de reclamo rechazan gestor/admin; contenido descargable usa scope/controles de acceso; SHA-256 se verifica al leer. Las pruebas nuevas de componente no prueban estos controles dinámicos.
- Quedan pendientes pruebas API de usuario propietario, otro asegurado, gestor, administrador, sesión ausente e IDOR por `claimId`/`documentId`/versión.
- Queda por comprobar rollback de almacenamiento si falla DB y limpieza de objetos huérfanos, consistencia tras reinicio, nueva sesión, idempotencia HTTP y versión previa conservada.
- El archivo multimedia sintético de test evita datos personales. No se accedió a expedientes médicos reales.

## 8. Protocolo de validación visual pendiente

Usar entorno local aislado y usuarios/objetos totalmente sintéticos; no cargar documentos reales.

1. Escritorio, ruta del portal asegurado **Reembolsos e indemnizaciones** (según navegación autenticada; confirmar URL en el build activo). Abrir reclamo sintético y revisar carga de PDF, JPG y PNG, categorías, estados/error/reintento, original visible y descarga.
2. Ordenar documentos y páginas; girar página; excluir una página y cancelar/confirmar diálogo. Confirmar que el original sigue visible y descargable.
3. Abrir preview, comparar cantidad/orden/rotación/exclusión y generar versiones 1 y 2; verificar lista de versiones, hash visible y descarga de PDF válido.
4. Repetir a 390×844 px en móvil: campos/botones accesibles, no desbordamiento horizontal, preview cerrable, lista y controles utilizables.
5. Datos: titular “Persona Sintética”, póliza “SINT-F1-001”, reclamo “Reembolso sintético”, PDF de dos páginas con contenido neutro, JPEG/PNG 2×2. No utilizar información médica.
6. Criterio: errores legibles, confirmaciones requeridas, orden/manifiesto coherentes, versiones anteriores conservadas y ninguna llamada de IA automática.

## 9. Agrupación propuesta de commits (sin staging/commit)

El árbol contiene modificaciones previas mezcladas y no se debe comprometer por rutas enteras sin revisar hunks. Propuesta futura, dependiente de autorización:

| Orden | Mensaje sugerido | Archivos/hunks y dependencias | Riesgo/verificación |
|---|---|---|---|
| 1 | `chore(config): align runtime and test environment` | cambios de infraestructura/config/env y setup; separar de llaves locales | secretos/config mezclados; diff revisado, lint/config tests |
| 2 | `feat(persistence): add claim expedient schema` | migración aplicada, modelos/registro/relaciones | ID futuro y migración aplicada; verificación de esquema previa, no renombrar |
| 3 | `feat(security): scope private documents and case access` | access context, storage privado, guards y propiedad | puede mezclar seguridad previa; pruebas IDOR y roles |
| 4 | `feat(catalogs): add document type catalog` | catálogo/hunks de migración y servicios | requiere persistencia; validar seed y scopes |
| 5 | `feat(documents): implement multiformat claim expedients` | servicios/rutas/schema PDF y frontend expediente | diferenciar hunks de cambios anteriores en ClaimsPage/services |
| 6 | `test(documents): cover multiformat claim expedients` | fixtures/unit/frontend tests actuales; sumar integración solo tras autorización de ejecución segura | la nueva integración API permanece pendiente |
| 7 | `feat(ai): persist claim and finance insights` | servicios, trabajos, límites y UI IA | alto riesgo de consumo/ledger; mantener modo simulado y revisar por separado |
| 8 | `docs(audit): record phase 1 stabilization` | este informe y documentos de cierre | verificar no incluir fuentes privadas |

La separación de archivos mezclados puede requerir staging interactivo por fragmentos después de una revisión nueva. No atribuir autoría por proceso ni asumir que cada archivo modificado pertenece a Fase 1.

## 10. Recomendación

Fase 1 aún no está lista para cierre formal. La unidad PDF/JPEG/PNG y UI de componente tienen cobertura sintética satisfactoria; falta ejecutar integración HTTP contra `seguria_test` ya preparado sin migraciones, completar recuperación de comportamientos vigentes (filtros, creación sin póliza, finanzas por moneda, movimientos, insights/errores y citas), ejecutar visual escritorio/móvil y resolver el diagnóstico de timeout con evidencia. La migración aplicada tiene identificador futuro y debe permanecer intacta hasta decisión explícita.

No se hizo staging, commit, push, merge, migración ni despliegue. No se inició Fase 2.
