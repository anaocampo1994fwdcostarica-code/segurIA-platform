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

## Fixtures y validación autenticada manual (2026-12-07)

Procedimiento repetible: `cd backend; npm run db:manual:fixtures`. Verifica la
identidad de `seguria_manual`, rol migrador, marcador, loopback y el inventario
exacto de 11 migraciones; rechaza objetivos ajenos, colisiones o conjuntos
parciales. Es transaccional e idempotente, no sobrescribe cuentas y solo usa
correos `example.test`. Las contraseñas se generan con `crypto.randomBytes`, se
procesan mediante `password.service.hashPassword` (bcrypt) y se guardan en
Windows Credential Manager del usuario actual. El helper
`backend/scripts/manual-fixture-credentials.ps1` permite mostrar una contraseña
en la consola local con `show`, o copiarla al portapapeles con `copy`; al
terminar, `copy` lo limpia mediante la API nativa de Windows. El script lleva
BOM UTF-8 para Windows PowerShell 5.1. Ninguna contraseña se guarda en archivos,
Git u OneDrive. La prueba focalizada de guardas:
`backend/tests/unit/manual-access-fixtures.test.js` (4/4).

Se preservaron las dos cuentas previas (una asegurada activa y una pendiente de
verificación) y se agregaron cinco cuentas sintéticas activas para login normal:
dos asegurados, dos `insurer_manager` y un `platform_admin`; además, dos
organizaciones ficticias activas con una membresía de gestor para cada una. Se
reutilizaron las versiones legales sintéticas ya publicadas, sin modificar esos
documentos. Las cuentas fixture se marcan verificadas para probar login y roles;
esto no valida el flujo de verificación por correo. No se llamó a endpoints de
asignación pública de roles ni se enviaron correos.

Validación HTTP manual, credenciales no mostradas:

- Los cinco `POST /api/auth/login` y `GET /api/auth/me`: 200 y rol esperado.
- Portales administrativos por API: asegurados y gestores 403; administrador 200.
- Centro de Privacidad: asegurados 200; gestores y administrador 403; sin sesión
  401. Un `userId` manipulado no cambia el titular. Exportación 200.
- Gestores consultaron su organización; cada gestor recibió 404 al consultar la
  organización de la otra persona.
- Rectificación de nombre sintético 200; se restauró el nombre inicial.
- Solicitud sintética creada y cancelada; intentar cancelar la solicitud de otro
  asegurado dio 404 y el titular obtuvo 200.
- Logout de las cinco sesiones: 204; los tokens posteriores dieron 401.
- Consulta de consentimientos: 200. El seeder legal manual registrado agregó
  idempotentemente `manual-synthetic-specific-consent`, opcional, con audiencia
  `registration`, finalidad `specific_consent`, versión publicada y el aviso
  `DOCUMENTO SINTÉTICO DE PRUEBA — SIN VALIDEZ JURÍDICA.`. Los dos documentos y
  versiones sintéticos previos conservaron sus IDs. No se modificó la regla
  `CONSENT_UNAVAILABLE`; solo se agregó la versión manual faltante.
- El endpoint público de documentos registrales expuso la finalidad y el aviso
  esperado (200); otorgar y revocar el consentimiento respondieron 200. El
  historial conserva los eventos `granted` y `revoked` con IDs distintos.
- Una cuenta asegurada no pudo cancelar la solicitud de otra (404); el titular
  sí pudo cancelarla (200). La cuenta ajena quedó sin consentimiento específico.
- `undo` del seeder rechaza borrar versiones referenciadas; la prueba focalizada
  confirma que ningún documento ni evidencia de consentimiento se elimina.
- Captura manual comprobada desactivada (404). Resend permaneció deshabilitado.

Pruebas frontend focalizadas `frontend/tests/private-routes.test.tsx`: 14/14;
verifican redirección por rol y rechazo de rutas ajenas usando el contexto de
prueba.

## Comprobación visual en navegador (confirmada por la usuaria)

La usuaria confirmó, con capturas reales del navegador en `localhost:5173` (las
capturas no se versionan):

- Inicio de sesión exitoso de las cinco cuentas sintéticas.
- Acceso correcto de ambos asegurados a `/asegurado`.
- Rechazo del acceso a `/asegurado` para ambos gestores y el administrador.
- Identificación correcta de cada usuario y rol.

Esta confirmación no cubre las rutas ni flujos que no figuran en la lista.

Para usar las cuentas en la revisión manual:

1. Abrir `http://localhost:5173/iniciar-sesion` (frontend manual temporal) o
   `http://127.0.0.1:5174/iniciar-sesion` cuando se usa su puerto manual habitual.
2. Usar uno de estos correos: `asegurado.a@example.test`,
   `asegurado.b@example.test`, `gestor.a@example.test`,
   `gestor.b@example.test` o `admin.plataforma@example.test`.
3. Para consultar la contraseña directamente en la consola PowerShell local,
   ejecutar `powershell.exe -NoProfile -File .\backend\scripts\manual-fixture-credentials.ps1 show <correo>`.
   Para copiarla temporalmente al portapapeles se puede usar `copy <correo>`;
   pegarla en el formulario y presionar Enter para limpiar el portapapeles.
   No copiar contraseñas en chat ni archivos.
4. El inicio correcto lleva a `/asegurado`, `/aseguradora` o `/admin` según el
   rol. Probar una ruta ajena debe devolver a su portal permitido.
5. En el Centro de Privacidad del asegurado se pueden consultar y exportar los
   datos sintéticos, rectificar el nombre y crear/cancelar solicitudes. La
   finalidad `specific_consent` aparece como opcional y permite otorgamiento y
   revocación; el historial conserva ambas decisiones.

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
- Revisión visual pendiente: rechazo de `/aseguradora` y `/admin` a roles
  ajenos, Centro de Privacidad, cierre de sesión y vistas responsivas.
- No se hicieron pruebas con lectores de pantalla ni con dispositivos reales.
- Frontend manual disponible en `http://127.0.0.1:5174/` (PID 32276) y backend
  manual en `http://127.0.0.1:3001/` (PID 5364). Health/readiness en backend y
  proxy Vite respondieron 200.

## Corrección de CI (runs #49–#51)

Los commits `3516702`, `0687b08` y `7365318` fallaron en el job
"Backend · lint, formato y unitarias". En los tres el paso fallido fue "Pruebas
unitarias y cobertura"; reproducido en local, las pruebas pasaban (683/683) pero
la cobertura global de funciones (76,65 %) quedaba bajo el umbral de 80 % porque
`run-manual-access-fixtures.js` casi no tenía pruebas. Se añadió
`backend/tests/unit/manual-access-fixtures-flow.test.js` (PostgreSQL, PowerShell
y bcrypt simulados) y se exportó `main`. No se cambiaron umbrales, exclusiones,
jobs ni controles. Resultado local: 695/695 unitarias.

## Preparación de cierre

La matriz cubre los controles backend y frontend disponibles para la fase 1;
se extendió el seeder manual existente con la versión específica y pruebas
dirigidas de compatibilidad, idempotencia y protección de referencias; no se
cambiaron controles de autenticación ni endpoints del producto.
La fase 1 tiene cierre técnico de aislamiento documentado, con las limitaciones
anteriores abiertas. No se inicia la fase 2.
