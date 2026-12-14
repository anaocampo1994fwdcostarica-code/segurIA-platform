# Traspaso entre agentes — 2026-12-14 (cierre de sesión, 15:45)

Este documento es el punto de partida de la próxima sesión. Sustituye los estados anteriores del mismo día.

## 1. Estado de Git

- Rama activa: **`fix/ci-verde`**, creada desde `Ana` (`bf66cad`). **Sin push ni merge.**
- Último commit de código: `2b7d975`; encima, solo el commit de este traspaso. Árbol de trabajo limpio.
- `Ana` sigue en `bf66cad`, 15 commits por delante de `origin/Ana` (`c2e0fea`). `fix/ci-verde` suma `aca4c7c` (formato), `dc78541` (traspaso) y los cuatro de abajo.
- La CI de `Ana` en GitHub está en rojo (ejecuciones 106–108: «Formato» y «Pruebas de integración»).
- `../baseline` (de Codex) no se tocó. `base-head` se eliminó.

## 2. Causas raíz de la CI

### Aplicadas

| Causa | Commit | Verificación |
|---|---|---|
| 5 · Ocho rutas sin clasificar ni documentar | `38c0376` | `api-exposure` y `openapi` unitarias pasan |
| 6 · `benefit_usages` sin anotar en el diccionario | `420ec63` | `data-dictionary` pasa (55 tablas) |
| 7 · `phase-7-8` no esperaba `{ service }` | `5e0e306` | 12/12 |
| 8 · Jest de frontend sin tope de procesos | `2b7d975` | 770/770, incluso sin `--runInBand` |

Además, `aca4c7c`: solo formato (26 archivos).

### Pendientes (esperan aprobación; no aplicar sin ella)

**Causa 1 — el lector ignora líneas «TIPO: texto» si no hay un título de sección antes** (`cb59678`).
- La responsable había aprobado: añadir títulos al PDF sintético. **Se comprobó que no basta** (quedan 8 fallos de integración en pruebas con páginas propias y se desplaza el índice `SYNTHETIC_PAGES[0][2]` de la prueba de inyección), así que se revirtió.
- Propuesta nueva, sin aprobar: en `deterministic-reader.js`, volver a `const labelled = section !== 'skip' && …` (hoy `section && section !== 'skip' && …`). Sin cambios de pruebas. Con experimento temporal: unitarias 15 → 2; integración 101 → 53; lectura de la póliza oficial idéntica (58 cláusulas).

**Causa 2 — subir una póliza o versión ya no emite `policy_created` / `policy_version_added`** (`ec532ba`, 10/12). 48 de integración y 1 unitaria.
- La prueba espera evento, ejecución de PolicyReader y confirmación; el código responde 201 sin evento y, al confirmar, 409.
- La documentación **no respalda claramente al código**: ADR 0034, puntos 1 y 12, da la razón a la prueba; su enmienda, punto 7, admite análisis como consecuencia de la acción de subir (la pantalla lo pide si hay consentimiento, `PoliciesPage.tsx`). El informe `2026-12-10-causa-raiz-carga-poliza-claude.md` dice que el retiro fue intencional y que el ADR no se actualizó.
- Qué quedaría oculto si la prueba tenía razón: una versión nueva no se analiza nunca; si falla la llamada de la pantalla, el error se descarta y no hay reintento; se deja de probar la cola automática para eventos de póliza.
- Propuesta: (a) enmendar el ADR 0034, actualizar pruebas y anotar el hueco de versiones **(recomendada)**; o (b) restaurar eventos y quitar la llamada de la pantalla.

**Causa 3 — SeguroChat responde exclusiones sin modelo.** 2 de integración (`intelligence` y caso SC-02).
- La prueba espera `exclusion_ai`, respondida, `mode: 'simulated'` (SC-02 exige además herramienta de delegación o búsqueda); el código devuelve la misma ruta y estado con `mode: 'none'`.
- HU-36 se cumple («respuesta con referencias o abstención; registra ejecución»).
- **La enmienda del ADR 0034 del 14/12, autorizada por la responsable, no está escrita**; el ADR aún dice que el Asistente solo usa cláusulas confirmadas.
- Qué quedaría oculto: la delegación del chat a ExclusionAI podría romperse sin detectarse.
- Propuesta: no cambiar el esperado; usar una pregunta abierta (va por el modelo) en la prueba y en SC-02, y añadir una comprobación de que la pregunta exacta responde en modo `none`.

**Causa 4 — el lector simulado por segmentos no consulta el análisis anterior.** 2 de integración (`agents-memory` y caso PR-04).
- Aprobada: corregir `agent-simulator.js` (función `reader`, rama `segmentNumber`) para que llame a `consultar_documento` y `recuperar_analisis_anterior` antes de leer, sin cambiar pruebas.
- Frenada porque sus pruebas no pueden pasar antes de la causa 1.

### Condiciones de la responsable

- Un commit por causa raíz, con su prueba pasando. Sin push ni merge.
- Prohibido omitir pruebas (`skip`/`only`), aumentar tiempos de espera, borrar aserciones o cambiar un resultado esperado sin explicar por qué el código es correcto. En cada cambio de esperado, el mensaje del commit explica el porqué.
- Antes de aplicar las causas 2 y 3: mostrar esperado frente a recibido, respaldo en anteproyecto o documentación (con archivo) y qué bug quedaría oculto (hecho; falta su respuesta).
- Al terminar: suites como la CI (`--runInBand`), umbrales de cobertura de frontend y backend y tabla final.

## 3. Fallos actuales por suite

| Suite | Estado en `fix/ci-verde` |
|---|---|
| Frontend | 770/770 |
| Unitarias de backend | 14 fallos de 1782 (13 `intelligence-flow`, causa 1; 1 `business-routes` «eventos de negocio», causa 2). En la corrida con cobertura salieron 15; el adicional no se identificó |
| Integración | **No se volvió a correr completa tras las causas 5–8.** Antes: 101 de 362. Estimado hoy: 100 (la causa 6 quita uno; los 2 de `api-exposure` son de la causa 1) |
| Lint, formato, `tsc -b`, build | Sin errores (verificado tras `aca4c7c` y en los archivos tocados después) |

Lint y formato locales avisan de `evals/.gasto-real.json` y `.chat-evidence/`, ignorados por Git.

### Los 53 de integración que quedan con la causa 1 aplicada

Medidos con un experimento temporal. Incluyen el de `data-dictionary`, ya corregido: **hoy serían 52**. En esa corrida hubo además 4 fallos por tiempo y orden (`user-roles` 1, `email-verification` 3) con otro proceso de pruebas en paralelo; no se cuentan.

| Archivo | Fallos | Causa |
|---|---|---|
| `insights-routes` | 22 | 2 |
| `agent-outbox-reliability` | 13 | 2 |
| `ai-engine-admin` | 11 | 2 |
| `agent-real-consumption` | 2 | 2 |
| `agent-evals` | 2 (PR-04 y SC-02) | 4 y 3 |
| `intelligence` | 1 | 3 |
| `agents-memory` | 1 | 4 |
| `data-dictionary` | 1 | 6 (corregida) |

- `insights-routes`: PolicyReader automático al incorporar; versión nueva activa su lectura; perfiles tras confirmar; cadena DocumentCheck→ClaimAssistant; documento y cambio de estado; estado terminal; finanzas explícitas y sin movimientos; estimación repetida; GET sin trabajos; evento repetido; clave única; SKIP LOCKED; dos «Actualizar»; tres reintentos; sin consentimiento; revocación; límite diario; sustitución sin borrar citas; recurso ajeno 404; roles 403/401; baja del titular.
- `agent-outbox-reliability`: alta y evento juntos; reconciliador; bootstrap; confirmado sin perfil; huella cambiada; límite diario; token de arrendamiento; trabajador desplazado (2 casos); vínculo ejecución-interacción; GET sin llamadas; revocación; baja de cuenta.
- `ai-engine-admin`: las 11 pruebas del panel (acceso, ventana, forma, privacidad, cifras, latencias, cola, huérfano, presupuesto, ejecuciones simuladas, lectura sin ejecución).
- `agent-real-consumption`: evento automático pendiente sin consumo; reinicio sin consumo.

## 4. Cobertura frente a umbrales (la CI seguiría en rojo)

| | Sentencias | Ramas | Funciones | Líneas |
|---|---|---|---|---|
| Frontend (umbral 80 en las cuatro) | 84,56 | **76,93** | 81,84 | 86,13 |
| Backend unitarias, hoy (80 / 75 / 80 / 80) | 80,64 | **68,67** | **73,28** | 82,64 |
| Backend con la causa 1 (experimento) | 82,35 | **70,55** | **76,53** | 84,14 |

Cerrarlo exige escribir pruebas, no bajar umbrales. No está entre las causas aprobadas.

## 5. Pendientes de la demo (sin corregir)

- SeguroChat: TC-001, 002, 004, 009 y 015 responden «pendiente de información, requiere revisión» en lugar del resultado de la sección 31.
- SeguroChat: las preguntas abiertas muestran citas sin texto de resumen.
- La póliza cargada desde «Analizar mi póliza» aparece como «Médico · Sin confirmar» (y «Aseguradora no indicada») en SeguroChat, reembolsos y finanzas.
- Privacidad: la frase única de la situación **no** quedó guardada en tablas, exportación ni historial, y un envío creó un solo registro. Es el comportamiento correcto; queda anotado como verificado, no como defecto.
- **Versiones de póliza sin analizar:** al agregar una versión nueva no se lanza ninguna lectura; hay que pulsar «Analizar póliza».
- Sin aseguradora vinculada, Red de atención no muestra proveedores. Los ya sembrados quedan «ramo no especificado» (completarlos es un `UPDATE` que requiere autorización).

## 6. Entorno, migraciones y IA

- `seguria_manual`: pendientes `20261222000001-provider-medical-details` y `20261225000001-document-consolidation-versions`. Ensayadas en un clúster desechable sobre el respaldo del 11/12. **No ejecutar sin autorización** ni con otro agente editando.
- El 3001 sigue con el código cargado a las 09:18 (`npm run manual`). No se verificó nada allí.
- DeepSeek: sin autorizar. Plan: una pregunta (cirugía programada), 3 llamadas previstas, `AI_MAX_ATTEMPTS=1`, `AI_MAX_RUN_CALLS=5`, `LLM_MAX_TOKENS=1024`, `AI_TOTAL_CAP_USD=0.015` con un `AI_SHARED_LEDGER_FILE` nuevo.
- `seguria_test`: se retiraron las cuentas sintéticas creadas para la copia (dejarlas rompe `auth-session` y `email-verification`).
- No quedan procesos propios en ejecución (copia 3101/5273 detenida).

## 7. Otros datos útiles

- Verificado en navegador (copia en `seguria_test`, proveedor simulado): lectura de la póliza oficial completa; hospitalización de ₡2.000.000 → ₡1.732.500 / ₡267.500 y ₡1.800.000 / ₡200.000; recorrido de la demo completo salvo lo anotado arriba.
- Auditoría de solo lectura: sin fallos de seguridad críticos ni altos en lo revisado; la recuperación es léxica y las respuestas deterministas no son IA.
- README desactualizado: dice 32 migraciones (hay 58), afirma acceso guiado M05 aunque `/asegurado/agentes` redirige, y repite la línea de RNF-06.
- Asegurada de prueba: Daniela Mora Rojas. Póliza oficial: `docs/demo/Poliza_SegurVida_Medico_Integral_Empresarial_v1.0_2026-12-12.pdf`. SegurIA orienta; no aprueba ni rechaza.
- Congelamiento de código: 14/12 a las 21:00 (después, solo correcciones que rompan la demo y con aprobación).

## Reglas vigentes

`AI_REAL_EXECUTION=off` y sin DeepSeek. Sin migraciones ni `UPDATE` en `seguria_manual` sin autorización. Sin `undo`/`down`, push, merge, rebase, stash ni reset. Nunca mostrar ni copiar la clave.

## Notas de la sesión de Codex (conservadas tal como las escribió, anteriores a lo de arriba)

- En la corrida unitaria completa: 1755/1770 pasan; quedan los mismos 15 fallos ya identificados contra `baseline`: 13 `intelligence-flow`, 1 `business-routes` por `policy_created` no emitido y 1 `api-exposure` por rutas ausentes. No apareció un fallo nuevo en esa corrida.
- El fallo adicional reportado anteriormente para `business-routes` (el test de lecturas GET) era una expectativa desactualizada de `/api/documents/insights`; se actualizó para incluir `claimRequirements` y el test focal pasó.
- Los cinco cambios solicitados están presentes: coincidencia específica de exclusiones con cita y respuesta ambigua sin afirmación; borradores descartados fuera del saldo; ramo faltante rotulado y seed con ramo; cantidades con decimales exactos; registro determinista de mejor esfuerzo.
- También están presentes los rótulos de IA desactivada, respuesta guardada y modo en historial. Suites frontend focales: 4 suites, 76 pruebas aprobadas. Typecheck y lint frontend aprobados; lint backend aprobado.
- Registro: integración focal aprobada, 7/7, con rol Asegurado por defecto y rechazo de `role` extra. El test de saldo por moneda pasó aislado, 1/1, con borrador descartado y montos decimales.
- Se revisó otra vez el test entero `chat-data`: dos pruebas ajenas al saldo dependen del fixture de consentimiento legal y fallan si ese fixture no está preparado; no se clasifican entre los 15 fallos unitarios de baseline.
- El test `/api/documents/insights` ya no es un fallo vigente. No se rehizo la comparación completa contra baseline.

## Actualización posterior al cierre de las causas de la CI (2026-12-14)

- Rama `fix/ci-verde`, sin push ni merge. Causas aplicadas: 1 (`0036960`), 3 (`335fa58`), 4 (`95d5810`), `demo-supabase-sql` (`fe0c0e5`), 2 (`5860777`) y versiones en la pantalla (`717d31b`). Backend: unitarias 1787/1787 e integración 363/363 con `--runInBand`; frontend 773/773.
- **Pendiente · `auth-session` intermitente:** en una corrida completa de integración fallaron 2 pruebas por tiempo de espera (30 s) y un bloqueo al borrar `auth_sessions`; aisladas pasan 15/15 y en la corrida siguiente completa también pasaron. Sin causa identificada; no se tocó. Sospecha: estado o procesos compartidos entre suites.
- **Pendiente · cobertura:** la CI seguiría en rojo por ramas y funciones de backend (unitarias) y ramas de frontend. No se bajaron umbrales.
- **Hallazgo:** `frontend/src/pages/private/AgentsPage.tsx` (664 líneas) no la importa ninguna ruta, solo su prueba; contradice el ADR 0034 (punto 9). Decisión pendiente: retirarla o dejarla.
- **Hallazgo:** la cobertura de backend de la CI solo cuenta las pruebas unitarias; el código cubierto solo por integración (p. ej. `document-library.service.js`, `privacy.service.js`) figura al 0 % de funciones.
