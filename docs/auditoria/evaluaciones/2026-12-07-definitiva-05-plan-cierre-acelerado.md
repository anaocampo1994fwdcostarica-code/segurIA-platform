# Plan acelerado de cierre · 2026-12-07 (definitivo)

Basado en `2026-12-07-definitiva-04-matriz-brechas.md`. Esfuerzos estimados, no compromisos.
Segundo avance: **9 de diciembre de 2026**. Despliegue: 15–16 de diciembre.

## P0 — ninguna

## P1 — indispensable para el 9 de diciembre

| ID | Requisito | Impacto académico / funcional | Archivos | Solución | Depende | Esfuerzo | Aceptación | Modelo |
|---|---|---|---|---|---|---|---|---|
| C01 | RF-17 | Gobernanza FWD 3.8 (Seguridad 25 %, Funcionalidad 20 %); HU-17 de 0,20 a 0,85 | `identity-access/privacy.*`, `PrivacyCenterPage.tsx`, nueva migración, `notifications/transactional.service` | Solicitud de baja con contraseña actual; al completar: anonimizar usuario (correo/nombre), revocar sesiones, borrar documentos privados, conservar lo legal con motivo (`docs/legal/conservacion-y-eliminacion.md`); aviso final por el servicio de correo; registro | Decisión de retención | 5–6 h | Pruebas: contraseña errónea → 401; tras completar, login imposible, datos anonimizados, aviso registrado, solicitud `completed` | **Opus** |
| C02 | RF-25 | HU-25 de 0,05 a 0,85; BD y funcionalidad FWD | Nueva migración `audit_logs`, servicio, `organization.routes.js` (admin), `PlatformAdminPage.tsx` | Tabla (actor, acción, recurso, fecha, correlación, sin secretos); registrar login, logout, cambios de acceso/organización, privacidad; `GET /api/admin/audit-logs` paginado | Coordinar con C01 | 4 h | Pruebas de registro y de que no guarda secretos; vista paginada solo admin | **Codex** |
| C03 | FWD §4 | Base de datos 6 % | Migración `roles` + `user_roles`, `user.model.js`, `require-role.js` | **Decisión:** (a) crear tablas y migrar el rol manteniendo compatibilidad, o (b) ADR que justifique la columna con CHECK. (a) es más fiel al enunciado y al anteproyecto (pág. 4) | Autorización de esquema | (a) 3 h · (b) 30 min | (a) migración reversible y pruebas verdes; (b) ADR aprobado | **Opus** |
| C04 | FWD 3.3 | Base de datos 6 % | `docs/arquitectura/08-arquitectura.md`, nuevo `docs/arquitectura/22-diccionario-datos.md` (completa el parcial del doc. 21) | Regenerar DER Mermaid desde las 23 migraciones (38 tablas, + C01/C02/C03) y diccionario por tabla | C02, C03 | 2 h | Tablas del DER = tablas de migraciones | **Sonnet** |
| C05 | FWD §12 | GitHub 10 % | Repositorio remoto | Crear `develop` desde `Ana`; nuevas correcciones en `feature/*` y `fix/*` con PR hacia `develop`; PR `develop → main` | **Autorización expresa** (toca `main`) | 1 h | Ramas visibles; PR fusionados; `main` al día | **Sonnet** |
| C06 | RNF-09 | Pruebas 4 % | `tests/integration/email-verification.test.js:140` | Diagnosticar el exceso de tiempo (bloqueo o lentitud con cobertura) y corregir la causa o ajustar el tiempo límite justificado | — | 30–60 min | `npm run test:coverage` 0 fallos, dos veces | **Codex** |
| C07 | FWD Paso 5 | Documentación 10 % | `docs/anteproyecto/` | **Decisión:** versionar el PDF del anteproyecto o declarar que se entregó aparte | Decisión | 10 min | Ubicación declarada en README | — |
| C08 | Demo | Funcionalidad, defensa | `docs/despliegue/guion-demo.md` | Guion por rol (asegurado, gestor, admin) con datos sintéticos, incluida la baja y la auditoría | C01, C02 | 1,5 h | Recorrido local sin errores | **Sonnet** |

## P2 — antes de la presentación final

| ID | Solución resumida | Depende | Esfuerzo | Aceptación | Modelo |
|---|---|---|---|---|---|
| C09 | Perfil para los tres roles con campos validados | — | 2 h | Pruebas por rol | Codex |
| C10 | `TRUST_PROXY`, rewrites, CORS con `PUT/PATCH`, despliegue Render/Vercel/Supabase | Autorización | 5 h | HTTPS, health 200, login 3 roles | Opus + responsable |
| C11 | Activar webhook Resend con URL pública | C10 | 2 h | Estado `delivered` en la base | Codex |
| C12 | Publicar workflows, respaldo de clave; ADR de la desviación de WF-01 | C10 | 2 h | 3 activos; ADR | Sonnet + responsable |
| C13 | **Decisión de alcance:** habilitar IA en demo tras validación jurídica, o demo local | Responsable | — | Decisión en ADR | — |
| C14 | E2E del recorrido principal | C10 | 4 h | E2E en CI | Codex |
| C15 | Evaluación sistemática de agentes | — | 3 h | Casos y métricas registrados | Opus |
| C16 | Estado real de DeepSeek/Resend con último error sanitizado | — | 2 h | Vista admin y pruebas | Codex |
| C17 | Saltos de línea del correo en texto | — | 1 h | Prueba unitaria | Codex |
| C18 | Mover secreto fuera de OneDrive | — | 30 min | R95 cerrado | Responsable |
| C19 | p95 con 10 usuarios, respaldo y restauración, auditoría AA | C10 | 4 h | Evidencias en `docs/auditoria/` | Sonnet |

## P3 — mejora posterior

C20 (limitadores persistentes, tokens por Resend, notificaciones de otros roles, verificación de
fuentes), C21 (extraer controladores), C22 (explicar el historial concentrado en la defensa).

## Bloques de implementación (para ahorrar tiempo y tokens)

| Bloque | Contenido | Modelo | Cuándo | Autorización |
|---|---|---|---|---|
| A · Gobernanza y auditoría | C01 + C02 (la baja escribe en auditoría) | Opus diseña; Codex implementa | 7–8 dic | Retención y anonimización |
| B · Modelo de datos | C03 + C04 | Opus (decisión) + Sonnet (DER/diccionario) | 8 dic | Cambio de esquema |
| C · Correcciones rápidas | C06 (+ C17, C16 si sobra tiempo) | Codex | 8 dic | — |
| D · Entrega académica | C05 + C07 + C08 | Sonnet | 8 dic tarde | `main`, ramas, anteproyecto |
| E · Despliegue y externos | C10, C11, C12, C13, C18 | Responsable + Opus | 15–16 dic | Despliegue, IA en demo |
| F · Calidad final | C09, C14, C15, C19 | Codex / Sonnet | 10–14 dic | — |

## Decisiones que requiere la responsable

1. Política de retención y anonimización para la baja (C01).
2. Tablas `roles`/`user_roles` o ADR justificativo (C03).
3. Crear `develop`/`feature/*` y actualizar `main` por PR (C05).
4. Versionar o no el anteproyecto (C07).
5. IA en el despliegue demo (C13).
