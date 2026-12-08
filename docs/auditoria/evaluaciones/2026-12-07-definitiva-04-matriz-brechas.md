# Matriz consolidada de brechas · 2026-12-07 (definitiva)

Consolida FWD y SegurIA sin duplicar. Commit `a18912d`. Sustituye a B01–B19 del informe anterior.

## Estado de B01–B19

| Anterior | Estado | Destino |
|---|---|---|
| B01 Skill FWD | Resuelta | — |
| B02, B03 Despliegue y ajustes | Vigentes | C10 |
| B04 Guion de demo | Vigente | C08 |
| B05 Anteproyecto legible | Resuelta (extracción) | — |
| B06 Ponderación | Resuelta (aprobada) | — |
| B07 Webhook Resend | Vigente | C11 |
| B08 Publicar workflows y respaldo | Vigente | C12 |
| B09 E2E | Vigente | C14 |
| B10 Evaluación de agentes | Vigente | C15 |
| B11 Auditoría consultable | Vigente, **sube a P1** | C02 |
| B12 Saltos de línea del correo | Vigente | C17 |
| B13 Validación jurídica | Vigente | C13 |
| B14 Secreto en OneDrive | Vigente | C18 |
| B15, B17, B18 | Vigentes | C20 |
| B16 OCR | **Anulada** (fuera de alcance, anteproyecto pág. 4) | — |
| B19 Derechos del titular | Parte RF-17 **sube a P1** | C01 |

## Brechas

| ID | Requisito | Evidencia | Origen | Prioridad |
|---|---|---|---|---|
| C01 | RF-17 / HU-17, FWD 3.8 | `privacy.service.js:218,266-275`: sin reautenticación, anonimización ni aviso | FWD + SEG | **P1** |
| C02 | RF-25 / HU-25, RNF-10 | Sin tabla ni servicio; `platform.service.js:46` | FWD + SEG | **P1** |
| C03 | FWD §4 (roles/user_roles) | `create-users.js:13-24` rol como columna | FWD | **P1** (decisión) |
| C04 | FWD 3.3 DER y diccionario | DER `08-arquitectura.md:261` con tablas inexistentes (`PROVIDERS`, `POLICY_BENEFICIARIES`…) y sin 20 de las 38 tablas reales; diccionario solo parcial | FWD | **P1** |
| C05 | FWD §12 ramas y PR | Solo `main` y `Ana`; `main` 60 commits atrás | FWD, RNF-08 | **P1** (autorización) |
| C06 | RNF-09 / FWD 3.7 | Fallo por tiempo: `tests/integration/email-verification.test.js:140` (> 5 000 ms con cobertura) | FWD | **P1** |
| C07 | Anteproyecto en el repositorio | `docs/anteproyecto/` fuera de Git | FWD Paso 5 | **P1** (decisión) |
| C08 | Demostración por rol | Sin guion ni datos de demo documentados | FWD Paso 2, fase 9 | **P1** |
| C09 | RF-15 / HU-15 | `privacy.routes.js:22,28` solo asegurado y `fullName` | SEG | P2 |
| C10 | Despliegue HTTPS, RNF-13 | Sin URL; `TRUST_PROXY`, rewrites; CORS sin `PUT/PATCH` (`security.js:15`) | FWD + SEG | P2 (15–16/12) |
| C11 | RF-14 / HU-14 / HU-28 | Webhook Resend inactivo (`resend-webhook.routes.js:42`) | SEG | P2 |
| C12 | RF-27, WF-01–03 | `active=false`; respaldo de clave n8n (R97); WF-01 por horario en vez de webhook | SEG | P2 |
| C13 | IA en demo/producción | `env.js:188-193` bloquea la IA; requiere validación jurídica (R43/R89) | FWD 3.4 + SEG | P2 (decisión) |
| C14 | E2E | Sin pruebas E2E | SEG fase 9 | P2 |
| C15 | Evaluación de agentes (4.8) | Sin conjunto de casos/métricas | SEG | P2 |
| C16 | RF-26 / HU-26 | Estado configurado, no real ni último error | SEG | P2 |
| C17 | Correo en texto (R90) | Posible pérdida de saltos de línea | SEG | P2 |
| C18 | Secreto en OneDrive (R95) | Registro de riesgos | SEG | P2 |
| C19 | RNF-05, RNF-06, RNF-14, RNF-07 | Sin p95, respaldo diario, restauración probada ni auditoría AA | SEG | P2 |
| C20 | Limitadores en memoria; B15, B17, B18 | `auth.routes.js` en memoria; tokens por Resend; notificaciones de otros roles; verificación de fuentes | FWD + SEG | P3 |
| C21 | Capa de controladores | Lógica en handlers de rutas salvo identidad | FWD 3.2 | P3 |
| C22 | Historial concentrado | 41/117 commits el 2026-12-07; commits de 5–19 mil líneas | FWD §12 | P3 (no corregible; explicar) |

No hay brechas P0: ningún hallazgo crítico de seguridad ni bloqueante de entrega.
