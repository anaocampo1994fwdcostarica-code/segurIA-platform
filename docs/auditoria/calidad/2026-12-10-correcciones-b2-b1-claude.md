# Correcciones B2 y B1 (Claude Code)

**Fecha:** 2026-12-10 · **Rama:** `Ana` · **Base:** `54fbfa3` (checkpoint de Codex) · **Autorizado por:** la responsable.

Todo se ejecutó en local, con datos sintéticos y proveedor de IA simulado. Sin DeepSeek real, sin consumo, sin push, sin merge y sin tocar `seguria_manual`, `seguria_dev` ni Supabase.

## Antes de usar la demo local

`seguria_manual` **no** tiene la migración `20261221000002`, y el backend del puerto 3001 sigue con el código con el que arrancó. Hasta migrar (requiere autorización) y reiniciar, el entorno manual no refleja estas correcciones. Si se reinicia sin migrar, guardar un deducible o copago contractual falla.

## Causa raíz y corrección

| ID | Causa | Corrección |
|---|---|---|
| B2.1 | El análisis contractual enviaba el id del documento como versión de póliza. El individual fallaba contra la FK de `agent_runs` después de llamar al modelo (reproducido). El conjunto atribuía la lectura a una versión que no había leído. | Las lecturas contractuales quedan en la póliza con `policy_version_id` nulo. PolicyReader no recibe herramientas de versión en ese caso y `findLatestResult` sin versión devuelve `null`, para no traer resúmenes de otra póliza. |
| B2.2 | El CHECK de `policy_contract_clauses` no admitía `deductible` ni `copay`; se perdía el lote completo. | Migración nueva y aditiva; los dos tipos en el esquema Zod, OpenAPI y el formulario. |
| B2.3 | Los análisis contractuales no escribían en `ai_interactions`. | Se registra cada desenlace; el historial va en la misma transacción que las propuestas. |

Registro en `ai_interactions`:

| Desenlace | `status` | `error_code` |
|---|---|---|
| Respuesta con propuestas | `answered` | |
| Respuesta sin citas válidas o abstención | `insufficient_info` | |
| Límite o aclaración | `provider_error` | `AI_INVALID_RESPONSE` |
| Fallo del proveedor | `provider_error` | el del error |
| Fallo al guardar | `provider_error` | `PERSISTENCE_FAILED` (la respuesta HTTP es 500 con ese código) |

- Dos solicitudes dejan dos registros (son dos llamadas); las cláusulas idénticas no se duplican.
- El consumo registrado es el de la ejecución; en simulado queda `is_simulated = true` y sin tokens. No se tocaron presupuesto ni ledger.
- Un fallo de guardado ya no escribe la consulta SQL (con texto de la póliza) en el log.
- En el historial de la interfaz, «El servicio no respondió» pasó a «No se pudo completar».

**Migración:** `backend/src/database/migrations/20261221000002-contract-clause-deductible-copay.js`. Aplicada solo en `seguria_test`; reversión probada. La reversión se niega si ya hay filas de deducible o copago.

## Pruebas

Nuevas de integración (PostgreSQL, motor y servicios reales; solo se simula el proveedor):

- `contract-policy-reader.test.js` (9): análisis individual y conjunto, deducible y copago, citas por documento y página, confirmación y resolución por fecha, repetición, no mezcla con otra póliza, atomicidad ante fallos de guardado, acceso ajeno / otro rol / sin consentimiento, registro manual. Antes de corregir fallaban 6 de 9.
- `contract-policy-reader-provider.test.js` (1): rechazo del proveedor.

## Calidad

| Comprobación | Antes (`54fbfa3`) | Después |
|---|---|---|
| Cobertura global de ramas backend (mínimo 75 %) | 73,91 % | **75,72 %** |
| Unitarias backend | 116 suites / 1519 | 120 suites / 1565 |
| Integración backend | 31 suites / 279 (informe de Codex) | 33 suites / 289 |
| Frontend completo con cobertura | sin corrida completa | 66 suites / 618 (ramas 81,29 %) |
| Formato backend | 50 archivos | 0 versionados |
| Formato frontend | 17 archivos | 0 |
| Lint, TypeScript, build | pasan | pasan (aviso de chunk > 500 kB) |

- No se cambiaron umbrales, exclusiones ni reglas.
- En este equipo `npm run format:check` del backend sigue marcando `evals/.gasto-real.json`: es un registro de gasto ignorado por Git, no se tocó y no existe en la CI.
- Formato: los árboles sintácticos de los 68 archivos son equivalentes antes y después.
- **Fallo intermitente:** la primera corrida completa de integración dio 4 fallos en `auth-session.test.js` (sesiones sobrantes: 5 en lugar de 0). Sola pasó 15/15 y la segunda corrida completa pasó 289/289. Codex estaba inactivo. Causa sin determinar; las pruebas cuentan todas las sesiones de la base, no solo las suyas.
- **La CI remota no se ejecutó** (no hay push).

## Commits

| Hash | Mensaje |
|---|---|
| `69f7dc0` | fix(db): admite deducible y copago en cláusulas contractuales |
| `0379455` | fix(agents): no atribuye lecturas contractuales a versiones de póliza |
| `7437c02` | fix(ai): registra el historial de los análisis contractuales |
| `2e66a95` | test(integration): verifica la persistencia de los análisis contractuales |
| `5f809f1` | style: aplica el formato oficial del repositorio |
| `d2369f2` | test(backend): cubre el expediente contractual y sus cláusulas |

Este informe va en un commit documental posterior. La lista de archivos de cada commit: `git show --stat <hash>`.

## B3: estado de citas, costos y ClaimAssistant

Revisión de `b5ca22b`, `5b8eead` y `3917c5f`. «AUD» se refiere a la auditoría del 10/12.

| Hallazgo | Estado | ¿Afecta la demo médica? | Evidencia / falta |
|---|---|---|---|
| AUD-01 guardar citas de beneficio o cláusula | **Corregido** | Ya no | Migración `…001` e integración en `policies-documents` (pasa). La exportación de datos sigue sin incluir el tipo y la fuente de esas citas. |
| AUD-12 rótulo de esas citas | **Pendiente, ahora visible** | **Sí** | `AssistantAnswer.tsx:68` y `Citations.tsx:34` solo tratan `clause` como parte de la póliza: una cita contractual se mostraría como información general. |
| AUD-03 estimación de costos | Parcial | **Sí** | Ya no calcula si falta un dato. Según el código, el copago porcentual extraído por PolicyReader llega sin monto (`validateReading` exige moneda) y `cost.handler` espera monto sin moneda: con la póliza sintética no habría cifra. Falta probarlo y resolver varios candidatos (toma el primero). |
| AUD-15 ClaimAssistant sin requisitos | **Pendiente** | Sí, si la póliza demo no tiene requisitos | `agent-jobs.service.js:193` solo encadena si DocumentCheck queda `current`. |
| AUD-02 beneficio o exclusión derogados | Parcial | Solo si se muestran endosos | Cubre cancelación con registro `not_contracted` y derogación por id. Una adenda sin registro nuevo no cambia el beneficio. |
| AUD-07, AUD-10 vigencia y cifras | Pendiente | Si se demuestra la resolución por fecha o importes | Sin cambios. |
| AUD-30 exportación de beneficios y cláusulas | Pendiente | No | Sin cambios. |

## Otros pendientes observados

- Las rutas de análisis contractual no aplican el limitador `consumption` de `/api/ai` (la cuota diaria sí).
- `policy_contract_clauses` no guarda monto ni moneda: un deducible o copago contractual llega al agente solo como texto.
- En el análisis conjunto, las páginas del `summary` son páginas virtuales del expediente.

## Continuidad para Codex

1. Partir del HEAD de `Ana`; todo el repositorio versionado ya está formateado: formatear lo nuevo con Prettier antes de cada commit.
2. Una lectura contractual **no** lleva `policyVersionId`. No volver a pasar el id de un documento como versión.
3. Las pruebas del flujo contractual no deben simular `runAgent`: así se ocultó B2.1.
4. Cobertura: margen de unas décimas sobre 75 %. Comprobar con `npm run test:unit -- --coverage`.
5. Orden sugerido: AUD-12, AUD-03 (copago porcentual) y AUD-15; después aplicar la migración en `seguria_manual` con autorización y probar el recorrido médico en el navegador.
