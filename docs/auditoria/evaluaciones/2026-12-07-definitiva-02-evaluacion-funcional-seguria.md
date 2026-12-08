# Evaluación funcional SegurIA definitiva · 2026-12-07

**Skill:** `verificar-avance-seguria` · **Metodología:** aprobada por la responsable el 2026-12-07 ·
**Rama:** `Ana` · **HEAD:** `a18912d` (publicado en `origin/Ana`; `main` 60 commits atrás) ·
**Cambios locales:** solo `.agents/`, `.claude/` y cinco imágenes excluidas.
**Fuentes:** `docs/anteproyecto/SegurIA_RF_RNF_HU_extraccion.md`, `SegurIA_preparacion_evaluacion.md`,
código, pruebas ejecutadas en esta sesión, registros de `docs/auditoria/calidad/`.

## Aptitud de la entrega: **APTA** (sin hallazgos críticos de seguridad abiertos)

## 1. Porcentajes FWD (desde la skill oficial)

Código: **67,9 / 90 = 75,4 %** · Total: **76,4 / 100**. Ver `2026-12-07-definitiva-01-evaluacion-academica-fwd.md`.

## 2. Avance de HU (36 unidades de igual peso)

Escala: 0 → 0 · 1 → 0,05 · 2 → 0,20 · 3 → 0,50 · 4 → 0,75 · 5 → 0,85 · 6 → 0,95 · 7 → 1,00.

| Nivel | Valor | HU | n | Suma |
|---|---|---|---|---|
| 6 Validado funcionalmente (local) | 0,95 | HU-23, 24, 27, 28, 29, 30, 31, 32, 33, 34, 35, 36 | 12 | 11,40 |
| 5 Probado automáticamente | 0,85 | HU-01–13, 16, 18, 19, 20, 21, 22 | 19 | 16,15 |
| 3 Parcial | 0,50 | HU-14, 15, 26 | 3 | 1,50 |
| 2 En desarrollo | 0,20 | HU-17 | 1 | 0,20 |
| 1 Solo documentado | 0,05 | HU-25 | 1 | 0,05 |
| **Total** | | | **36** | **29,30** |

**Avance de HU = 29,30 / 36 = 81,4 %.** No verificables (NV): **0**. No iniciadas (nivel 0): **0**.
Ninguna HU alcanza nivel 7 (sin despliegue).

> Este porcentaje mide **solo las HU**. No equivale al cumplimiento integral del anteproyecto
> (RF, RNF, agentes, workflows, despliegue), que se informa en §4–§8.

Criterio de nivel 6: validación manual real documentada por la responsable
(`2026-12-06-tarea-1-6-validacion-local.md`, `2026-12-07-ia-real-deepseek.md`, `2026-12-07-m16-n8n.md`,
`2026-12-07-m16-cierre.md`). El resto con pruebas automáticas que pasan queda en 5.

### HU por debajo de nivel 5 (detalle de criterios)

| HU | Criterio | Cumple | Evidencia |
|---|---|---|---|
| HU-17 Baja | Reautenticación | ❌ | `privacy.service.js:218` crea la solicitud sin contraseña |
| | Registro | ✅ | `privacy_requests`; `PrivacyCenterPage.tsx:27` |
| | Tratamiento (eliminación/anonimización) | ❌ | `transitionRequest` (`:266-275`) solo cambia el estado |
| | Aviso final | ❌ | Sin envío al completar |
| HU-25 Auditoría | Registra acción y fecha sin secretos | ❌ | No existe tabla ni servicio; `platform.service.js:46` declara `available: false` |
| HU-15 Perfil | Todos los roles | ⚠️ | `PATCH /api/privacy/me` solo para `insured` (`privacy.routes.js:22,28`); solo `fullName` |
| HU-14 Notificaciones | Estado de lectura | ✅ | Bandeja con lectura |
| | Estado de entrega | ⚠️ | Se registra la aceptación del proveedor; la entrega real depende del webhook inactivo |
| HU-26 Integraciones | Estado y error sanitizado | ⚠️ | `platform.service.js:30-34` muestra configuración (`configured`, nombre del proveedor), no estado real ni último error |

## 3. Avance por módulo (solo módulo principal)

| Módulo | HU | Avance |
|---|---|---|
| M01 Dashboard | HU-04 | 85 % |
| M02 Pólizas | HU-05, 06 | 85 % |
| M03 Intelligence | HU-07 | 85 % |
| M04 Copilot | HU-36 | 95 % |
| M05 Agentes IA | HU-29–35 | 95 % |
| M06 Asistencia | HU-08 | 85 % |
| M07 Reembolsos | HU-10 | 85 % |
| M08 Finance | HU-11 | 85 % |
| M09 Documental | HU-12 | 85 % (OCR fuera de alcance: no es brecha) |
| M10 Knowledge | HU-13, 21 | 85 % |
| M11 Proveedores | HU-09, 19, 20 | 85 % |
| M12 Notificaciones | HU-14, 28 | 72,5 % |
| M13 Seguridad y privacidad | HU-01, 02, 03, 15, 16, 17 | 68,3 % |
| M14 Business | HU-18, 22 | 85 % |
| M15 Administración | HU-23, 24, 25 | 65 % |
| M16 Integraciones | HU-26, 27 | 72,5 % |

Comprobación: Σ(avance × n) / 36 = 81,4 %. Módulos secundarios registrados en la matriz, sin puntuar.

## 4. RF, RNF y HU

- **RF (36):** relación 1:1 con las HU. Cobertura ≥ nivel 4: **31/36**; parcial (2–3): RF-14, 15, 17, 26;
  solo documentado: RF-25. Detalle en `2026-12-07-definitiva-03-matriz-trazabilidad.md`.
- **RNF (14):** cumple 7 (01, 02, 04, 09, 10, 11, 12) · parcial 6 (03, 05, 06, 07, 08, 13) ·
  no cumple 1 (14) · NV 0.

## 5. Agentes de IA (8) — evaluados individualmente, sin sumar a HU

Todos nivel 6 en local (DeepSeek real con datos sintéticos, registro en `ai_interactions` con agente,
versión de prompt, estado y citas). Clasificación FWD: **IA real** PolicyReader, CoverageAI,
ExclusionAI, ClaimAssistant, SeguroChat; **IA cosmética** CostAdvisor, DocumentCheck,
FinancialInsights (diseño intencional por RNF-12). **Bloqueados en `demo` y `production`**
(`env.js:188-193`) hasta validar jurídicamente el proveedor.

## 6. Workflows n8n (3)

| WF | Archivo | Implementación | Nivel |
|---|---|---|---|
| WF-01 | `01-procesamiento-polizas.json` | Horario → HMAC → `POST /api/internal/notifications/*`. **Desviación:** el anteproyecto prevé disparo por webhook firmado al cargar el PDF | 6 local |
| WF-02 | `02-recordatorios-tramites.json` | Horario → HMAC → backend (deduplica y envía) | 6 local |
| WF-03 | `03-recordatorios-renovacion.json` | Horario → HMAC → backend; aviso sintético entregado por Resend | 6 local |

Los tres están exportados con `active=false` y sin publicar.

## 7. Roles (3)

Asegurado (`requireRole('insured')`), gestor (`insurer_manager` + `requireActiveOrganization`) y
administrador (`platform_admin`), cada uno con panel propio (`pages/private/InsuredDashboardPage`,
`BusinessDashboardPage`, `PlatformAdminPage`). Funcionales en local. Límite: gestor y administrador no
tienen edición de perfil (HU-15) ni notificaciones propias.

## 8. Fases (asignación declarada por contenido del plan, §10 de `10-plan-implementacion.md`)

| Fase | HU asignadas | Avance | Estado del plan |
|---|---|---|---|
| 0 Fundamentos | — (infraestructura) | n/a | Completada (`691afbb`) |
| 1 Identidad y acceso | 01, 02, 03, 15, 16, 17, 23, 24 | 75,0 % | Baja y perfil incompletos |
| 2 Pólizas y documentos | 05, 06, 12 | 85,0 % | |
| 3 IA documental y automatización | 27, 28, 29 | 95,0 % | |
| 4 Intelligence y Knowledge | 07, 13, 30, 31, 36 | 91,0 % | |
| 5 Reembolsos | 10, 33, 34 | 91,7 % | |
| 6 Finanzas | 11, 32, 35 | 91,7 % | |
| 7 Asistencia y proveedores | 08, 09, 19, 20 | 85,0 % | |
| 8 Dashboards y administración | 04, 14, 18, 21, 22, 25, 26 | 63,6 % | Auditoría, estado de integraciones |
| 9 Validación integral y defensa | — | 0 % de entregables | E2E, staging, guion: pendientes |

**Desviación del cronograma:** el anteproyecto preveía gobernanza el 07/12 y despliegue/demo el 08/12.
Hay atraso en gobernanza (HU-17), auditoría (HU-25) y fase 9. El despliegue se reprogramó al 15–16/12.

## 9. Integraciones

| Tecnología | Clasificación |
|---|---|
| PostgreSQL local | Verificada en entorno real (local); pruebas de integración ejecutadas hoy sobre `seguria_test` |
| Supabase | Preparada (migraciones demo aplicadas; app no conectada en despliegue) |
| DeepSeek | Integrada; ejercitada en local; bloqueada en demo/producción |
| Resend | Integrada. **Aceptación** por la API registrada; **entrega sintética** confirmada en el proveedor; **webhook** sin eventos recibidos (ruta inexistente sin secreto) |
| n8n | Integrada en local; sin publicar |
| GitHub Actions | Verificada (CI #67 `success` sobre `a18912d`) |

## 10. Seguridad, privacidad y accesibilidad

Seguridad: sin críticos (detalle en el informe FWD). Privacidad: consentimiento versionado, exportación,
rectificación y revocación implementadas; **supresión efectiva ausente**. Accesibilidad: widget y
pruebas `accessibility-*`; sin auditoría AA con lector de pantalla.

## 11. Preparación para demostración y despliegue

Demostración local: viable con datos sintéticos y IA en `deepseek` o `simulated`. Faltan guion por rol
y E2E. Despliegue (15–16/12): pendientes `TRUST_PROXY`, rewrites, CORS con `PUT/PATCH` si hubiera
orígenes cruzados y decisión sobre la IA bloqueada en demo. **No bloquea el segundo avance.**

## 12. Prioridades para el 9 de diciembre

RF-17 completo, RF-25 mínimo funcional, DER y diccionario, ramas y PR, guion de demo, corrección de la
prueba con tiempo excedido. Plan: `2026-12-07-definitiva-05-plan-cierre-acelerado.md`.

## Limitaciones

Sin consumo de DeepSeek ni Resend; los niveles 6 se basan en registros documentados. Sin `gh`: PR : los PR no se consultaron en línea; la CI #67 sí (API pública) (la CI #67 sí, por la API pública). Ninguna HU puntuada como NV.
