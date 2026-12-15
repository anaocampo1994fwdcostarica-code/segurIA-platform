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

## Cierre tras la fusión (2026-12-08)

Sustituye los estados de C05 y C07 de la tabla anterior. **Sin recalcular porcentajes.**

### Evidencia de los pull requests

| PR | Origen → destino | Commit de fusión | CI del PR |
|---|---|---|---|
| #3 | `feature/c05-flujo-git` → `develop` | `ee69cf9` | #81 correcta |
| #4 | `fix/r107-privilegios-administrador` → `develop` | `6959d79` | #83 correcta |
| #5 | `fix/r108-redireccion-por-rol` → `develop` | `9df2f71` | #85 correcta |
| #6 | `fix/r109-verificacion-supabase` → `develop` | `ebd1bc9` | #87 correcta |
| #7 | `feature/rnf14-restauracion` → `develop` | `cce8507` | #89 correcta |
| #8 | `feature/c07-c08-documentacion` → `develop` | `658e0fa` | #91 correcta |
| #9 | `develop` → `main` | `295092d` | #93 correcta |

CI posterior a la fusión: `develop` #92, `main` #94 y `Ana` #95, correctas. Las ejecuciones #84, #86 y
#90 de `develop` quedaron canceladas por la regla de concurrencia al llegar la fusión siguiente.
`main`, `develop` y `Ana` comparten el árbol `f89f13f`; `Ana` avanzó por *fast-forward*.

### Estado

| ID | Estado | Condición verificada |
|---|---|---|
| C05 | **Cerrado** | Siete PR fusionados, `main` al día y CI correcta |
| C07 | **Cerrado** | Copia abreviada del anteproyecto, nota de exclusiones y guion presentes en `main` |
| C08 | **Cerrado** (ver «Ensayo y recuperación») | Guion recorrido en navegador automatizado |
| C19 · RNF-14 | **Parcial** | Recuperación integral local probada; ver `docs/despliegue/respaldo-y-restauracion.md` |

### Entorno local

- `seguria_dev` y `seguria_manual`: 28/28 migraciones; roles sin superusuario y sin conexión a las
  otras bases `seguria*`. `seguria_dev` no tiene usuarios ni marcador de base.
- Respaldos previos `20261208-083814-pre-20261212` en la carpeta local de respaldos de SegurIA, fuera
  de Git y OneDrive (acceso solo para la cuenta propietaria; sin cifrar; sin ensayo de restauración).
- `health` y `ready` correctos en 3000, 3001 y el proxy de 5173.
- Por API en el entorno manual: inicio de sesión, `me` y cierre de los tres roles; auditoría 200 solo
  para administración; las cinco cuentas principales conservan rol, estado y contraseña.

### Riesgos residuales

- Seguridad y datos: R102, R103, R105, R110, R111, R43/R89.
- Operación y GitHub: R101, R104, R113.
- Demostración y despliegue: Supabase sin las migraciones 20261210–12 (R106, R109); sin despliegue;
  workflows n8n sin publicar; DeepSeek sin validación jurídica ni contractual; R90 y webhook de Resend.

### Insumos para la reevaluación

| Skill | Insumos comprobados |
|---|---|
| `verificar-avance-proyecto-fwd` | Original del profesor con el SHA-256 esperado; ningún `.env` real en el historial |
| `verificar-avance-fwd-seguria` | Mismo original; rama `Ana` igual en contenido a `main` y `develop` |
| `verificar-avance-seguria` | Anteproyecto, extracción RF/RNF/HU y matriz de preparación en `docs/anteproyecto/` (local) |

Pruebas: la evidencia automatizada es la CI citada y
`docs/auditoria/calidad/2026-12-08-cierre-segundo-avance.md`; en este cierre no se repitieron en local.

## Ensayo y recuperación (2026-12-08)

- **C08 cerrado** con condiciones: ensayo automatizado, no validación manual de la responsable; IA
  simulada; la verificación de correo requiere configuración específica. Evidencia:
  `docs/auditoria/calidad/2026-12-08-ensayo-c08.md`.
- **Defecto corregido (R114):** límite global de peticiones en el entorno manual.
- **RNF-14 parcial:** recuperación integral aprobada en local; faltan custodia fuera del equipo,
  periodicidad y repetición en la infraestructura desplegada.
- Pruebas locales tras los cambios: backend 94 suites, 1094/1094; lint y formato correctos. El
  frontend no cambió.
- Riesgos que se añaden: R114–R116. Sin recalcular porcentajes.

## Bloque ampliado (2026-12-08)

**Sin recalcular porcentajes.** La reevaluación corresponde a un tercero.

| ID / requisito | Estado | Evidencia | Lo que falta |
| -------------- | ------ | --------- | ------------ |
| C09 · RF-15 / HU-15 | Implementado y validado en navegador para los tres roles | `profile.routes.js`; `integrations-profile.test.js`; ADR 0031 | Solo el nombre es editable (único dato no contractual del modelo) |
| C16 · RF-26 / HU-26 | Implementado: estado por evidencia, último error saneado, filtros y paginación | `integration_logs`; `integration-log.service.js`; ADR 0031 | Evidencia con proveedores reales |
| RF-14 / HU-14 | El titular ve lectura y entrega por aviso | `transactional.service.js` | «Entregado» real requiere el webhook (C11) |
| RF-01 · verificación en 5173 | Corregido y validado (42/42 comprobaciones) | `env.js`; `env.test.js` | Correo real (R43/R89) |
| R110 | Reducido | Migración `20261213000002`; `user-roles.test.js` | Contraseña, sesiones y tokens de un administrador |
| R116 | Cerrado | `auth.routes.js`; `auth-session.test.js` | — |
| R115 y carpetas locales | Cerrado | `respaldo-y-restauracion.md` §8 y §9 | — |
| C10 · despliegue | Rewrite corregido, almacenamiento e IA de demo preparados y apagados, contenido sintético generable | `lista-despliegue-15-16-diciembre.md`; ADR 0029 y 0030 | Desplegar y probar |
| C19 · RNF-05 | Medido en local: p95 104 ms con 10 usuarios y 2700 peticiones | `scripts/performance-check.js` | Medición desplegada |
| C19 · RNF-07 | Sin desbordamiento a 320, 390 y 1280 px en las pantallas recorridas; corregido un `main` anidado | Recorrido en navegador | Auditoría AA completa |
| C19 · RNF-14 | **Parcial** | Respaldos cifrados y restauración | Copia externa, periodicidad y recuperación desplegada |

Pruebas locales: ver `docs/auditoria/calidad/2026-12-08-bloque-ampliado.md`.

## Cierre de la dimensión de IA (2026-12-08)

**Sin recalcular porcentajes.**

| Brecha | Estado | Evidencia | Lo que falta |
| ------ | ------ | --------- | ------------ |
| Entregable 3 · evaluación de agentes | Implementado y ejecutado **en simulado** | `24-evaluacion-de-agentes.md`; `backend/evals/` | Modelo real; cantidad de casos y juez según rúbrica |
| Carrera de memoria | Corregida | `agents-race.test.js` | — |
| Límites acumulados | Implementados | `agents/meter.js`; `deepseek-service.test.js` | Ajustarlos con mediciones reales |
| Validación real del motor | **Pendiente** | Protocolo preparado | Autorización de consumo |
| RF-29 a RF-36 | Sin cambio de nivel | Matriz en `23-motor-de-agentes.md` | Modelo real y despliegue |
| RNF-14 | **Parcial** | — | Copia externa, periodicidad y recuperación desplegada |

## Recuperación y cierre técnico (2026-12-08)

**Sin recalcular porcentajes.** Evidencia: `docs/auditoria/calidad/2026-12-08-recuperacion-y-cierre.md`.

| Brecha | Estado | Lo que falta |
| ------ | ------ | ------------ |
| Abstención de los agentes | 12/12 en simulado | Modelo real |
| R108 · navegación por rol | Validada en navegador automatizado | Comprobación manual de la responsable |
| Migraciones locales | 32/32 en desarrollo, manual y pruebas | Supabase sin las nuevas |
| Validación real de DeepSeek | **Pendiente** | Autorización de consumo |
| RNF-14 | **Parcial** | Copia externa, periodicidad y recuperación desplegada |
