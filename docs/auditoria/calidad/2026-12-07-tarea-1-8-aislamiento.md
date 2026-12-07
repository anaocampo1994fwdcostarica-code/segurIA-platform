# Evidencia · Tarea 1.8 — Aislamiento y cierre técnico de fase 1

Fecha: 2026-12-07 · Rama: `Ana` · Base de evidencia automatizada: commit `00309093db32a18961475b6f16a14c5358c45d5c`.

## Matriz de aislamiento

| Escenario | Evidencia automatizada existente | Resultado reportado por CI |
|---|---|---|
| Asegurado A frente a B; identificadores/parámetros manipulados | `backend/tests/integration/privacy.test.js`, `backend/tests/unit/access-context.test.js` | Aislamiento por titular; parámetros no cambian la identidad y los recursos ajenos responden `404` |
| Gestor de organización A frente a B, sin membresía o con organización inactiva | `backend/tests/integration/authorization.test.js` | `404` para organización ajena; alcance ausente/inactivo denegado |
| Gestor y administrador frente a recursos privados | `backend/tests/unit/access-context.test.js`, `backend/tests/integration/privacy.test.js` | Denegación por defecto; ninguno recibe acceso universal a datos privados; Centro de Privacidad restringido al titular |
| Sin autenticar, suspendido, sesión revocada o expirada | `backend/tests/integration/authorization.test.js`, `backend/tests/integration/auth-session.test.js` | `401` y sesión revocada/expirada no reutilizable |
| Cambio de rol, organización o estado; escalamiento | `backend/tests/integration/authorization-admin.test.js`, `backend/tests/integration/authorization.test.js` | Revocación de sesión donde corresponde; `platform_admin` no asignable por API; autoasignación y campos extra rechazados |
| Endpoints administrativos directos | `backend/tests/integration/authorization.test.js`, `backend/tests/integration/authorization-admin.test.js` | Roles no autorizados denegados en backend; la prueba no se limita al enrutamiento visual |
| Rutas privadas del frontend | `frontend/tests/private-routes.test.tsx`, `frontend/tests/privacy-center.test.tsx` | Sin sesión se bloquea; roles incorrectos se redirigen; rutas y estados se prueban con dobles de frontend |
| `AccessContext` | `backend/tests/unit/access-context.test.js` | Contexto derivado de `req.auth`, inmutable y con denegación por defecto; gestor/admin no leen recursos personales privados |

La suite aprobada en el último CI disponible para el SHA indicado reportó 753
pruebas backend (79 de integración) y 221 frontend. No se repitieron suites
localmente: no hubo cambios funcionales. CI del SHA: run `47843100300`, estado
`success` (tres jobs aprobados).

## Migraciones locales manuales

Antes de migrar, el wrapper oficial comprobó `seguria_manual`, servidor loopback
`127.0.0.1:5432`, rol de sesión `seguria_manual_migrator` y marcador
`seguria:manual`. El inventario tenía 9 aplicadas y 2 pendientes; las nueve
coincidían con las tablas base existentes y las dos tablas nuevas no existían.
No había backend manual escuchando en el puerto 3001.

Aplicadas en orden mediante `npm run db:manual:migrate`:

1. `20261206000001-create-organization-memberships.js`
2. `20261207000001-create-privacy-requests.js`

La verificación oficial posterior confirma 11 `up`, 0 `down`. Ambas tablas
tienen PK; `organization_memberships` tiene `user_id` único, dos FK `RESTRICT`
y el índice por organización. `privacy_requests` tiene checks de tipo/estado,
FK `RESTRICT` para titular y responsable, índice único parcial de solicitudes
abiertas e índice por estado/fecha. El rol `seguria_manual_app` recibió los
permisos DML esperados y no tiene `CREATE` en `public`.

Conteos agregados antes y después (sin consultar campos personales):
organizations 0; users 2; legal_documents 2; legal_document_versions 2;
user_consents 4; email_verification_tokens 2; auth_sessions 9; refresh_tokens
16; password_reset_tokens 1. Se preservaron todos. Las dos cuentas existentes
son `insured` (una activa y una pendiente de verificación); no hay cuentas
sintéticas `insurer_manager` ni `platform_admin`.

## Validación manual aún pendiente

No se inició sesión ni se modificaron cuentas. El repositorio no ofrece un
seeder/manual aprobado para crear cuentas privilegiadas: el único seeder
manual existente prepara documentos legales. Por tanto quedan pendientes en
navegador los inicios de sesión de tres roles, organización activa del gestor,
rechazo cruzado entre portales, Centro de Privacidad autenticado, consulta y
exportación, rectificación, consentimientos, solicitudes/cancelación y logout.

Para ejecutarlo se requiere autorización puntual para preparar cuentas
exclusivamente sintéticas en `seguria_manual`: un asegurado, un gestor ligado a
una organización activa y un administrador; establecer sus credenciales fuera
del chat mediante el procedimiento local aprobado; verificar identidad y
marcador antes de cualquier escritura; y retirar esas cuentas al terminar solo
con un procedimiento reversible previamente revisado. No se debe habilitar
registro público de roles ni un bypass de autenticación. Hasta esa autorización
no se ejecutan escrituras de cuentas.

## Alcance y pendientes

- La mitigación técnica de R28 queda verificada parcialmente por las pruebas
  automatizadas existentes; esto no prueba
  módulos de documentos privados que aún no están implementados.
- La interfaz administrativa de organizaciones/gestores y de solicitudes de
  privacidad sigue pendiente cuando corresponde a fases posteriores.
- Validación jurídica de Ley 8968, plazos, identidad, conservación y
  eliminación sigue pendiente. El cierre técnico no equivale a cumplimiento
  jurídico integral.
- Supabase demo conserva 9/11 migraciones; no se modificó en esta tarea.
- Resend real y despliegue siguen aplazados. No se enviaron correos.
- No se hicieron pruebas con personas usuarias, lectores de pantalla ni
  dispositivos reales; las pruebas frontend de rutas son automatizadas.
- Servidores locales: no se inició ningún proceso durante esta validación.

## Preparación de cierre

La matriz cubre los controles backend y frontend disponibles para la fase 1;
no se detectó una brecha que justificara pruebas nuevas o cambios funcionales.
La fase 1 tiene cierre técnico de aislamiento documentado, con las limitaciones
anteriores abiertas. No se inicia la fase 2.
