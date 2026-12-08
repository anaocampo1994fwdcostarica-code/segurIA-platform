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

## Pendientes sin cambios

C03, C04 (el DER debe incluir `audit_logs`), C05, C07, C08 y todas las P2 y P3.
