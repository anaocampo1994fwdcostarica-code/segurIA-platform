# Seguimiento de brechas posterior a la línea base · 2026-12-07

Complementa `2026-12-07-definitiva-04-matriz-brechas.md`, que se conserva sin cambios. **Los
porcentajes globales no se han recalculado.**

## Cerradas en código (pruebas automatizadas; sin validación manual)

| ID | Requisito | Qué queda hecho | Evidencia |
|---|---|---|---|
| C01 | RF-17 / HU-17 | Baja propia para los tres roles: reautenticación, CSRF, revocación, borrado, anonimización, aviso por el proveedor configurado, reanudación | `account-deletion.service.js`; `tests/integration/account-deletion.test.js`; `account-deletion.test.tsx`; ADR 0027 |
| C02 | RF-25 / HU-25 | Bitácora de solo inserción, consulta con filtros y paginación en administración | `audit.service.js`; `tests/integration/audit.test.js`; `audit-log.test.tsx` |
| C06 | RNF-09 | Prueba de concurrencia dividida en dos, sin ampliar tiempos | `email-verification.test.js` |

C06: no se reprodujo el fallo ni se halló condición de carrera. La causa más probable es la carga de
la máquina (se ejecutaban en paralelo las comprobaciones del frontend); no está demostrada.

## Parciales: no darlos por cerrados

- **RF-17:** conservación sin validación jurídica (R102); el aviso real por Resend no se ha probado.
- **RF-17 / RF-25:** falta validación manual y aplicar migraciones en desarrollo, manual y demo (R106).
- **RF-25:** sin plazo de conservación; algunos eventos se registran sin transacción.

## Hallazgo nuevo

| ID | Descripción | Estado |
|---|---|---|
| C23 | Adjuntar un documento a un trámite devolvía 500: `findOrCreate` exige un permiso que el rol de aplicación no tiene (M07, HU-10; desde `1a28fb4`). La línea base asignó nivel 5 a HU-10 sin detectarlo | Corregido, con prueba de regresión |
| C24 | `config/run-manual-access-fixtures.js` enumera solo 11 migraciones; su comprobación de historial fallaría | Abierto (anterior a este trabajo), P2 |

## Actualización 2026-12-08

| ID | Estado | Evidencia |
|---|---|---|
| C01, C02 | **Validados manualmente** en `seguria_manual` con cuentas sintéticas desechables: rechazo de contraseña, confirmación, baja, revocación, archivos borrados, sin correo, nombre ni número de póliza en las 126 columnas de texto, auditoría solo para administración, filtros, paginación y sin desbordamiento a 320–1280 px | ADR 0027, ratificado solo para datos sintéticos |
| C03 | Cerrado: `roles` y `user_roles` | ADR 0028; `tests/integration/user-roles.test.js` |
| C04 | Cerrado: DER y diccionario de 41 tablas generados desde el catálogo | `docs/arquitectura/22-modelo-de-datos.md`; `data-dictionary.test.js` |
| C23 | Verificado también en el entorno manual (por API) | — |
| C24 | Cerrado: la lista de migraciones se lee de la carpeta oficial | `run-manual-access-fixtures.js` |

Siguen parciales: la conservación para datos reales (R102), el aviso real por Resend (sin probar) y la
accesibilidad (comprobación básica, sin lector de pantalla).

Observado y abierto: R107, R108 y R109. La interfaz solo permite adjuntar documentos a un trámite a
través de DocumentCheck (requiere IA), por lo que ese adjunto se probó por API.

## Pendientes

C05, C07, C08 y las P2 y P3.

## Cierre acelerado del segundo avance (2026-12-08)

| ID | Estado | Detalle y evidencia |
|---|---|---|
| C05 | **En curso** | `develop`, ramas `feature/*` y `fix/*` y CI ampliada. Se cierra al fusionar los PR en `develop` y `main` (`docs/gobernanza/flujo-git.md`) |
| C07 | **Cerrado**, pendiente de fusión | README actualizado y anteproyecto versionado como copia abreviada autorizada (`docs/gobernanza/anteproyecto-version-abreviada.md`); R112 cerrado |
| C08 | Cerrado en documentación; sin ensayo | `docs/demostracion/guion-segundo-avance.md` |
| C19 · RNF-14 | **Parcial** | Restauración de PostgreSQL probada; falta recuperación integral (`docs/despliegue/respaldo-y-restauracion.md`) |
| R107 | Mitigado en el código | ADR 0028, enmienda; riesgo residual R110 |
| R108 | Cerrado | `frontend/tests/post-login-redirect.test.tsx` |
| R109 | Reducido | `verify-demo-supabase.sql`; sin ejecución remota |

Sin recalcular porcentajes. Siguen parciales además: RF-14 (webhook), RF-15, RF-26, RF-27 (workflows
sin publicar), RNF-05, RNF-06, RNF-07, despliegue y validación jurídica.
