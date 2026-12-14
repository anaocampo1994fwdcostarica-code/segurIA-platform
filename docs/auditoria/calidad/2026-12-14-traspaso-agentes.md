# Traspaso entre agentes — 2026-12-14

Rama de trabajo actual: `fix/ci-verde`, creada desde `Ana` (`bf66cad`), sin push; primer commit `aca4c7c` (solo formato). Congelamiento de código: 14/12 a las 21:00 (después, solo correcciones que rompan la demo y con aprobación de la responsable).

## Estado (sesión de Claude)

- Commits locales del día, sin push: `e27dfef`, `c18652a`, `2cd8939`, `141073a`, `dd7547f`, `98458d7`, `6a1b3e6`, `1db180f`, `8149193`, `06a83b1` y este documento. No se comprobó que cada commit pase las pruebas por separado.
- **Sin confirmar, de una sesión de Codex iniciada a las 13:01:** `roleHome.ts`, `BusinessDashboardPage.tsx`, `accountDeletionErrors.ts` y sus pruebas (`account-deletion`, `private-routes`, `profile`) renombran «Administrador de SegurIA» a «Administrador de plataforma»; además `chat-data.test.js` y `registration.test.js`.
- El árbol `base-head` se eliminó (junctions de `node_modules` retirados sin recursión). `../baseline` no se tocó.
- El 3001 sigue con el código cargado a las 09:18; `seguria_manual` no se consultó ni se modificó.

## Decisiones

- Asegurada de prueba: Daniela Mora Rojas. Póliza oficial: `docs/demo/Poliza_SegurVida_Medico_Integral_Empresarial_v1.0_2026-12-12.pdf`.
- Se conserva el Administrador SegurIA (RF-23 a RF-27). Fuera de alcance: gestión de asegurados del Gestor, rediseños y la ruta nueva de «Explicar con IA».
- Saldo pendiente: solo trámites presentados; los cerrados no dejan saldo; los borradores descartados no cuentan.
- SegurIA orienta; no aprueba ni rechaza. Solo dice «No cubierto» si la pregunta trata únicamente de lo excluido.

## Pruebas

Comparación contra el árbol limpio `c2e0fea`, en serie sobre `seguria_test`. Lint y `tsc -b` sin errores.

| Suite | Árbol limpio | Actual (`bf66cad`) | Nuevos reales |
|---|---|---|---|
| Integración | 101 de 350 | 101 de 362 | 0 |
| Unitarias de backend | 15 de 1689 | 15 de 1774 | 0 |
| Frontend | 6 de 761 | 22 de 770 | 0 (18 fallan solo en la suite completa; sus archivos pasan aislados, 107/107) |

Los 101 fallos de integración de la base son más que los conocidos; su causa no se investigó.

## Verificación en navegador (copia en `seguria_test`, API 3101 y Vite 5273, proveedor simulado)

Lectura de la póliza: 14 beneficios, 25 exclusiones, 5 períodos de espera, máximo ₡50.000.000, deducible ₡75.000, coaseguro 10 % y 30 %, copagos ₡5.000 y ₡8.000, ••••0184, vigencia 01/01/2027–31/12/2027. Hospitalización de ₡2.000.000: ₡1.732.500 / ₡267.500 con deducible pendiente y ₡1.800.000 / ₡200.000 agotado. La frase única de la situación no quedó en ninguna tabla, exportación ni historial; un envío creó un registro.

## Migraciones

Pendientes en `seguria_manual`: `20261222000001-provider-medical-details` y `20261225000001-document-consolidation-versions`. Ensayadas en un clúster desechable sobre el respaldo del 11/12 (sin diferencias de datos). **No ejecutar sin autorización** ni con otro agente editando.

## Pendiente

1. Autorización para migrar y reiniciar el 3001 (`npm run manual`, sin `--watch`), y recorrido allí con Daniela.
2. Detener la sesión de Codex o coordinar sus archivos.
3. La póliza cargada desde «Analizar mi póliza» queda como «Médico · Sin confirmar» y «Aseguradora no indicada» en chat, reembolsos y finanzas.
4. Sin aseguradora vinculada, Red de atención no muestra proveedores. Los ya sembrados quedan «ramo no especificado»; completarlos es un `UPDATE` que requiere autorización.
5. SeguroChat: TC-001, 002, 004, 009 y 015 responden «pendiente de información, requiere revisión» en lugar del resultado de la sección 31.
6. Ejecución real con DeepSeek: sin autorizar. Plan: una pregunta (cirugía programada), 3 llamadas previstas, `AI_MAX_ATTEMPTS=1`, `AI_MAX_RUN_CALLS=5`, `LLM_MAX_TOKENS=1024`, `AI_TOTAL_CAP_USD=0.015` con un `AI_SHARED_LEDGER_FILE` nuevo.
7. Auditoría (solo lectura): sin fallos de seguridad críticos ni altos en lo revisado; la recuperación es léxica (no llamarla semántica) y las respuestas deterministas no son IA.

## Pendientes anotados, sin corregir

- SeguroChat: TC-001, 002, 004, 009 y 015 responden «requiere revisión».
- SeguroChat, preguntas abiertas: muestran citas sin texto de resumen.
- La póliza aparece como «Médico · Sin confirmar» en SeguroChat, reembolsos y finanzas.

Verificado, no es un pendiente: la frase única de la situación **no** quedó guardada (comportamiento correcto de privacidad).

## Reglas vigentes

`AI_REAL_EXECUTION=off` y sin DeepSeek. Sin migraciones ni `UPDATE` en `seguria_manual` sin autorización. Sin `undo`/`down`, push, merge, rebase, stash ni reset. Nunca mostrar ni copiar la clave.

## Notas de la sesión de Codex (conservadas tal como las escribió)


- En la corrida unitaria completa: 1755/1770 pasan; quedan los mismos 15 fallos ya identificados contra `baseline`: 13 `intelligence-flow`, 1 `business-routes` por `policy_created` no emitido y 1 `api-exposure` por rutas ausentes. No apareció un fallo nuevo en esa corrida.
- El fallo adicional reportado anteriormente para `business-routes` (el test de lecturas GET) era una expectativa desactualizada de `/api/documents/insights`; se actualizó para incluir `claimRequirements` y el test focal pasó.
- Los cinco cambios solicitados están presentes: coincidencia específica de exclusiones con cita y respuesta ambigua sin afirmación; borradores descartados fuera del saldo; ramo faltante rotulado y seed con ramo; cantidades con decimales exactos; registro determinista de mejor esfuerzo.
- También están presentes los rótulos de IA desactivada, respuesta guardada y modo en historial. Suites frontend focales: 4 suites, 76 pruebas aprobadas. Typecheck y lint frontend aprobados; lint backend aprobado.
- Registro: integración focal aprobada, 7/7, con rol Asegurado por defecto y rechazo de `role` extra. El test de saldo por moneda pasó aislado, 1/1, con borrador descartado y montos decimales.
- Se revisó otra vez el test entero `chat-data`: dos pruebas ajenas al saldo dependen del fixture de consentimiento legal y fallan si ese fixture no está preparado; no se clasifican entre los 15 fallos unitarios de baseline.
- El test `/api/documents/insights` ya no es un fallo vigente. No se rehizo la comparación completa contra baseline.

