# Evaluación funcional SegurIA · 2026-12-07

**Skill:** `verificar-avance-seguria` (`.claude/skills/` y `.agents/skills/`, copias idénticas, no
versionadas) · **Rama:** `Ana` · **Commit:** `cee3d53` · **Metodología:** escala 0–7 de la skill;
la ponderación funcional está **PROPUESTA, no aprobada**.

## 0. Limitaciones que condicionan el informe

1. **Anteproyecto no legible en esta sesión.** `docs/anteproyecto/SegurIA_Anteproyecto_Multirramo.pdf`
   existe, pero no hay herramienta para extraer el PDF y no se autorizó instalar ninguna. La lista
   completa de RF, RNF, HU y criterios de aceptación **no es verificable**; solo se evalúan los
   identificadores citados en documentación versionada.
2. **Sin porcentaje funcional.** La ponderación de la skill no está aprobada; no se publica cifra,
   ni siquiera provisional, para evitar que se cite como definitiva.
3. **Pruebas no reejecutadas.** Se usan resultados registrados con fecha y commit, y CI #64–#65.
4. Leyenda de estado: **IV** implementado y validado · **IP** implementado parcialmente ·
   **DS** documentado sin implementación · **PE** pendiente · **NV** no verificable.

## 1. RF / HU / RNF citados en el repositorio

Fuente: `docs/arquitectura/21-contratos-agentes-y-datos-ia.md:69-79`, `10-plan-implementacion.md:670-674`.

| Identificador                 | Estado | Nivel | Evidencia / observación                                                    |
| ----------------------------- | ------ | ----- | -------------------------------------------------------------------------- |
| RF-07 / HU-07                 | IV     | 5     | Análisis con versión y cita; pruebas `intelligence.test.tsx`; DeepSeek real |
| RF-13 / HU-13                 | IP     | 5     | Knowledge con fuente y versión; fuentes confirmadas por gestor, sin verificación independiente |
| RF-27 / HU-27, HU-28          | IP     | 6     | Workflows ejecutados en n8n local; sin publicar                              |
| RF-29…RF-36 / HU-29…HU-36     | IV     | 6     | Ocho agentes con DeepSeek real (`2026-12-07-ia-real-deepseek.md`); validación jurídica pendiente |
| RNF-02, 03, 05, 10, 11, 12    | IP     | —     | Autorización en servidor, timeout, Zod, citas; cumplimiento en entorno local |
| Resto de RF / RNF / HU        | NV     | —     | Solo en el anteproyecto (ver §0.1)                                          |

## 2. Módulos (M01–M16)

| Módulo              | Estado | Nivel | Evidencia principal                                       | Brecha                              |
| ------------------- | ------ | ----- | --------------------------------------------------------- | ----------------------------------- |
| M01 Dashboard       | IV     | 5     | `GET /api/dashboard`, `phase-7-8-dashboards.test.tsx`     | Validación funcional manual         |
| M02 Pólizas         | IP     | 5     | `insurance-policies`, `policies-documents.test.tsx`       | Plan §9: parcial                    |
| M03 Intelligence    | IV     | 6     | `insurance-intelligence`, ia-real                         | Validación jurídica proveedor       |
| M04 Copilot         | IV     | 6     | SeguroChat con citas y abstención                         | Ídem                                |
| M05 Agentes IA      | IV     | 6     | Ocho agentes (§3)                                         | Ídem                                |
| M06 Asistencia      | IV     | 5     | `GET /api/assistance`                                     | Validación manual                   |
| M07 Reembolsos      | IP     | 5     | `claims-tracking`; recordatorios vía WF-02                | WF-02 sin publicar                  |
| M08 Finance         | IV     | 5     | `insurance-finance`, decimal exacto                       | —                                   |
| M09 Documental      | IP     | 5     | PDF privado, hash, clasificación                          | OCR y almacenamiento remoto         |
| M10 Knowledge       | IP     | 5     | Fuentes y versiones                                       | Procedimientos desde documentos     |
| M11 Proveedores     | IV     | 5     | Aislamiento por organización                              | Verificación independiente de fuentes |
| M12 Notificaciones  | IP     | 6     | Bandeja, preferencias; un correo entregado en Resend      | Webhook, R43/R89, solo asegurados   |
| M13 Seguridad       | IP     | 5     | ADR 0010, AccessContext, aislamiento 1.8                  | Derechos ARCO completos, auditoría consultable |
| M14 Business        | IV     | 5     | Agregados con umbral 5                                     | —                                   |
| M15 Administración  | IP     | 5     | Agregados, estado de servicios, ejecuciones n8n           | Auditoría consultable               |
| M16 Integraciones   | IP     | 6     | Tres workflows ejecutados; webhook inactivo               | Publicación, webhook, despliegue    |

Ningún módulo alcanza nivel 7: no hay despliegue remoto verificado.

## 3. Agentes de IA (8)

PolicyReader, CoverageAI, ExclusionAI, CostAdvisor, DocumentCheck, SeguroChat, ClaimAssistant,
FinancialInsights — lista de `21-contratos-agentes-y-datos-ia.md:9-16`. Todos **nivel 6 en local**:
ejercitados con DeepSeek real y datos sintéticos; cálculo determinista en código para CostAdvisor,
DocumentCheck y FinancialInsights. Pendiente: validación jurídica/contractual de DeepSeek y
evaluación sistemática (fase 4.8).

## 4. Workflows n8n (3)

`automation/n8n-workflows/01-procesamiento-polizas.json`, `02-recordatorios-tramites.json`,
`03-recordatorios-renovacion.json`: ejecutados en n8n 3.4.5 local (`2026-12-07-m16-n8n.md`,
`m16-cierre.md`); WF-01 probado por horario; WF-03 entregó un aviso sintético vía Resend.
**Sin publicar**; respaldo de la clave de cifrado pendiente (R97).

## 5. Roles

Asegurado, gestor de aseguradora y administrador de plataforma (tarea 1.6): `pages/insured`,
`pages/insurer`, `pages/admin`; aislamiento verificado en CI (tarea 1.8); recurso ajeno → 404
(tarea 1.7). **IV en local.** Brecha: notificaciones solo para asegurados (ADR 0025).

## 6. Fases del plan (0–9)

| Fase | Estado según plan y evidencia                     |
| ---- | ------------------------------------------------- |
| 0    | IV — cerrada (`691afbb`)                          |
| 1    | IV — cierre técnico; pendientes externos           |
| 2    | IP — OCR y almacenamiento remoto                   |
| 3    | IV en local — pendientes externos (Resend, DeepSeek) |
| 4    | IP — evaluación con modelo real pendiente (4.8)    |
| 5    | IP — recordatorios dependen de WF-02 publicado     |
| 6    | IV                                                 |
| 7    | IV                                                 |
| 8    | IP — auditoría consultable                         |
| 9    | PE — E2E, staging, defensa                         |

## 7. Integraciones externas

| Tecnología      | Clasificación de la skill                         |
| --------------- | ------------------------------------------------- |
| PostgreSQL local| Verificada en entorno real (local)                |
| Supabase        | Preparada: migraciones remotas aplicadas; la app no se ha conectado en despliegue |
| DeepSeek        | Integrada y ejercitada; sin validación jurídica   |
| Resend          | Integrada; entrega sintética confirmada en el proveedor; webhook pendiente; deshabilitada |
| n8n             | Integrada en local; sin publicar                  |
| GitHub Actions  | Verificada (#64, #65 `success`)                    |
| Render / Vercel | Seleccionada (`docs/despliegue/render-vercel-demo.md`) |

## 8. Seguridad, privacidad y aislamiento

Fortalezas verificadas: JWT + refresh rotado + CSRF (ADR 0010), AccessContext, 404 en recurso
ajeno, aislamiento probado en CI, números de póliza cifrados, solo datos sintéticos, clave de Resend
revocada. Abiertos: R43/R89 (tokens por Resend), R90, R95 (secreto en OneDrive), R99, `TRUST_PROXY`
para despliegue, derechos del titular y auditoría consultable.

## 9. UX y accesibilidad

Tarea 1.3.1 completada (widget de accesibilidad, contraste, voz, adaptación cromática; pruebas
`accessibility-*.test.*`). No hay auditoría con lector de pantalla ni E2E documentada: **IP**.

## 10. Preparación para despliegue y demostración

**PE.** Sin URL HTTPS pública; rewrites Vercel→Render, `TRUST_PROXY`, seeders demo y `migrate:undo`
remoto pendientes (`10-plan-implementacion.md:660-662`). Sin guion de demo ni pruebas E2E.
