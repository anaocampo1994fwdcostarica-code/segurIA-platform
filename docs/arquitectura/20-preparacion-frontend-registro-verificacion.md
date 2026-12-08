# Preparación del frontend de registro y verificación — tarea 1.4.5

Estado: preparación visual aprobada para registro en escritorio. El preview no
implementa integración funcional con el backend ni consume endpoints reales.

## 1. Alcance

La tarea 1.4.5 cubrirá únicamente el frontend del registro público de
asegurados y la verificación explícita del correo. El servidor seguirá fijando
el rol `insured`, validando los datos, consultando los documentos legales y
activando la cuenta. No se incluye login, JWT, sesiones, recuperación de
contraseña, rutas privadas, registro de gestores o administradores, pagos ni
datos de pólizas.

La landing pública y el sistema de diseño existente quedan fuera de cambios.

## 2. Mockups e insumos visuales

La documentación versionada identifica como relevantes los mockups ST-013,
ST-072 y ST-074 para registro, consentimiento y verificación. El inventario
documental también identifica la carpeta `02-autenticacion` con diez registros.

No fue posible inspeccionar directamente los archivos originales, `screen.png`
ni `code.html`: `docs/mockups/` no contiene archivos disponibles en este
checkout y el inventario indica que los originales permanecen fuera de Git.
Por ello, los mockups son referencias documentales, no especificaciones
visuales aprobadas. Antes de implementar, la responsable debe proporcionar o
revisar visualmente los tres mockups pertinentes.

No se incorporarán diseños históricos de cotización, emisión, pagos,
telemedicina, correduría, roles empresariales ni funciones fuera del alcance.

## 3. Identidad visual y componentes reutilizables

Se reutilizarán los tokens existentes en `frontend/src/styles/tokens.css`:

- Ocean Breeze: `#07075C`, `#0077AA`, `#00B4D4`, `#90E0EF`, `#CAF0F8` y blanco.
- Manrope para títulos e Inter para contenido y controles.
- Componentes: `Button`, `FormField`, `Alert`, `Card`, `Logo`, `IconButton` y
  `Spinner`.
- Estados ya contemplados: foco visible, error, éxito, carga, deshabilitado,
  `aria-live` mediante `Alert` y respeto de `prefers-reduced-motion`.

No se rediseñarán tokens, logotipo, isotipo, landing ni componentes base.

## 4. Inventario de pantallas y rutas propuestas

| Vista                  | Ruta propuesta                  | Tipo               | Estados principales                                                            |
| ---------------------- | ------------------------------- | ------------------ | ------------------------------------------------------------------------------ |
| Registro de asegurado  | `/registro`                     | Pantalla           | inicial, carga, validación, error, éxito genérico                              |
| Verificación de correo | `/verificar-correo`             | Pantalla           | token presente, confirmación, carga, válido, inválido, vencido, usado, ausente |
| Reenvío                | `/verificar-correo`             | Estado de la vista | formulario de correo, carga, confirmación genérica, error de red               |
| Documentos legales     | `/registro` o diálogo accesible | Estado/consulta    | documentos cargando, disponibles, ausentes, error                              |

No se propone una ruta frontend para `GET /api/auth/verify-email`: el consumo
del token será siempre una acción explícita mediante `POST`.

## 5. Contratos API verificados

### `GET /api/legal-documents/registration`

Devuelve `{ documents: [...] }` con documentos vigentes. Cada documento
incluye `id`, `documentType`, `slug`, `version`, `content`, `contentHash`,
`effectiveFrom`, `effectiveTo`, `required` y `purpose`. Un `503` significa que
no hay documentos aplicables o que su integridad no es válida.

### `POST /api/auth/register`

Payload estricto:

```json
{
  "fullName": "Persona Sintética",
  "email": "persona@example.test",
  "password": "mínimo de quince caracteres",
  "legalDecisions": [
    { "legalDocumentVersionId": "uuid", "decision": "granted" }
  ]
}
```

`fullName` acepta 2–150 caracteres; `email` se normaliza a minúsculas y admite
hasta 320 caracteres; `password` exige 15–64 caracteres y máximo 72 bytes
UTF-8; `legalDecisions` exige 1–10 decisiones y rechaza propiedades extra.
Las decisiones permitidas son `granted`, `declined` y `acknowledged`.

La respuesta válida es `202` con mensaje genérico, tanto si la cuenta se crea
como si el correo ya existe. Los errores de validación son `400`, el límite es
5 solicitudes por IP cada 15 minutos y la indisponibilidad de documentos es
`503`.

### `POST /api/auth/verify-email`

Payload estricto `{ "token": "..." }`. El token debe tener exactamente 43
caracteres base64url. La respuesta válida es `200`; un token inválido, vencido,
usado o incompatible produce `400`; el límite es 10 intentos por IP cada 15
minutos. El frontend debe solicitar confirmación antes del POST.

### `POST /api/auth/resend-verification`

Payload estricto `{ "email": "persona@example.test" }`. El correo se normaliza
a minúsculas. La respuesta pública es siempre `202` y genérica; el límite es 3
solicitudes por IP cada 15 minutos. El servidor añade además cooldown por cuenta
de 60 segundos y cinco emisiones totales por cuenta en 24 horas.

### Discrepancias documentales

La preparación histórica `docs/arquitectura/17-preparacion-tarea-1-4-registro-consentimiento.md`
describe el registro como `201`, pero la implementación y OpenAPI vigente usan
`202`. La tarea 1.4.5 debe seguir el contrato vigente (`202`). El contrato
OpenAPI no publica un endpoint GET consumidor de tokens y la implementación
solo registra `POST /api/auth/verify-email`; la pantalla no debe inventar ese
GET.

## 6. Estructura propuesta de componentes

```text
src/pages/public/RegistrationPage.tsx
src/pages/public/EmailVerificationPage.tsx
src/components/auth/RegistrationForm.tsx
src/components/auth/LegalDocumentsPanel.tsx
src/components/auth/PasswordRequirements.tsx
src/components/auth/VerificationStatus.tsx
src/components/auth/ResendVerificationForm.tsx
src/services/authService.ts
src/types/auth.ts
```

Los nombres son una propuesta y requieren aprobación antes de crear archivos.
El servicio debe reutilizar el cliente HTTP existente y nunca registrar
contraseñas, correos completos innecesarios ni tokens.

## 7. Estados de interfaz

Registro: inicial, documentos cargando, documentos ausentes, formulario
inválido, envío en curso, respuesta genérica aceptada, error de validación,
error de red y servicio temporalmente no disponible.

Verificación: token ausente, token capturado, confirmación pendiente, POST en
curso, cuenta activada, token inválido/vencido/usado, error de red y reenvío
aceptado genéricamente. La cuenta no se considera activa por mostrar una vista;
solo por la respuesta exitosa del POST.

## 8. Consentimientos y documentos

El frontend consumirá los documentos vigentes desde la API y mostrará cada
finalidad de forma independiente. Las casillas no estarán preseleccionadas.
Los enlaces deberán ser accesibles y el formulario bloqueará el envío si faltan
documentos obligatorios o decisiones requeridas. No se escribirán textos legales
en componentes y no se publicarán borradores pendientes de validación jurídica.

Fixtures visuales, pruebas frontend, pruebas de integración y flujo real deben
mantenerse separados. Los fixtures serán sintéticos, identificables y no se
ejecutarán contra `seguria_dev`.

## 9. Protección del token

1. Leer el fragmento `#token=...` una sola vez al montar la vista.
2. Validar únicamente el formato local; el backend decide validez y consumo.
3. Copiar el valor a memoria de componente y eliminar el fragmento con
   `history.replaceState` sin redirección externa.
4. No usar `localStorage`, `sessionStorage`, cookies, analytics ni logs.
5. No consumir automáticamente: exigir una acción explícita de confirmación.
6. Deshabilitar el botón durante el POST y hacer idempotente la interacción.
7. No crear sesión, JWT ni redirección abierta después de verificar.
8. Mantener una política de referencia que no reenvíe la URL de verificación.

La implementación deberá considerar React StrictMode, recarga, navegación
atrás, pérdida del fragmento y doble clic. El fragmento se conserva solamente
en memoria hasta concluir la acción o abandonar la vista.

## 10. Accesibilidad y responsive

Se usará WCAG 2.2 AA como objetivo, sin declarar conformidad hasta validarla.
La aceptación deberá comprobar teclado, foco inicial y de error, etiquetas
asociadas, mensajes `role=alert`/`status`, contraste, zoom, lector de pantalla,
reduced motion, gestores de contraseñas y ausencia de desbordamiento.

Viewports mínimos: 320, 375, 390, 768, 1024 y 1440 px. Se revisarán campos,
consentimientos, botones, errores, enlaces legales y estados de carga en cada
grupo móvil, tablet y escritorio.

## 11. Matriz de pruebas futura

| Área          | Casos mínimos                                                                                                     |
| ------------- | ----------------------------------------------------------------------------------------------------------------- |
| Registro      | render, campos obligatorios, trim, correo normalizado, contraseña 15/64/72 bytes, confirmación local, doble envío |
| Legal         | carga, documentos ausentes, documento obligatorio, casillas independientes, enlaces accesibles                    |
| API           | `202` genérico, `400`, `429`, `503`, error de red, respuesta inesperada                                           |
| Verificación  | fragmento, limpieza de URL, token ausente/formato inválido, confirmación, POST único, `200`, `400`, reenvío       |
| Seguridad     | no persistencia de token/contraseña, no logs, no GET consumidor, StrictMode, recarga, referencia                  |
| Accesibilidad | teclado, foco, lector, `aria-live`, contraste, zoom, reduced motion                                               |
| Responsive    | 320–1440 px y ausencia de scroll horizontal                                                                       |
| Regresión     | landing, componentes públicos, rutas privadas bloqueadas, lint, typecheck, build y cobertura                      |

## 12. Secuencia posterior

1. Aprobación visual de esta preparación y revisión directa de ST-013, ST-072
   y ST-074.
2. Construcción visual aislada con fixtures sintéticos, sin API real.
3. Revisión visual de la responsable y ajustes aprobados.
4. Integración con los contratos existentes, sin alterar backend.
5. Pruebas funcionales, seguridad, accesibilidad y responsive.
6. Regresión de landing y rutas privadas bloqueadas.
7. Documentación, revisión de diff, commit y push.

No se publicarán pantallas sin aprobación visual expresa.

## 13. Riesgos y decisiones pendientes

- Los mockups originales no están disponibles en el checkout para revisión
  visual directa.
- Los textos legales son preliminares y requieren validación jurídica.
- La reescritura de enlaces de Resend impide usar el remitente de pruebas con
  tokens válidos mientras no exista dominio propio y tracking controlado.
- `EMAIL_PROVIDER=disabled` y el proveedor simulado permanecen como valores de
  desarrollo; la tarea 1.4.5 no habilita Resend.
- No existe un entorno sandbox adicional ni se creará en esta preparación.
- Debe aprobarse el comportamiento exacto cuando faltan documentos legales.
- Debe aprobarse visualmente la composición antes de implementar.

## 14. Implementación visual de esta preparación

Se creó una previsualización exclusiva de desarrollo en `/auth-preview`.
Permite revisar registro, documentos sintéticos, confirmación genérica,
verificación, cuenta activada, enlace inválido, reenvío y servicio no
disponible mediante estados locales seleccionables. No realiza `fetch`, no
consume tokens, no crea cuentas y no persiste datos.

La composición usa el logotipo oficial ya incorporado al frontend, los tokens
existentes, Manrope e Inter, y los componentes base `Button`, `FormField`,
`Alert`, `Card` y `Logo`. Los campos incompatibles de ST-013, ST-012, ST-072 y
ST-074 fueron excluidos: identificación, teléfono, pólizas, SMS, WhatsApp, OTP,
TSE, BCCR, SUGESE y afirmaciones institucionales no verificadas.

La integración de endpoints y la publicación de cualquier pantalla permanecen
pendientes de revisión visual y autorización posterior.

## 15. Aprobación visual y consolidación de estados

La composición de registro en escritorio fue aprobada expresamente como
referencia visual. Se conservaron una tarjeta de máximo 460 px, padding de
20 px, logotipo de 90 px, controles de 40 px, radio de 14 px, tipografías
Manrope e Inter, paleta Ocean Breeze, fondo degradado suave y selector compacto
exclusivo de desarrollo.

Los estados de documentos, solicitud recibida, verificación pendiente, cuenta
activada, enlace no válido, reenvío y servicio no disponible se homogeneizaron
con la misma tarjeta, jerarquía, espaciado, botones e iconografía. La vista de
documentos utiliza una composición más amplia para facilitar la lectura.
Cada estado conserva su altura natural y puede desplazarse cuando el contenido
lo requiere. Los documentos continúan identificados como sintéticos y sin
validez jurídica.

La aprobación pendiente corresponde únicamente a la revisión visual de estos
estados adicionales. La integración funcional con el backend no comenzará hasta
recibir esa aprobación expresa.

## 16. Consolidación visual definitiva

La responsable reportó la revisión visual manual de escritorio de las nueve
pantallas del preview. `register`, `documents` y `register-success` se
conservaron como referencias aprobadas y no fueron rediseñadas en esta
consolidación.

Se consolidaron `verify`, `activated`, `invalid`, `resend`,
`resend-success` y `unavailable` con logo único dentro de la tarjeta, tarjetas
centradas de 460–500 px, padding de 20–24 px, títulos de 24–26 px, textos de
14 px, botones principales de 44 px, iconografía SVG y enlaces de retorno con
una sola flecha SVG. Se eliminaron encabezados redundantes y explicaciones
técnicas dirigidas al usuario final. Las acciones de inicio de sesión y
recuperación continúan simuladas y no crean sesiones ni consumen tokens.

La ruta `/auth-preview` continúa condicionada a `import.meta.env.DEV`. No se
realizan solicitudes reales, no se persisten datos sensibles y no se conectan
endpoints del backend.

Las validaciones técnicas de esta consolidación fueron exitosas: Prettier,
ESLint, TypeScript, 9 suites y 35 pruebas, cobertura global de 82.40 % de
statements, 81.94 % de branches, 81.61 % de functions y 84.24 % de lines,
build de producción y `git diff --check`.

La comprobación responsive y de accesibilidad queda documentada como pendiente
de verificación directa en navegador real para 320, 375, 390, 768, 1024,
1366×768 y 1440 px. La integración funcional con el backend permanece
pendiente de autorización posterior.

## 17. Integración funcional en alcance de desarrollo

Se habilitaron las rutas públicas funcionales `/registro` y
`/verificar-correo`. La previsualización `/auth-preview` permanece exclusiva
de desarrollo. `/registro` carga los documentos mediante
`GET /api/legal-documents/registration`, bloquea el formulario si faltan
versiones legales requeridas, consulta el contenido sin HTML ejecutable y envía
`POST /api/auth/register` con respuesta `202` genérica. La confirmación de
contraseña permanece únicamente en frontend.

La verificación extrae el token base64url de 43 caracteres desde el fragmento,
lo elimina inmediatamente con `history.replaceState`, lo conserva solo en
memoria y ejecuta `POST /api/auth/verify-email` exclusivamente después de la
acción explícita. El reenvío usa `POST /api/auth/resend-verification`, mantiene
respuestas genéricas y gestiona validación, carga, errores y `429`. No se usan
GET consumidores, almacenamiento persistente, logs, sesiones ni JWT.

Las rutas funcionales no permiten presentar estados de éxito reales mediante
parámetros de URL: el registro recibido depende del `202` del envío y la cuenta
activa depende del `200` de verificación. No se habilitó login ni se modificó
backend, Resend, PostgreSQL o configuración de secretos.

La validación frontend final ejecutó Prettier, ESLint, TypeScript, 13 suites y
44 pruebas, cobertura de 82.53 % de statements, 80.32 % de branches, 83.33 %
de functions y 84.56 % de lines, además del build de producción. El comando
backend exacto `npm run test:unit -- --coverage` pasó con 25 suites, 178 pruebas
y cobertura de 97.37 % de statements, 94.03 % de branches, 93.45 % de
functions y 98.42 % de lines.

La evidencia responsive definitiva y la prueba integral en navegador real aún
están pendientes. La tarea 1.4.5 no se declara cerrada hasta completar esa
revisión manual y la aprobación final.

## 18. Etapa A — infraestructura de validación manual

Se preparó una configuración explícita basada en `APP_ENV=manual` y
`NODE_ENV=development`. Los archivos `.env.manual.example` y
`.env.manual.migrations.example` no contienen credenciales reales. El backend
manual usa el puerto 3001 y exige `EMAIL_PROVIDER=disabled`; Vite dispone de
`npm run dev:manual`, con puerto 5174 y proxy hacia `127.0.0.1:3001`.

Se prepararon `backend/src/config/database.manual.js`, el arranque explícito
`backend/src/config/start-manual.js`, `backend/src/config/run-manual-migration.js`,
`backend/src/database/setup/setup-manual.sql` y los comandos `manual`,
`manual:watch` y `db:manual:migrate*`. Las guardas
rechazan configuraciones heredadas incompatibles y comprueban la identidad
efectiva de `seguria_manual`, el usuario operativo y el marcador
`seguria:manual`. La decisión arquitectónica queda registrada en el ADR 0019.

El script SQL no se ejecutó; no existen recursos PostgreSQL creados por esta
etapa. El seeder de documentos sintéticos y la captura local de correo siguen
pendientes y no fueron implementados. La tarea 1.4.5 continúa abierta.

## 19. Diagnóstico ante fallos parciales

La recuperación manual siempre comienza con consultas de solo lectura desde la
base administrativa, usando la instalación explícita de PostgreSQL 17:

```powershell
$psql = 'C:\Program Files\PostgreSQL\17\bin\psql.exe'
& $psql -h 127.0.0.1 -U postgres -d postgres -W -v ON_ERROR_STOP=1 -c "SELECT datname, datallowconn, datacl FROM pg_database WHERE datname = 'seguria_manual'; SELECT rolname, rolcanlogin, rolsuper, rolcreatedb, rolcreaterole, rolreplication, rolbypassrls, rolinherit FROM pg_roles WHERE rolname IN ('seguria_manual_app', 'seguria_manual_migrator');"
```

No se deben ejecutar comandos destructivos automáticamente. Si existe un solo
rol, existen ambos roles sin la base, la base tiene conexiones deshabilitadas,
faltan permisos o falló la configuración de esquemas, la ejecución se detiene y
se solicita una decisión explícita después de revisar el estado real. Una
contraseña fallida no autoriza a repetir el script a ciegas.

La comprobación de SCRAM se realiza sin mostrar hashes mediante:

```sql
SELECT current_setting('password_encryption') = 'scram-sha-256' AS scram_enabled;
```

El script de creación aborta si el resultado no es verdadero. La sincronización
de archivos locales mediante OneDrive y el acceso del mismo usuario del sistema
operativo a ambos archivos de credenciales siguen siendo riesgos residuales.

## 20. Etapa B.1 — recuperación controlada de PostgreSQL

La ejecución informada del script inicial creó `seguria_manual`,
`seguria_manual_app` y `seguria_manual_migrator`, pero falló al ejecutar
`\\connect seguria_manual` por una nueva autenticación administrativa. Las
consultas posteriores confirmaron PostgreSQL 17.11, SCRAM-SHA-256, propietario
`postgres`, marcador `seguria:manual`, conexiones habilitadas y ausencia de
`seguria_meta`. La recuperación no se declara ejecutada en este repositorio.

Se preparó
`backend/src/database/setup/setup-manual-recovery.sql`. Debe ejecutarse
conectando directamente a `seguria_manual` como `postgres`, sin `\\connect`.
Incluye `ON_ERROR_STOP`, una transacción explícita y guardas previas para base,
sesión administrativa, propietario, marcador, roles, atributos, membresías,
SCRAM, ACL de base, esquemas y ausencia de objetos operativos inesperados.

Las operaciones se confirman únicamente después de comprobar permisos efectivos,
privilegios predeterminados de tablas y secuencias, ausencia de `EXECUTE` para
PUBLIC en funciones predeterminadas y falta de acceso de la aplicación a
`seguria_meta`. Si una guarda falla, la transacción se aborta y no se realiza la
recuperación.

La contraseña administrativa debe introducirse nuevamente cuando la conexión
directa a `seguria_manual` la solicite. No se cambiarán contraseñas ni se
ejecutarán comandos destructivos durante esta etapa.

## 21. Ajuste final de recuperación y matriz de aislamiento

El script de recuperación fue ajustado para comprobar ACL efectivas de
`PUBLIC`, incluyendo el caso en que una ACL sea `NULL` y deban aplicarse los
privilegios predeterminados de PostgreSQL. También verifica permisos exactos de
la aplicación, el migrador, `public`, `seguria_meta`, tablas, secuencias y
funciones antes del `COMMIT`. La salida posterior es:

```text
>>> Recuperacion de seguria_manual completada satisfactoriamente.
```

La recuperación continúa sin ejecutarse.

### Matriz de CONNECT

Consulta de solo lectura, ejecutada como `postgres` desde la base administrativa:

```powershell
$psql = 'C:\Program Files\PostgreSQL\17\bin\psql.exe'

& $psql -X -P pager=off -h 127.0.0.1 -p 5432 -U postgres -d postgres -W -v ON_ERROR_STOP=1 -c "WITH bases(name) AS (VALUES ('seguria_dev'), ('seguria_test'), ('seguria_manual')), roles(name) AS (VALUES ('seguria_app'), ('seguria_migrator'), ('seguria_test_app'), ('seguria_test_migrator'), ('seguria_manual_app'), ('seguria_manual_migrator')) SELECT r.name AS role_name, b.name AS database_name, has_database_privilege(r.name, b.name, 'CONNECT') AS can_connect FROM roles r CROSS JOIN bases b ORDER BY r.name, b.name;"
```

Resultado esperado:

| Rol                       | `seguria_dev` | `seguria_test` | `seguria_manual` |
| ------------------------- | ------------: | -------------: | ---------------: |
| `seguria_app`             |            sí |             no |               no |
| `seguria_migrator`        |            sí |             no |               no |
| `seguria_test_app`        |            no |             sí |               no |
| `seguria_test_migrator`   |            no |             sí |               no |
| `seguria_manual_app`      |            no |             no |               sí |
| `seguria_manual_migrator` |            no |             no |               sí |

Una desviación se reporta y detiene el procedimiento; esta consulta no modifica
bases ni roles.

### Autenticación e identidad individual

Para cada combinación autorizada, introducir la contraseña únicamente cuando
`psql` la solicite:

```powershell
& $psql -X -P pager=off -h 127.0.0.1 -p 5432 -U seguria_manual_app -d seguria_manual -W -v ON_ERROR_STOP=1 -c "SELECT current_database(), current_user, session_user, shobj_description((SELECT oid FROM pg_database WHERE datname = current_database()), 'pg_database') AS marker;"
& $psql -X -P pager=off -h 127.0.0.1 -p 5432 -U seguria_manual_migrator -d seguria_manual -W -v ON_ERROR_STOP=1 -c "SELECT current_database(), current_user, session_user, shobj_description((SELECT oid FROM pg_database WHERE datname = current_database()), 'pg_database') AS marker;"
```

La misma comprobación debe repetirse para `seguria_app`/`seguria_dev` y
`seguria_test_app`/`seguria_test`, sin mostrar contraseñas.

### Permisos manuales efectivos

```powershell
& $psql -X -P pager=off -h 127.0.0.1 -p 5432 -U seguria_manual_app -d seguria_manual -W -v ON_ERROR_STOP=1 -c "SELECT has_database_privilege(current_user, current_database(), 'CONNECT') AS connect_ok, has_database_privilege(current_user, current_database(), 'CREATE') AS database_create, has_database_privilege(current_user, current_database(), 'TEMPORARY') AS database_temp, has_schema_privilege(current_user, 'public', 'USAGE') AS public_usage, has_schema_privilege(current_user, 'public', 'CREATE') AS public_create, has_schema_privilege(current_user, 'seguria_meta', 'USAGE') AS meta_usage, has_schema_privilege(current_user, 'seguria_meta', 'CREATE') AS meta_create;"
& $psql -X -P pager=off -h 127.0.0.1 -p 5432 -U seguria_manual_migrator -d seguria_manual -W -v ON_ERROR_STOP=1 -c "SELECT has_database_privilege(current_user, current_database(), 'CONNECT') AS connect_ok, has_database_privilege(current_user, current_database(), 'CREATE') AS database_create, has_database_privilege(current_user, current_database(), 'TEMPORARY') AS database_temp, has_schema_privilege(current_user, 'public', 'USAGE') AS public_usage, has_schema_privilege(current_user, 'public', 'CREATE') AS public_create, has_schema_privilege(current_user, 'seguria_meta', 'USAGE') AS meta_usage, has_schema_privilege(current_user, 'seguria_meta', 'CREATE') AS meta_create;"
```

## 22. Etapa B.5 — documentos legales sintéticos manuales

La responsable proporcionó evidencia de que B.4 dejó creada y recuperada la
infraestructura manual, con seis migraciones en estado `up`, seis tablas
operativas en `public`, `SequelizeMeta` en `seguria_meta` y permisos efectivos
validados. Esta evidencia no fue ejecutada nuevamente por el agente.

Se implementó un seeder exclusivo para dos documentos obligatorios del registro:
`terms_and_conditions` y `privacy_notice`. El contenido es breve, ficticio e
incluye exactamente `DOCUMENTO SINTÉTICO DE PRUEBA — SIN VALIDEZ JURÍDICA.`.
No se copiaron borradores de `docs/legal`, no se incluyeron datos personales y
no se creó `specific_consent`, porque el contrato actual lo define como opcional.

Archivos principales:

- `backend/src/database/seeders-manual/manual-legal-documents.js`
- `backend/src/database/seeders-manual/20261203000001-manual-legal-documents.js`
- `backend/src/config/run-manual-seed.js`
- `backend/tests/unit/manual-legal-documents.test.js`

Los identificadores y slugs están reservados para el conjunto manual. El hash
SHA-256 se calcula sobre el contenido UTF-8 exacto. La carga y la reversión usan
transacciones, detectan conflictos, no sobrescriben registros ajenos y no
eliminan consentimientos. La reversión aborta si existen referencias en
`user_consents`.

La revisión B.5.1 aisló físicamente los archivos en `seeders-manual`, fuera del
directorio que descubre `db:seed:all`, y fijó explícitamente ese directorio en
el wrapper. Tanto la carga como la reversión toman un bloqueo advisory
transaccional y vuelven a comprobar la identidad efectiva dentro de la misma
transacción que escribe o elimina. La carga rechaza documentos ajenos del mismo
tipo y la reversión bloquea las versiones reservadas con `FOR UPDATE` antes de
comprobar referencias concurrentes. También se verificó compatibilidad con el
servicio real de documentos legales y se reforzaron las pruebas unitarias.

Los comandos son exclusivos y no aceptan argumentos adicionales:

```text
npm run db:manual:seed:legal
npm run db:manual:seed:legal:undo
```

Ambos wrappers reutilizan la configuración de migraciones manuales y verifican
la identidad efectiva antes de invocar Sequelize CLI. El seeder también repite
la guarda antes de abrir su transacción, por lo que una invocación directa
incompatible falla antes de cualquier escritura.

La validación B.5.1 pasó 27 suites y 203 pruebas con el comando exacto
`npm run test:unit -- --coverage`. La cobertura backend global fue de 90.41 %
de statements, 86.77 % de branches, 87.83 % de functions y 91.69 % de lines;
el seeder manual alcanzó 91.75 %, 76.92 %, 100 % y 94.04 %, respectivamente.
No se redujeron umbrales ni se ejecutó una base de datos real.

La ejecución real inicial, la reversión y la carga definitiva se documentan en
la evidencia proporcionada para B.5.4. No se modificaron `seguria_dev` ni
`seguria_test`, y no se inició la captura manual de tokens ni la etapa posterior.

## 23. Etapa B.5.3 — idempotencia y seguimiento del seeder manual

La responsable informó que la primera ejecución real de
`npm run db:manual:seed:legal` terminó correctamente y creó dos documentos y
dos versiones sintéticas. También informó que una segunda ejecución fue
rechazada por Sequelize CLI con `Migration is not pending` antes de invocar el
seeder. Las consultas de estado, identificadores, hashes, fechas, publicaciones
y ausencia de consentimientos fueron realizadas por la responsable; esta
evidencia no fue ejecutada nuevamente por el agente.

La causa raíz está confirmada en Sequelize CLI 6.6.5 y Umzug: la configuración
manual usa `seederStorage: 'sequelize'` y `seederStorageTableSchema:
'seguria_meta'`, por lo que el seguimiento se almacena en
`seguria_meta."SequelizeData"`. `db:seed --seed` filtra el nombre contra ese
almacenamiento y Umzug rechaza un seeder ya ejecutado antes de llamar a `up`.
Por ello, convertir ese error en código cero habría ocultado la validación real.

El wrapper conserva SequelizeData como única fuente de seguimiento. Mantiene
un bloqueo advisory de sesión mientras consulta el seguimiento y durante toda
la invocación del CLI. Si el seeder ya está registrado, ejecuta una ruta
explícita de validación transaccional que comprueba identidad efectiva,
documentos, versiones, atributos, contenido y hashes, sin escribir ni actualizar
fechas. Si no está registrado, delega en Sequelize CLI para que Umzug ejecute
`up` y registre SequelizeData normalmente.

La reversión solo delega en `db:seed:undo` cuando existe el seguimiento. Si no
existe, no elimina datos: devuelve éxito únicamente cuando tampoco existen
documentos sintéticos; si hay documentos, falla de forma explícita por
inconsistencia. Se mantienen el bloqueo, la identidad manual, la transacción,
la protección contra consentimientos y la reversión limitada a los UUID
reservados.

| Estado de SequelizeData | Estado de documentos              | `seed`                         | `seed:undo`                       |
| ----------------------- | --------------------------------- | ------------------------------ | --------------------------------- |
| Ausente                 | Ausentes                          | Ejecuta CLI y registra         | No-op seguro                      |
| Ausente                 | Completos                         | Valida mediante CLI y registra | Falla; no elimina sin seguimiento |
| Ausente                 | Incompletos o alterados           | Falla por conflicto            | Falla; no repara                  |
| Presente                | Completos e íntegros              | Valida y termina 0 sin cambios | Ejecuta reversión segura          |
| Presente                | Ausentes, incompletos o alterados | Falla por conflicto            | Falla por integridad              |

Las pruebas unitarias aisladas cubren primera ejecución, repetición,
validación íntegra, hash alterado, conjunto incompleto, conflictos,
consentimientos, seguimiento por nombre exacto y liberación del bloqueo. El
comando exacto `npm run test:unit -- --coverage` pasó 27 suites y 208 pruebas:
87.48 % de statements, 83.97 % de branches, 83.85 % de functions y 88.62 %
de lines. No se redujeron umbrales ni se excluyeron archivos.

La prueba real B.5.2 puede reanudarse ejecutando nuevamente
`npm run db:manual:seed:legal`; con el estado informado, el wrapper debe
validar el conjunto existente sin modificarlo y comunicarlo explícitamente.
No se ejecutó ese comando durante B.5.3.

## 24. Cierre B.5.4 — evidencia real y entrada a B.6

La siguiente evidencia fue proporcionada por la responsable del proyecto y no
fue reproducida por el agente durante esta revisión:

- Entorno: `seguria_manual`, PostgreSQL 17.11, Node.js 24.13.0, Sequelize CLI
  6.6.5 y Sequelize 6.37.8.
- Identidad informada: `seguria_manual_migrator` para migraciones y
  `seguria_manual_app` para la aplicación, con marcador `seguria:manual`.
- La primera ejecución de `npm run db:manual:seed:legal` terminó con código 0
  y creó dos documentos y dos versiones sintéticas.
- La reversión `npm run db:manual:seed:legal:undo` fue confirmada mediante
  consultas posteriores: cero documentos, cero versiones, cero consentimientos
  y `SequelizeData` vacío. Las seis migraciones de `SequelizeMeta` permanecieron.
  El código numérico de salida de la reversión no fue capturado directamente.
- La carga definitiva terminó con código 0 en 0.068 segundos y dejó dos
  documentos, dos versiones y un único registro en `SequelizeData`.
- La idempotencia se verificó mediante una segunda ejecución: el wrapper
  comunicó que los documentos ya existían y fueron validados, con código 0.
  Una consulta `REPEATABLE READ READ ONLY` posterior observó dos documentos,
  dos versiones, hashes válidos e intactos, ocho marcas temporales intactas,
  seis migraciones y un único seeder. El código numérico de salida de esa
  consulta no aparece en la evidencia y no se infiere.

### Conjunto definitivo

Los documentos publicados son los dos UUID reservados del seeder:

| Tipo                   | Documento                              | Versión                                | Hash SHA-256                                                       |
| ---------------------- | -------------------------------------- | -------------------------------------- | ------------------------------------------------------------------ |
| `terms_and_conditions` | `b5000000-0000-4000-8000-000000000001` | `b5000000-0000-4000-8000-000000000101` | `c1c0726531e41df1fae01e27adac00633d6ba285675933dbf0e6d2645b10e1e5` |
| `privacy_notice`       | `b5000000-0000-4000-8000-000000000002` | `b5000000-0000-4000-8000-000000000102` | `b23d403d266a7578a4926d5d840c55f980be3b2b19f8232bf687addd4a8b539d` |

Ambas versiones son `manual-synthetic-1.0`, están publicadas y vigentes, con
`effective_to` nulo. La carga definitiva informó
`created_at = updated_at = 2026-12-03 10:59:35.237-06`. La advertencia sintética
con raya Unicode U+2014 fue comprobada directamente en PostgreSQL. Los
documentos no tienen validez jurídica y no autorizan datos personales reales.

### Observaciones residuales

- La cobertura de B.5.3 disminuyó frente a B.5.1: 87.48 % de statements,
  83.97 % de branches, 83.85 % de functions y 88.62 % de lines. No se redujeron
  umbrales ni se añadieron exclusiones.
- No se aportó cobertura individual actualizada del wrapper ni del seeder.
- Las ramas de inconsistencia, concurrencia y recuperación están demostradas
  mediante pruebas unitarias aisladas, no mediante la evidencia real aportada.
- PowerShell mostró problemas de representación de caracteres; los hashes y la
  comprobación Unicode respaldan la integridad almacenada. La representación
  visual aún requiere validación en navegador.
- No se validó todavía el backend manual completo ni el flujo integral de
  registro y verificación de correo.

### Criterios de entrada propuestos para B.6

B.6 podrá comenzar únicamente después de una autorización expresa y de
mantener `seguria_manual` en el estado documentado. Sus entradas mínimas son:

1. Confirmar identidad, readiness y health del backend manual sin apuntar a
   `seguria_dev` ni `seguria_test`.
2. Confirmar que los dos documentos legales sintéticos están disponibles por
   el servicio real y que no se usan documentos jurídicos preliminares.
3. Ejecutar pruebas funcionales con datos sintéticos, sin habilitar Resend ni
   enviar correos reales hasta contar con autorización separada.
4. Validar registro, consentimiento requerido, respuestas genéricas y
   verificación de correo conforme a los contratos existentes.
5. Mantener pruebas de aislamiento, trazabilidad y ausencia de secretos en
   logs, respuestas y configuración versionada.
6. Registrar resultados reales y conservar la posibilidad de reversión antes
   de cualquier siguiente etapa.

B.5 queda funcionalmente completada con observaciones documentales. B5-OBS-08
queda resuelta respecto al estado persistido observado. La implementación de
B.6 y cualquier etapa posterior no se inicia en esta intervención.

## 25. Cierre B.6.5 — backend manual y preparación de etapa C

La evidencia operativa de B.6.2 a B.6.5 fue proporcionada por la responsable
del proyecto. No fue reproducida por el agente durante este cierre y no debe
interpretarse como una nueva conexión a PostgreSQL, solicitud HTTP o inspección
independiente de la sesión activa.

### Evidencia operativa informada

- `npm run manual` inició correctamente el backend en
  `http://127.0.0.1:3001` con `development/manual`.
- `GET /api/health` respondió HTTP 200 con `{"status":"ok"}`.
- `GET /api/ready` respondió HTTP 200 con
  `{"status":"ready","database":"ok"}`.
- La escucha TCP observada fue exclusivamente `127.0.0.1:3001`; no se
  observaron listeners en `0.0.0.0` ni `::` para ese puerto.
- `GET /api/legal-documents/registration` respondió HTTP 200 con dos
  documentos sintéticos obligatorios.
- Ambos hashes recibidos coincidieron con los hashes originales y la
  comprobación UTF-8 de la advertencia sintética fue satisfactoria.
- La responsable detuvo el servidor mediante Ctrl+C. La aplicación informó
  cierre del servidor y de las conexiones a PostgreSQL, el puerto quedó libre y
  una comprobación TCP posterior falló como se esperaba.
- No se aporta un código de salida del proceso ni una inspección de
  `pg_stat_activity`; no se infieren esos resultados.

El impedimento observado anteriormente en `seguria_dev`, consistente con
`LEGAL_DOCUMENTS_UNAVAILABLE`, queda resuelto para las pruebas del entorno
manual aislado. No se modificó ni se validó nuevamente `seguria_dev`.

### Matriz consolidada de evidencias

| Control                               | Evidencia                                         | Naturaleza                                                 | Estado                                           |
| ------------------------------------- | ------------------------------------------------- | ---------------------------------------------------------- | ------------------------------------------------ |
| Configuración manual y guardas        | Inspección de código                              | Estática                                                   | Conforme                                         |
| Identidad PostgreSQL antes de HTTP    | Código de `index.js` y arranque informado         | Estática + operativa informada                             | Conforme, sin inspección independiente de sesión |
| Health                                | HTTP 200 y cuerpo `status=ok`                     | Operativa informada                                        | Conforme                                         |
| Readiness                             | HTTP 200 y `database=ok`                          | Operativa informada                                        | Conforme; no revalida identidad continuamente    |
| Escucha local                         | `127.0.0.1:3001`                                  | Operativa informada                                        | Conforme                                         |
| Documentos legales                    | Dos documentos, campos esperados y hashes válidos | Operativa informada + comprobación independiente informada | Conforme                                         |
| Fail-closed ante documentos inválidos | Pruebas/código, sin ejecución real en B.6.4       | Estática + unitaria                                        | No demostrado operativamente                     |
| Cierre del servidor                   | Puerto liberado y mensaje de cierre               | Operativa informada                                        | Conforme                                         |

### Observaciones residuales B.6

#### B6-OBS-01 — CORS manual

Severidad: media. La configuración predeterminada no incluye
`http://127.0.0.1:5174`. El flujo previsto utiliza el proxy Vite y solicitudes
del mismo origen, por lo que no bloqueó la prueba informada. Debe validarse el
comportamiento de CORS directo durante la etapa D. No se modifica en B.6.5.

#### B6-OBS-02 — Alcance limitado de readiness

Severidad: baja. Readiness comprueba `SELECT 1`, pero no revalida de manera
continua la base, el usuario ni el marcador. La identidad se comprueba antes de
abrir HTTP. La limitación queda documentada para una evaluación posterior.

#### B6-OBS-03 — Arranque directo sin wrapper

Severidad: baja. Un comando directo podría omitir la carga exclusiva de
`.env.manual`, aunque `env.js` conserva validaciones de entorno, base, usuario y
correo. El procedimiento autorizado continúa siendo únicamente
`npm run manual`.

### Estado de calidad y alcance

La cobertura informada de B.5.3 fue de 27 suites y 208 pruebas: 87.48 % de
statements, 83.97 % de branches, 83.85 % de functions y 88.62 % de lines. La
disminución respecto a B.5.1 permanece registrada; no se redujeron umbrales ni
se introdujeron exclusiones. La cobertura individual actualizada del wrapper y
del seeder no fue aportada en la evidencia operativa.

Las pruebas unitarias y la auditoría estática no equivalen a una prueba
exhaustiva de concurrencia, recuperación o fallos reales de PostgreSQL. Los
documentos son sintéticos, no tienen validez jurídica y no autorizan datos
personales reales. Resend permanece deshabilitado y el flujo integral de
registro y verificación de correo aún no se considera validado.

### Propuesta documental para la etapa C

La etapa C deberá diseñar, revisar y aprobar una captura controlada de correo
simulado sin alterar el flujo real de verificación. No se implementa en B.6.5.

#### Alternativa A — bandeja en memoria con control separado

Un módulo exclusivo del entorno manual recibiría mensajes simulados y los
mantendría en memoria con TTL, capacidad máxima y consumo atómico. El acceso se
haría mediante un control de operador independiente de la autenticación del
asegurado: secreto de alta entropía fuera del código, comparación constante,
loopback y una segunda condición de autorización. Las capturas se eliminarían
al consumirse, al expirar o al cerrar el proceso.

Ventajas: sencilla, no persiste tokens y encaja con el proveedor simulado.
Riesgos: el secreto del operador requiere protección local; loopback por sí
solo no constituye autorización; un fallo de limpieza podría exponer una
captura durante la vida del proceso.

#### Alternativa B — proceso de control local separado

Un proceso de captura independiente recibiría mensajes por un canal local
autenticado y entregaría una sola captura mediante un protocolo de consumo.
El backend no expondría una ruta pública de captura.

Ventajas: mayor separación entre API pública y control de prueba. Riesgos:
mayor complejidad operativa, gestión adicional del ciclo de vida y necesidad de
proteger el canal local y sus credenciales.

#### Alternativa C — endpoint HTTP administrativo en el backend

Un endpoint separado, exclusivo de `APP_ENV=manual`, recibiría capturas con una
credencial independiente. No se recomienda como primera opción porque aumenta
la superficie HTTP y puede confundirse con las rutas públicas de autenticación.

#### Recomendación preliminar

Seleccionar A para una primera prueba aislada, condicionada a:

- activación explícita y deshabilitada por defecto;
- rechazo en `development` ordinario, `test` y `production`;
- identidad efectiva `seguria_manual` comprobada antes de habilitarla;
- destinatarios sintéticos autorizados;
- acceso autenticado independiente del asegurado, no basado solo en loopback;
- almacenamiento exclusivamente en memoria, TTL, límite, consumo único y
  invalidación de capturas reemplazadas;
- bloqueo contra consumo concurrente y reutilización;
- respuestas sin caché y sin tokens en logs, archivos, URLs ni analítica;
- ninguna ruta pública de autenticación para recuperar capturas;
- conservación de `POST /api/auth/verify-email` como único consumidor real;
- pruebas unitarias de aislamiento, autorización, expiración y consumo;
- detención inmediata ante cualquier exposición accidental.

B.6 queda cerrada con observaciones. La etapa C no se inicia ni se implementa
en esta intervención y requiere autorización expresa.

## 26. Etapa C — captura segura de correo simulado en memoria

Se implementó una bandeja de correo exclusivamente en memoria para el entorno
manual. Su finalidad es recuperar, de forma autorizada, el enlace generado por
el flujo real de registro o reenvío sin activar Resend ni enviar correos.

La bandeja no persiste datos en PostgreSQL, disco, Redis ni servicios externos.
Se integra únicamente con el proveedor `disabled`/simulado existente y no
modifica `POST /api/auth/register`, `POST /api/auth/resend-verification` ni
`POST /api/auth/verify-email`. La captura nunca activa una cuenta ni consume el
token; el consumo posterior continúa realizándose mediante el endpoint real de
verificación.

### Arquitectura y archivos

- `backend/src/config/manual-runtime-context.js`: autorización en proceso del
  wrapper manual y marca de identidad PostgreSQL verificada.
- `backend/src/modules/notifications/manual-capture.service.js`: bandeja en
  memoria, TTL, capacidad, reemplazo, consumo atómico y limpieza.
- `backend/src/modules/notifications/manual-capture.routes.js`: ruta POST
  exclusiva del operador manual.
- `backend/src/modules/notifications/notifications.service.js`: integración
  con el proveedor deshabilitado/simulado.
- `backend/src/config/env.js`, `start-manual.js` e `index.js`: activación
  fail-closed, autorización del wrapper, identidad efectiva y limpieza al
  cerrar.
- `backend/tests/unit/manual-capture.service.test.js` y
  `backend/tests/unit/manual-capture.routes.test.js`: pruebas aisladas.

### Activación y aislamiento

La ruta solo se monta cuando `MANUAL_CAPTURE_ENABLED=true` y la configuración
supera simultáneamente estas condiciones:

- `APP_ENV=manual` y `NODE_ENV=development`.
- Wrapper `npm run manual` autorizado en el proceso.
- `HOST=127.0.0.1` y `PORT=3001`.
- `APP_PUBLIC_URL=http://127.0.0.1:5174`.
- `EMAIL_PROVIDER=disabled`.
- Identidad efectiva de PostgreSQL validada antes de habilitar HTTP.
- Credencial de operador con 43 caracteres base64url, equivalente a 32 bytes
  aleatorios mínimos.
- Destinatarios explícitos y exclusivamente bajo `@example.test`.
- TTL de captura no superior al TTL del token de verificación.

En cualquier otro entorno, la configuración se rechaza o la ruta no existe.
`development` ordinario, `test` y `production` no pueden activar la captura.

### Configuración de ejemplo

El archivo `backend/.env.manual.example` conserva la captura deshabilitada:

```text
MANUAL_CAPTURE_ENABLED=false
MANUAL_CAPTURE_OPERATOR_KEY=
MANUAL_CAPTURE_RECIPIENTS=valeria.solis@example.test
MANUAL_CAPTURE_TTL_MS=900000
MANUAL_CAPTURE_MAX_ITEMS=10
```

No se generó ni configuró una credencial real. Para una prueba posterior, la
responsable deberá generar localmente 32 bytes aleatorios, codificarlos en
base64url sin saltos de línea, introducirlos manualmente en el archivo local
ignorado y no mostrarlos en consola, historial, logs ni documentación. El valor
no se incorpora a Git ni al frontend.

### Contrato de recuperación

Ruta exclusiva del proceso manual:

```http
POST /__manual/capture/verification
Authorization: Bearer <credencial-base64url-de-43-caracteres>
Content-Type: application/json
```

Cuerpo:

```json
{
  "recipient": "valeria.solis@example.test"
}
```

Respuesta satisfactoria, HTTP 200:

```json
{
  "verificationUrl": "http://127.0.0.1:5174/verificar-correo#token=<token>"
}
```

El token se entrega únicamente en la respuesta autorizada y en el fragmento
del enlace; no se recibe por query string del endpoint de captura. La respuesta
incluye `Cache-Control: no-store`, `Pragma: no-cache` y `Expires: 0`.

Respuestas controladas:

| Situación                                         | Código | Respuesta                      |
| ------------------------------------------------- | -----: | ------------------------------ |
| Credencial ausente, inválida o formato incorrecto |    401 | `MANUAL_CAPTURE_UNAUTHORIZED`  |
| Origen cross-origin o socket no local             |    403 | `MANUAL_CAPTURE_FORBIDDEN`     |
| Captura deshabilitada, inexistente o expirada     |    404 | `MANUAL_CAPTURE_NOT_AVAILABLE` |
| Más de 10 solicitudes del operador en 15 minutos  |    429 | `MANUAL_CAPTURE_RATE_LIMITED`  |

La ruta no acepta GET, no se monta en el router público de autenticación, no
habilita CORS y no confía en `X-Forwarded-For`: autoriza el socket local real.
El límite es de 10 capturas, con TTL previsto de 15 minutos, reemplazo de la
captura anterior del mismo destinatario, consumo único y eliminación al cerrar
el proceso.

### Controles de seguridad

| Control                  | Implementación                                              |
| ------------------------ | ----------------------------------------------------------- |
| Activación explícita     | `MANUAL_CAPTURE_ENABLED=true` y validación fail-closed      |
| Wrapper autorizado       | Contexto de proceso establecido por `start-manual.js`       |
| Identidad efectiva       | Marca posterior a `current_database`, usuarios y marcador   |
| Credencial independiente | `Authorization: Bearer`, comparación constante              |
| Acceso local             | `req.socket.remoteAddress`, sin confiar en proxy headers    |
| Cross-origin             | Rechazo de cualquier encabezado `Origin`                    |
| Rate limiting            | 10 solicitudes por operador/socket cada 15 minutos          |
| Destinatarios            | Lista explícita bajo `@example.test`                        |
| Memoria                  | Sin disco, PostgreSQL, Redis ni proveedor externo           |
| Expiración               | TTL máximo 15 minutos y nunca superior al token             |
| Consumo                  | Eliminación antes de devolver el enlace                     |
| Concurrencia             | Operaciones síncronas sobre el proceso y reemplazo atómico  |
| Cierre                   | `clearCaptures()` durante apagado normal y forzado          |
| Secretos                 | Sin logs, respuestas de error, frontend ni URLs de consulta |

### Pruebas y validación local

Se añadieron pruebas aisladas para activación, identidad de contexto, credencial,
acceso local, cross-origin, no caché, destinatarios autorizados, capacidad,
expiración, reemplazo, consumo único, limpieza y compatibilidad con el
proveedor deshabilitado.

El comando ejecutado fue:

```text
npm run test:unit -- --coverage
```

Resultado: 30 suites y 223 pruebas aprobadas. Cobertura global:

- Statements: 88.27 %.
- Branches: 84.32 %.
- Functions: 85.26 %.
- Lines: 89.87 %.

Cobertura individual de los nuevos módulos:

- `manual-capture.service.js`: 93.44 % statements, 86.53 % branches,
  92.85 % functions y 100 % lines.
- `manual-capture.routes.js`: 92.10 % statements, 77.77 % branches,
  85.71 % functions y 94.28 % lines.
- `manual-runtime-context.js`: 100 % statements, branches, functions y lines.

También se ejecutaron las comprobaciones de formato y lint. No se ejecutaron
pruebas de integración contra PostgreSQL ni se inició ningún servidor.

### Procedimiento pendiente de configuración y prueba real

La configuración real requiere autorización separada. No se debe generar la
credencial en esta etapa ni registrar un usuario todavía. Una vez autorizada:

1. Generar localmente la credencial de 32 bytes y copiarla manualmente al
   archivo `.env.manual` ignorado, sin imprimirla.
2. Cambiar `MANUAL_CAPTURE_ENABLED=true` y conservar el destinatario sintético
   autorizado.
3. Iniciar exclusivamente con `npm run manual`.
4. Ejecutar el registro real con `valeria.solis@example.test` y obtener la
   respuesta genérica normal.
5. Recuperar una sola captura mediante el POST autenticado descrito arriba,
   sin guardar el enlace en historial, logs o evidencias.
6. Consumir el enlace mediante `POST /api/auth/verify-email` y validar la
   activación real de la cuenta.
7. Deshabilitar la captura y limpiar el proceso al finalizar.

La prueba debe detenerse inmediatamente ante cualquier token en logs, disco,
URL de consulta, respuesta pública, analítica, destinatario no sintético,
activación fuera de manual o intento de envío real.

La etapa C queda implementada estáticamente y validada mediante pruebas
unitarias. La habilitación y validación operativa permanecen pendientes de
autorización expresa. La etapa D no se inicia.

### Etapa C.1.2 — Orden de emisiones y recuperación concurrente

El flujo manual serializa por correo las operaciones de registro y reenvío. La cola FIFO comienza antes de la transacción que crea o rota el token y se mantiene hasta terminar la captura en memoria; ambos puntos de emisión usan el mismo bloqueo. Así, dos solicitudes concurrentes del mismo destinatario no pueden terminar guardando una entrega anterior después de una nueva. La cola solo se activa cuando el wrapper manual está autorizado, la identidad de base de datos ya fue comprobada y se cumplen las restricciones de host, puerto, entorno y proveedor deshabilitado. No requiere cambios de esquema.

Antes de devolver una captura, el backend vuelve a comprobar dentro de una transacción que el usuario sigue pendiente y que el hash del token pertenece a ese usuario, no fue usado ni invalidado y no ha expirado. La recuperación concurrente entrega la captura una sola vez; una sustitución ocurrida mientras la comprobación espera no elimina ni devuelve la captura nueva. Los fallos de la consulta conservan la captura para permitir reintento; un reinicio la pierde por diseño porque solo reside en memoria.

Las pruebas unitarias cubren orden FIFO, destinatarios independientes, autorización del contexto, recuperación duplicada concurrente, sustitución durante recuperación, fallo transaccional/reintento, expiración y pérdida al limpiar la memoria. La cola es válida para el único proceso manual autorizado por este wrapper; no coordina múltiples procesos ni emisores externos. Esa limitación no aplica al procedimiento manual, que debe ejecutarse en una sola instancia loopback. La validación funcional real sigue pendiente de autorización.

Al consumir una captura se conserva solo la huella SHA-256 del token en memoria hasta el vencimiento del token, para que una notificación duplicada no la restaure; la huella también desaparece al reiniciar. La recuperación y el siguiente reenvío se serializan en el proceso, pero un enlace recuperado válidamente puede quedar invalidado si se emite otro token antes de que se utilice, según la política normal de verificación.

### Etapa D.3.1 — Incidencia CORS en la demostración manual

La solicitud JSON del formulario envía `Origin: http://127.0.0.1:5174`. El callback CORS compara el origen con `CORS_ALLOWED_ORIGINS`, cuyo valor predeterminado solo incluye los orígenes de desarrollo del puerto 5173; por eso rechaza la solicitud antes de llegar a registro. Vite conserva `changeOrigin: false`, como corresponde.

La responsable aplicó en el archivo local ignorado `backend/.env.manual` el origen exclusivo `CORS_ALLOWED_ORIGINS=http://127.0.0.1:5174`, reinició el backend y reportó un preflight HTTP 204 con autorización exacta; después, el registro funcionó. Codex no repitió esa prueba operativa. No se cambiaron el proxy ni los valores predeterminados de otros entornos. El router `__manual/capture` continúa rechazando cualquier encabezado `Origin`; la credencial, el socket loopback y el rate limit son controles independientes.

## Etapa E.1 — Consolidación de la evidencia operativa (2026-12-03)

La siguiente evidencia fue proporcionada por la responsable y corresponde a sus comandos y a la demostración en navegador; Codex no se conectó a `seguria_manual` ni repitió la demostración.

- Entorno reportado: `seguria_manual`, `seguria_manual_app`, `seguria_manual_migrator`; seis migraciones y dos documentos sintéticos con dos versiones. Seeder manual aplicado y su idempotencia comprobada. Health, readiness y documentos respondieron HTTP 200; la responsable informa verificación de hashes SHA-256.
- CORS: el origen manual se configuró solo en el archivo local ignorado `backend/.env.manual` como `http://127.0.0.1:5174`; se reportan reinicio, preflight HTTP 204 y registro posterior satisfactorio. El ejemplo manual versionable declara ahora el mismo origen.
- Se reporta una primera cuenta sintética `valeria.solis@example.com`, `insured`, pendiente y sin `email_verified_at`, creada por error de dominio `.com`; se conservó deliberadamente. La cuenta `valeria.solis@example.test` se reporta `insured`, `active`, verificada el 2026-12-03 12:52:24.072-06.
- Totales informados: dos usuarios, uno activo y uno pendiente; cuatro decisiones legales; dos tokens emitidos, uno consumido. Las cuatro decisiones se vinculan a `manual-synthetic-1.0`: `terms_and_conditions/granted` y `privacy_notice/presented`. `presented` acredita presentación del aviso; no se registra como consentimiento opcional específico.
- Se reporta apagado ordenado del backend, detención del proceso Vite y liberación de los puertos 3001 y 5174. También se reportan `MANUAL_CAPTURE_ENABLED=false`, `MANUAL_CAPTURE_OPERATOR_KEY` vacío, Resend deshabilitado y CORS preservado en el archivo local. No puede afirmarse que no existan copias históricas de la credencial en OneDrive.

La salida HTTP completa de la segunda recuperación no fue conservada. Tampoco se acredita la matriz operativa completa de casos negativos, reenvíos, expiración, reutilización ni todas las resoluciones responsive. Resend real no fue probado; los documentos son sintéticos y no tienen validación jurídica. La tarea 1.4.6 permanece incompleta.

### Hallazgo de E.1 — Barrera previa a limpieza en pruebas de integración

`backend/tests/integration/registration.test.js` y `email-verification.test.js` eliminan fixtures desde `beforeEach`/`afterAll` mediante el usuario de aplicación. Aunque existe `tests/support/assert-test-database.js`, esas limpiezas no lo llaman. La comprobación de identidad efectiva del usuario migrador en `database.test.js` protege la preparación global de migraciones y seeders, pero no demuestra por sí sola la identidad de la conexión de aplicación que ejecuta los borrados. Por esta brecha no se ejecutaron pruebas de integración durante E.1. Antes de habilitarlas, cada limpieza destructiva debe comprobar `NODE_ENV=test`, `current_database()`, `current_user`, `session_user` y el marcador `seguria:test` en la misma conexión Sequelize que borrará los fixtures.

El frontend, las pruebas unitarias, lint, formato, TypeScript y build se validaron por separado; los resultados vigentes y la limitación de integración se consignan en el informe de E.1. No se declara completada la tarea 1.4.6 ni se autoriza publicación hasta cerrar y volver a revisar la barrera indicada.

#### Regresión E.1 ejecutada

E.1 ejecutó `npm run test:unit -- --coverage`: backend, 31 suites y 235 pruebas; cobertura statements 88.72 %, branches 84.95 %, functions 86.36 % y lines 90.37 %. Frontend, `npm run test:coverage`: 13 suites y 47 pruebas; cobertura statements 82.67 %, branches 80.22 %, functions 83.41 % y lines 84.69 %. Los conteos coinciden con la referencia histórica; los porcentajes son los resultados actuales.

En ambos paquetes pasaron ESLint y Prettier; en frontend también pasaron TypeScript y build. `git diff --check` pasó. No se ejecutó integración: R19 sigue abierto porque las limpiezas de fixtures no comprueban la identidad efectiva de la conexión de aplicación antes de borrar.

### E.1.1.d — Barrera de aislamiento R19

Las limpiezas de fixtures de `registration.test.js` y `email-verification.test.js` se ejecutan mediante `withTestDatabase(sequelize, cleanup)`. El helper exige `NODE_ENV=test` antes de abrir la transacción y, dentro de ella, consulta la identidad efectiva de PostgreSQL: base `seguria_test`, `current_user` y `session_user` iguales a `seguria_test_app`, y marcador `seguria:test`. Cada `destroy()` recibe explícitamente esa misma transacción; cada limpieza nueva vuelve a validar la identidad.

Se corrigió el manejo de la respuesta de `sequelize.query`: su estructura se valida antes de extraer filas, por lo que respuestas no iterables, vacías, incompletas o ambiguas se rechazan de forma controlada. Las pruebas focalizadas incluyen respuesta no iterable y callback inválido; los entornos distintos de `test` se rechazan antes de iniciar una transacción. Los hooks `afterAll` intentan cerrar Sequelize aunque falle la limpieza y conservan el error primario; el error de cierre se adjunta si el primario es un `Error` extensible. No hay pruebas dinámicas de las cuatro combinaciones de éxito/fallo de limpieza y cierre.

La regresión unitaria ejecutada fue `npm run test:unit -- --coverage`: 32 suites y 267 pruebas aprobadas, cero fallidas, código 0. Cobertura global: statements 88.81 %, branches 85.27 %, functions 86.63 % y lines 90.58 %. `assert-test-database.js`: statements 92.30 %, branches 92.30 %, functions 100 % y lines 100 %. ESLint, Prettier check y `git diff --check` se reportaron aprobados en el bloque B; esos resultados no se repitieron en esta ejecución.

Los mocks acreditan orden, argumentos, identidad referencial de transacción, propagación de errores y commit/rollback simulados; no prueban comportamiento real de PostgreSQL. No se accedió a la base ni se ejecutaron pruebas de integración. Sigue pendiente validación operativa en `seguria_test`, revisión dinámica de errores secundarios de cierre y auditoría independiente. R19 permanece abierto.

### E.1.2–E.1.3 — Validación operativa y cierre acotado de R19

Evidencia operativa aportada por la responsable del proyecto, obtenida mediante ejecución local controlada el 3 de diciembre de 2026 (no repetida por Codex): escenarios A/B/C satisfactorios en `seguria_test`; identidad `seguria_test_app`, marcador `seguria:test`; conexión física compartida; rechazo de `NODE_ENV` incompatible; rollback real de una organización sintética; cero residuo y seis conteos iguales. Se reportan 3/3 suites de integración y 18/18 pruebas aprobadas, código 0, seguidas de verificación `READ ONLY` con conteos base conservados.

La regresión unitaria independiente reportada fue 32 suites/267 pruebas; cobertura backend statements 88.81 %, branches 85.27 %, functions 86.63 %, lines 90.58 %. Frontend: 13 suites/47 pruebas, cobertura de líneas 84.69 %. Son ejecuciones independientes; el total acumulado informado es 48 suites/332 pruebas, no una sola ejecución.

R19 queda mitigado y verificado dentro del alcance de los hooks destructivos revisados. Límites: observación puntual de concurrencia, conteos no equivalen a comparación exhaustiva, prueba de identidad incompatible simulada, combinaciones de error de cierre sin pruebas dinámicas exhaustivas, salida C con superposición visual y reporte de integración sin desglose de migraciones/seeders. No implica producción ni datos reales. La tarea 1.4.6 sigue pendiente.
