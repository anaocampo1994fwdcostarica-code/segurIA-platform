# Plan priorizado de cierre · 2026-12-07

Basado en `2026-12-07-matriz-trazabilidad-brechas.md`. Esfuerzos estimados, no compromisos.
Segunda entrega: **9 de diciembre de 2026**.

## P0 — bloqueante

| ID  | Tarea                                                   | Esfuerzo | Depende | Archivos                                   | Aceptación                                       |
| --- | ------------------------------------------------------- | -------- | ------- | ------------------------------------------ | ------------------------------------------------ |
| B01 | Copiar el original del profesor, sin cambios, a la carpeta de skills | 15 min | Archivo del profesor | `.claude/skills/verificar-avance-proyecto-fwd/` | Skill listada; hash igual al original; Bloque 3 ejecutado |

Impacto académico: sin B01 no hay porcentaje FWD que presentar.

## P1 — indispensable para el 9 de diciembre

| ID  | Tarea                                                  | Esfuerzo | Depende  | Archivos                                                  | Aceptación                                   |
| --- | ------------------------------------------------------ | -------- | -------- | --------------------------------------------------------- | -------------------------------------------- |
| B05 | Exportar RF/RNF/HU del anteproyecto a Markdown local (no versionado) | 1 h | — | `docs/anteproyecto/` | Lista completa legible; evaluación §1 sin NV |
| B06 | Aprobar o ajustar la ponderación de la skill SegurIA     | 30 min   | B05      | `.claude/skills/verificar-avance-seguria/SKILL.md`         | Decisión registrada por la responsable       |
| B03 | `TRUST_PROXY`, rewrites y seeders demo                  | 3 h      | —        | `backend/src/config/`, `frontend/vercel.json`, seeders     | Pruebas y CI verdes                          |
| B02 | Desplegar backend (Render), frontend (Vercel) con Supabase demo | 4 h | B03, autorización | `docs/despliegue/render-vercel-demo.md` | URL HTTPS; health 200; login con 3 roles     |
| B04 | Guion de demo por rol con datos sintéticos              | 2 h      | B02      | `docs/despliegue/guion-demo.md`                            | Recorrido de 3 roles sin errores             |

## P2 — antes de la presentación final

| ID      | Tarea                                              | Esfuerzo | Depende | Aceptación                                     |
| ------- | -------------------------------------------------- | -------- | ------- | ---------------------------------------------- |
| B07     | Webhook Resend con URL pública                     | 2 h      | B02     | Estado `delivered` en la base                   |
| B08     | Publicar workflows y respaldar clave n8n           | 2 h      | B02     | Tres workflows activos; respaldo documentado    |
| B12     | Revisar saltos de línea del texto del correo       | 1 h      | —       | Prueba unitaria con `\n` conservados            |
| B09     | E2E del recorrido principal                        | 4 h      | B02     | E2E en CI                                       |
| B10     | Evaluación de agentes (fase 4.8)                   | 3 h      | —       | Conjunto de casos y métricas registrados        |
| B11     | Auditoría consultable en M15                       | 4 h      | —       | Vista paginada sin datos sensibles, con pruebas |
| B13–B14 | Validación jurídica; mover secreto fuera de OneDrive | 2 h    | —       | R95 cerrado; decisión documentada               |

## P3 — futuro

B15–B19 (tokens por Resend, OCR, notificaciones de otros roles, verificación de fuentes, derechos
completos del titular).

## Agrupación para ejecución

- **Lote Sonnet (documental):** B05 (tras extracción manual), B04, B06 (redacción para aprobación).
- **Lote Codex (código acotado con pruebas):** B03 + B12 + B11, en una rama de trabajo, con revisión.
- **Lote con la responsable (acciones externas autorizadas):** B01, B02, B07, B08, B14.

## Porcentajes

- **FWD:** no presentado — skill oficial no instalada.
- **Funcional SegurIA:** no presentado — metodología no aprobada y anteproyecto no verificable.
