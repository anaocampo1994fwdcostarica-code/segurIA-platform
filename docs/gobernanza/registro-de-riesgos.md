# Registro de riesgos

## Riesgo de registro público

- **R37:** enumeración o abuso del registro público. Mitigación parcial:
  respuesta `202` genérica para solicitudes válidas, restricción única de correo,
  validación estricta y máximo de cinco intentos por IP cada quince minutos. La
  equivalencia temporal es razonable, no absoluta.

- **R38:** fallo entre commit de cuenta y entrega de correo. Mitigación parcial:
  el envío ocurre después del commit, la cuenta permanece pendiente y existe
  reenvío seguro; no hay outbox ni cola persistente autorizada.
- **R39:** rate limiting en memoria insuficiente en múltiples instancias.
  Estado abierto; requeriría almacenamiento coordinado como Redis, fuera del
  alcance actual.

## Riesgos de la prueba controlada de Resend

- **R40:** el lÃ­mite por cuenta depende de `created_at` y no distingue el token
  inicial de un reenvÃ­o. MitigaciÃ³n: cinco emisiones totales en 24 horas,
  cooldown de 60 segundos bajo bloqueo transaccional y conservaciÃ³n del token
  vigente. Estado mitigado parcialmente.
- **R41:** la infraestructura manual comparte base o credenciales con desarrollo/pruebas. Mitigación: base y roles dedicados, carga estricta de `.env.manual`, guardas de base/usuario e identidad efectiva antes de atender HTTP; evidencia operativa de la responsable. Permanece limitada a una instancia local y `EMAIL_PROVIDER=disabled`. Estado mitigado parcialmente.
- **R42:** el seguimiento de aperturas/clics depende de configuraciÃ³n del
  proveedor y no se verifica desde el adaptador. MitigaciÃ³n: confirmarlo
  manualmente en Resend antes de cualquier prueba real. Estado abierto.

## Riesgos trasladados a fase 9

- **R43:** Resend reescribe enlaces con el remitente de pruebas y conserva el
  fragmento dentro de la URL de tracking. No se enviarÃ¡n tokens vÃ¡lidos con
  `onboarding@resend.dev`; requiere dominio propio, tracking controlado y prueba
  inocua. Estado abierto.
- **R44:** open tracking no confirmado para la cuenta y remitente de pruebas.
  MitigaciÃ³n: confirmaciÃ³n en panel, configuraciÃ³n de dominio y validaciÃ³n
  contractual antes del despliegue. Estado abierto.
- **R45:** el entorno manual no es un sandbox distribuido. Mitigación: `seguria_manual`, usuarios separados, loopback y proveedor deshabilitado para la demostración; se serializa la captura en una única instancia. La coordinación multiinstancia y correo real siguen fuera de alcance. Estado mitigado para validación local.
- **R46:** una configuración manual podría apuntar a una base o usuario equivocado. El servidor y los wrappers autorizados verifican nombres e identidad efectiva con el marcador `seguria:manual`; se reportan seis migraciones aplicadas. La invocación directa de Sequelize CLI aún requiere revisar la barrera efectiva (R48). Estado mitigado parcialmente.
- **R47:** recuperar un enlace simulado podría exponer el token. Mitigación: captura en memoria, ruta POST local autenticada, `no-store`, revalidación transaccional, consumo único y huella SHA-256 temporal para duplicados. Persiste exposición breve inherente a abrir el fragmento en el navegador y el límite de una instancia. Estado mitigado parcialmente.
- **R48:** un operador podría invocar Sequelize CLI directamente y omitir el
  preflight manual. Mitigación: scripts npm con wrapper de argumentos fijos;
  la guardia no sustituye controles del sistema operativo. Estado mitigado
  parcialmente.
- **R49:** OneDrive o un usuario local con acceso al perfil podría leer ambos
  archivos de credenciales. Mitigación: archivos ignorados, credenciales
  separadas y advertencia explícita; no constituye aislamiento del sistema
  operativo. Estado abierto.
- **R50:** `CREATE ON DATABASE` permite al migrador crear esquemas y ciertos
  objetos de confianza. Mitigación: rol sin privilegios administrativos y base
  exclusiva; revisión posterior de permisos. Estado mitigado parcialmente.

## Seguimiento correctivo de la tarea 0.7

- **R16:** se mantiene en monitoreo. La auditoría npm actual no pudo consultar el registry; no se confirma ni se descarta el antecedente histórico sin una auditoría ejecutada correctamente.
- **R17:** se mantiene en monitoreo. Las vulnerabilidades de herramientas de desarrollo tampoco pudieron verificarse con npm audit en este entorno.
- **R18:** se mantiene mitigado parcialmente. La separación de archivos no aísla credenciales frente al mismo usuario de Windows y OneDrive puede sincronizar archivos privados.
- **R19:** permanece abierto. E.1 no ejecutó integración porque `registration.test.js` y `email-verification.test.js` limpian fixtures sin comprobar identidad efectiva en la misma conexión de aplicación.
- **R20:** se mantiene mitigado. TypeScript está fijado mediante lockfile y las verificaciones de typecheck/build pasan.
- **R21:** abierto. No se investigaron ni modificaron privilegios `PUBLIC` de otras bases de la instancia compartida.
- **R22:** abierto en monitoreo. Babel 7 y ESLint 9 pasan las verificaciones actuales, pero requieren mantenimiento al actualizar Jest, React o TypeScript.

La falta de conectividad al endpoint de advisories de npm queda registrada como
limitación pendiente; no se declara mitigada ninguna vulnerabilidad con base en
resultados no obtenidos.

## Riesgos incorporados en la consolidación documental

| #   | Riesgo                                                                                       | Probabilidad | Impacto | Mitigación                                                                                                                                                                                                                                                                                 | Estado                |
| --- | -------------------------------------------------------------------------------------------- | -----------: | ------: | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | --------------------- |
| R23 | Tratar datos sensibles sin validación jurídica y consentimiento aplicable                    |        Media | Crítico | Solo datos sintéticos; documentos preliminares; validación jurídica antes de datos reales                                                                                                                                                                                                  | Abierto               |
| R24 | Evidencia insuficiente de consentimiento, revocación o solicitudes de derechos               |        Media |    Alto | Centro de Privacidad inicial, consentimientos append-only y `privacy_requests` con estados (tarea 1.7); falta validación jurídica de plazos                                                                                                                                                | Mitigado parcialmente |
| R25 | Transferencia internacional o uso de IA sin condiciones verificables                         |        Media |    Alto | Revisar proveedor, contrato, minimización y controles técnicos antes de habilitarlo                                                                                                                                                                                                        | Abierto               |
| R26 | Conservación o eliminación incompatible con la finalidad                                     |        Media |    Alto | Definir plazos y eliminación verificable con validación jurídica                                                                                                                                                                                                                           | Abierto               |
| R27 | Tratamiento de datos de terceros o menores sin evaluación específica                         |         Baja | Crítico | Revisión jurídica y controles de alcance antes de admitirlos                                                                                                                                                                                                                               | Abierto               |
| R28 | Exposición de documentos privados por autorización insuficiente                              |         Baja | Crítico | `AccessContext` y matriz automatizada de aislamiento (1.8), incluida denegación por defecto, IDOR y separación de roles; evidencia `docs/auditoria/calidad/2026-12-07-tarea-1-8-aislamiento.md`. No cubre módulos privados aún no implementados ni sustituye validación autenticada manual | Mitigado parcialmente |
| R29 | Pérdida de trazabilidad entre fuentes, decisiones y agentes                                  |        Media |   Medio | ADR, inventarios, auditorías con procedencia y continuidad Claude Code/Codex                                                                                                                                                                                                               | Abierto               |
| R30 | Referencias de acciones no fijadas por SHA completo                                          |         Baja |   Medio | SHA completos fijados y ejecución remota #8 informada como exitosa; conservar seguimiento ante futuras actualizaciones                                                                                                                                                                     | Mitigado              |
| R31 | Preparación de PostgreSQL CI divergente de las guardas locales                               |         Baja |    Alto | Reutilizar configuración, marcador, roles mínimos y pruebas de identidad                                                                                                                                                                                                                   | Abierto               |
| R32 | Mantenimiento limitado de `swagger-ui-express` y dependencia transitiva de `swagger-ui-dist` |        Media |   Medio | Mantener versión exacta, revisar avisos y actualizar solo con validación                                                                                                                                                                                                                   | Abierto               |
| R33 | Telemetría de instalación de Scarf activada accidentalmente                                  |         Baja |   Medio | `scarfSettings.enabled=false`, `SCARF_ANALYTICS=false` y revisión del lockfile                                                                                                                                                                                                             | Mitigado              |
| R34 | Exposición accidental de documentación técnica                                               |         Baja |    Alto | Habilitar solo en desarrollo/pruebas; producción deshabilitada por defecto y pruebas de regresión                                                                                                                                                                                          | Mitigado parcialmente |
| R35 | Integración futura de Swagger UI con CSP/Helmet no implementados                             |        Media |   Medio | No afirmar controles inexistentes; revisar seguridad perimetral antes de staging                                                                                                                                                                                                           | Abierto               |

> Responsable del proyecto y del seguimiento de riesgos: **Ana María Ocampo Esquivel** · FWD Costa Rica · 2026

| #                                                                                                                                                          | Riesgo                                                                                                                                                                        | Probabilidad | Impacto | Mitigación                                                                                                                                                                                                                                                   | Responsable               | Estado                |
| ---------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------ | ------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | ------------------------- | --------------------- |
| R01                                                                                                                                                        | La IA inventa coberturas o exclusiones                                                                                                                                        | Media        | Alto    | Citas obligatorias, validación de citas (existencia, autorización, versión, correspondencia), respuesta de información insuficiente, avisos en la interfaz. Estas medidas reducen pero no eliminan el riesgo                                                 | Ana María Ocampo Esquivel | Abierto               |
| R02                                                                                                                                                        | Fuga de datos entre organizaciones                                                                                                                                            | Baja         | Crítico | `AccessContext` obligatorio, filtros en consultas, `404` para lo ajeno, pruebas de aislamiento en CI                                                                                                                                                         | Ana María Ocampo Esquivel | Abierto               |
| R03                                                                                                                                                        | Gestor o administrador accede a documentos privados                                                                                                                           | Baja         | Crítico | Tres clasificaciones con CHECK, ningún endpoint administrativo de contenido privado, pruebas de integración                                                                                                                                                  | Ana María Ocampo Esquivel | Abierto               |
| R04                                                                                                                                                        | Transferencia de datos personales a DeepSeek fuera de Costa Rica                                                                                                              | Media        | Alto    | Solo datos sintéticos; minimización; consentimiento; revisión de términos antes de datos reales                                                                                                                                                              | Ana María Ocampo Esquivel | Abierto               |
| R05                                                                                                                                                        | Mala extracción de PDF                                                                                                                                                        | Media        | Medio   | Estado `needs_review`, confirmación del usuario, correcciones como datos derivados                                                                                                                                                                           | Ana María Ocampo Esquivel | Abierto               |
| R06                                                                                                                                                        | PDF escaneado sin texto                                                                                                                                                       | Media        | Bajo    | Aviso claro al usuario; OCR fuera del alcance inicial                                                                                                                                                                                                        | Ana María Ocampo Esquivel | Abierto               |
| R07                                                                                                                                                        | Correos duplicados entre Express y n8n                                                                                                                                        | Media        | Medio   | Backend como único emisor; `dedupe_key` único                                                                                                                                                                                                                | Ana María Ocampo Esquivel | Abierto               |
| R08                                                                                                                                                        | Eliminación incompleta de archivos externos                                                                                                                                   | Media        | Alto    | Procedimiento en dos fases, idempotente y reanudable                                                                                                                                                                                                         | Ana María Ocampo Esquivel | Abierto               |
| R09                                                                                                                                                        | Números de emergencia desactualizados                                                                                                                                         | Baja         | Alto    | Solo números verificados con fuente y fecha; 911 primero en CR                                                                                                                                                                                               | Ana María Ocampo Esquivel | Abierto               |
| R10                                                                                                                                                        | Filtración de secretos (API keys, JWT)                                                                                                                                        | Baja         | Alto    | `.env` ignorado, `.env.example` sin valores, secretos fuera de `platform_settings`, rotación                                                                                                                                                                 | Ana María Ocampo Esquivel | Abierto               |
| R11                                                                                                                                                        | Costo o indisponibilidad de DeepSeek                                                                                                                                          | Media        | Medio   | Rate limit y cuota diaria atómica por usuario, presupuesto global con reserva previa (ADR 0024), topes de entrada y salida, un reintento, registro por intento y errores diferenciados. No es un tope contractual del proveedor                              | Ana María Ocampo Esquivel | Mitigado parcialmente |
| R12                                                                                                                                                        | Plazo insuficiente para los 16 módulos                                                                                                                                        | Alta         | Alto    | Trabajo por bloques demostrables, estados honestos (implementado, parcial, pendiente) sin sacrificar seguridad                                                                                                                                               | Ana María Ocampo Esquivel | Abierto               |
| R13                                                                                                                                                        | Cronograma desalineado con los entregables oficiales                                                                                                                          | Media        | Alto    | Incorporar el plan de producción y el documento del proyecto final al repositorio y revalidar el plan                                                                                                                                                        | Ana María Ocampo Esquivel | Abierto               |
| R14                                                                                                                                                        | Diferencias entre el diseño implementado y la identidad visual aprobada                                                                                                       | Media        | Medio   | Incorporar libro de marca y mockups antes de construir la interfaz                                                                                                                                                                                           | Ana María Ocampo Esquivel | Abierto               |
| R15                                                                                                                                                        | Rendimiento de bcrypt con factor 12                                                                                                                                           | Baja         | Bajo    | Medir el tiempo de hash; ajustar si fuera necesario mediante un ADR                                                                                                                                                                                          | Ana María Ocampo Esquivel | Abierto               |
| R16                                                                                                                                                        | Vulnerabilidad moderada en `uuid` 8.3.2 (GHSA-w5hq-g745-h8pq), transitiva de `sequelize` (producción)                                                                         | Baja         | Bajo    | Solo afecta v3/v5/v6 con parámetro `buf`; Sequelize usa `uuidv1()` y `uuidv4()` sin `buf` y los UUID de SegurIA los genera PostgreSQL. No se aplica `audit fix --force` (instalaría Sequelize 3). Revisar al publicarse una versión de Sequelize 6 corregida | Ana María Ocampo Esquivel | Aceptado (monitoreo)  |
| R17                                                                                                                                                        | Vulnerabilidades moderadas en `glob`, `minimatch`, `editorconfig`, `js-beautify` (GHSA-3g3m-2fjr-6pw4, GHSA-g3hv-75wg-m249), transitivas de `sequelize-cli` (solo desarrollo) | Baja         | Bajo    | Herramienta local que no se despliega ni procesa entradas de usuarios; `js-beautify` solo se usa al generar plantillas, no al migrar. No se aplica `audit fix --force` (bajaría sequelize-cli a 6.6.2)                                                       | Ana María Ocampo Esquivel | Aceptado (monitoreo)  |
| R19                                                                                                                                                        | Pruebas de integración que alteren datos fuera de `seguria_test`                                                                                                              | Alta         | Alto    | Migrador verifica identidad efectiva antes de migrar/sembrar; hallazgo E.1: las limpiezas con usuario app no llaman el helper de identidad, por lo que la suite de integración queda bloqueada hasta corregir y probar esa guarda                            | Ana María Ocampo Esquivel | Abierto               |
| R20                                                                                                                                                        | Actualización accidental a TypeScript 7 o 6.1 rompe ESLint                                                                                                                    | Baja         | Medio   | Versión fijada con `~6.0.3` y `package-lock.json` versionado (ADR 0015)                                                                                                                                                                                      | Ana María Ocampo Esquivel | Mitigado              |
| R18                                                                                                                                                        | Credencial del migrador legible en el equipo local                                                                                                                            | Media        | Medio   | Separada en `.env.migrations`; el servidor se niega a arrancar si la recibe (ADR 0014). No es aislamiento del sistema operativo; en staging/producción, solo en la plataforma de despliegue                                                                  | Ana María Ocampo Esquivel | Mitigado parcialmente |
| \n+## R36 — validaciÃ³n visual integral pendiente                                                                                                          |
| \n+La revisiÃ³n manual de la landing y de la nueva pÃ¡gina empresarial en los viewports definidos permanece pendiente antes de una publicaciÃ³n comercial. |

### Actualización E.1.1.d — R19 abierto

La limpieza de fixtures en las suites de registro y verificación ahora requiere `withTestDatabase`: comprobación de `NODE_ENV=test` e identidad efectiva `seguria_test`/`seguria_test_app`/marcador `seguria:test` dentro de la misma transacción que reciben los `destroy()`. Se corrigió la validación estructural de respuestas no iterables y se añadieron pruebas de callback inválido. La regresión unitaria ejecutada pasó 32 suites y 267 pruebas (código 0); cobertura: statements 88.81 %, branches 85.27 %, functions 86.63 %, lines 90.58 %. Cobertura del helper: 92.30 %, 92.30 %, 100 %, 100 %, respectivamente.

Los resultados de rollback/commit provienen de mocks y no acreditan transacciones reales. La revisión de los hooks `afterAll` fue estática; no se probaron dinámicamente las cuatro combinaciones de éxito y fallo de limpieza/cierre. Cuando el error primario no sea un `Error` extensible, el error secundario de cierre puede no conservarse. No se ejecutó integración ni se accedió a PostgreSQL; queda pendiente validar en `seguria_test` y realizar auditoría independiente. Estado R19: abierto, mitigación pendiente de validación operativa.

### E.1.3 — Cierre acotado de R19 (2026-12-03)

Evidencia operativa aportada por la responsable del proyecto, obtenida mediante ejecución local controlada el 3 de diciembre de 2026: prevalidación PostgreSQL y 54/54 permisos; escenarios A, B y C; rollback real; identidad `seguria_test`/`seguria_test_app` y marcador `seguria:test`; PID compartido por transacción; cero sesiones concurrentes observadas; cero filas sintéticas residuales y seis conteos iguales. Se reportan además 32 suites/267 pruebas unitarias y 3 suites/18 pruebas de integración aprobadas. Estos resultados no fueron repetidos por Codex en E.1.3.

R19 se considera mitigado y verificado únicamente para los hooks destructivos de las suites de integración existentes. La consulta de concurrencia es puntual; conteos iguales no prueban contenido exhaustivamente; identidad incompatible fue simulada; no hay validación dinámica exhaustiva de las cuatro rutas de cierre; la salida del escenario C tuvo superposición visual y globalSetup no individualizó migraciones/seeders. Esto no autoriza datos reales ni producción. La tarea 1.4.6 continúa pendiente.

## Riesgos de autenticación (tarea 1.5, bloque A)

- **R51:** la rotación estricta de refresh tokens revoca la sesión si dos pestañas
  renuevan a la vez. Mitigación prevista: una renovación en vuelo por pestaña y
  coordinación con `navigator.locks` (bloque C). El backend falla de forma segura
  (cierra la sesión) y no depende del navegador. Estado abierto hasta el bloque C.
- **R52:** la lista local de contraseñas comunes es corta (65 entradas) porque, con
  el mínimo de 15 caracteres y el filtrado de datos personales, pocas entradas
  publicadas sobreviven; se complementa con el rechazo de bloques repetidos. No
  equivale a consultar un corpus completo de filtraciones. Estado aceptado para el
  alcance académico.

## Riesgos de autenticación (tarea 1.5, bloque B)

- **R51 (actualizado):** comprobado con pruebas de integración: dos renovaciones
  simultáneas con la misma cookie dejan una respuesta 200 y otra 401 y la sesión queda
  revocada (`reuse`); nunca hay dos refresh tokens vigentes. Sigue abierto hasta que el
  bloque C implemente la renovación única y la coordinación entre pestañas.
- **R53:** los limitadores de login, refresh, CSRF, logout y recuperación usan memoria
  del proceso: se reinician con el servidor y no se comparten entre instancias. Válido
  para la única instancia de la fase académica; varias réplicas requieren un almacén
  compartido. No bloquean cuentas de forma permanente. Estado aceptado.
- **R54:** el tiempo de respuesta de `forgot-password` no es perfectamente uniforme: una
  cuenta elegible añade una inserción en la base. El correo se envía en segundo plano y
  la diferencia es de milisegundos frente a la latencia de red. Estado aceptado.
- **R55:** cada solicitud de recuperación invalida el enlace anterior (decisión del ADR:
  un solo token utilizable). Un tercero que conozca el correo puede invalidar el enlace
  de la víctima y agotar las 5 emisiones diarias. No obtiene acceso a la cuenta; la
  víctima puede reintentar al día siguiente. Mitigación futura: no invalidar un token
  vigente reciente o contar la cuota por emisiones solicitadas desde sesión. Estado aceptado.

## Riesgos de autenticación (tarea 1.5, bloque C)

- **R51 (actualizado, parcialmente mitigado):** el frontend implementa renovación única por
  pestaña (single-flight), exclusión entre pestañas con `navigator.locks` que abarca CSRF y
  refresh, ausencia de renovación automática sin Web Locks, y suspensión sin reintentos ante
  una renovación incierta. **Verificado solo con pruebas automatizadas con simulaciones**
  (Web Locks y canal falsos); **no se ha probado con varias pestañas de un navegador real**
  (bloque D). Sigue abierto: una renovación legítima duplicada fuera de estas defensas
  revoca la sesión (rotación estricta del backend).
- **R56:** si el cierre de sesión remoto no puede confirmarse (503/red), la pestaña oculta lo
  privado y avisa, pero la cookie puede seguir vigente; tras recargar, una ruta privada
  restauraría la sesión. Se ofrece reintentar el cierre desde la pantalla de inicio de sesión.
- **R57:** los navegadores sin Web Locks no recuperan la sesión tras recargar: se exige iniciar
  sesión de nuevo. Es una limitación aceptada frente a una exclusión mutua simulada.

- **R51 (bloque D, sigue parcialmente mitigado):** validados en navegador real el cierre de sesión propagado y la restauración tras F5 con dos pestañas, pero **no** renovaciones simultáneas con pestañas reales. No puede declararse mitigado por completo hasta ejecutar esa prueba con una sesión de prueba.
- **R56 y R57:** sin cambios; no se ejercitaron en el entorno manual.

## Riesgos de accesibilidad (tarea 1.3.1)

**Cierre documental 2026-12-06:** implementación aprobada visualmente por la responsable. La validación alcanzó 22 suites y 201 pruebas, con cobertura frontend de 92,71 % statements, 87,21 % branches, 91,54 % functions y 94,68 % lines. Se mantienen las limitaciones de R58 y R59: no hay validación con NVDA/VoiceOver ni dispositivos reales, ni evaluación con personas usuarias con daltonismo; las paletas son adaptaciones, no corrección ni simulación clínica. El widget se limita a páginas públicas y no se declara conformidad integral WCAG AA.

- **R58 (abierto, bajo):** la lectura en voz alta depende de las voces locales del dispositivo y de errores
  conocidos de los navegadores (cortes en textos largos); es una ayuda y no sustituye a un lector de pantalla.
  Mitigación: texto troceado, solo voces locales, controles deshabilitados sin soporte y aviso en la interfaz.
- **R59 (abierto, bajo):** las adaptaciones de color no corrigen la visión ni se validaron con personas
  usuarias; comunicarlas como adaptación de paleta, no como cumplimiento. El cumplimiento WCAG 2.2 AA no está
  certificado y solo se comprobó en la landing; extender el widget a auth/áreas privadas exige adaptar su CSS.

## Riesgos de infraestructura remota de demostración (tarea 2.0.2, ADR 0020)

- **R60 (abierto, medio):** el plan Free de Supabase pausa el proyecto por inactividad y no ofrece copias
  descargables ni PITR. Mitigación: base desechable con datos exclusivamente sintéticos y migraciones reproducibles.
- **R61 (abierto, medio):** la conexión directa es solo IPv6 y Render no garantiza IPv6 saliente; se usa el
  session pooler. El certificado del pooler se validó frente a la CA descargada con `servername` = host del pooler
  (TLS `verify-full`, 2026-12-04).
- **R62 (abierto, medio):** Render Free no tiene IP de salida fija; no hay restricción de red por IP. Defensa:
  TLS `verify-full`, credenciales CSPRNG (política de alta entropía validada al cargar: 32+ caracteres
  Base64URL, app ≠ migrador), roles `NOSUPERUSER NOBYPASSRLS` y Data API deshabilitada.
- **R63 (cerrado 2026-12-04):** Supavisor aplicó `search_path` por rol y las nueve tablas quedaron en `seguria`
  (ninguna en `public`). Se mantienen `verify-demo-supabase.sql` y la verificación de identidad en runner y arranque.
- **R64 (abierto, medio):** no está verificado que los rewrites Vercel → Render preserven cookies, `Origin` y
  CSRF de mismo origen; no se debilitarán SameSite/CORS/CSRF para compensar.
- **R65 (abierto, bajo):** `TRUST_PROXY=false` en demo puede registrar la IP del proxy en el rate limit hasta
  fijar los saltos reales; el valor `true` (cualquier mayúscula/espacio) se rechaza en **todos** los entornos.

- **R66 (abierto, medio):** el runner demo depende de un contrato interno de `sequelize-cli` 6.6.5 / Umzug 2.3.0 /
  Sequelize 6.37.8 (`getMigrator` llama a `sequelize.createSchema`), neutralizado por `demo-migration-preload.js`
  (lista blanca `seguria_meta`, solo lectura). Una actualización puede romperlo en silencio. Mitigación:
  versiones directas fijadas exactas y pruebas que ejecutan el CLI real con un `pg` simulado
  (`demo-migration-contract.test.js`); cualquier actualización exige revalidar el contrato.
- **R67 (abierto, bajo):** tras `ALTER ROLE ... PASSWORD` el pooler rechazó el login durante un lapso breve.
  **Hipótesis, no causa confirmada:** posible caché de autenticación del pooler. Mitigación: reintento acotado
  (máx. 5 intentos, 15-30 s) en `verificar-roles.js`.
- **R68 (aceptado, bajo):** el rol de aplicación conserva `USAGE` residual sobre `public` (sin `CREATE` y sin
  tablas de SegurIA); es un permiso gestionado por Supabase que no se modifica.
- **R69 (abierto, bajo):** `migrate:undo` remoto no se ha ejecutado; su protección (`--confirm=<ref>`) solo está
  probada con pruebas unitarias. Validarlo antes de depender de él.

## Riesgos de roles y organizaciones (tarea 1.6)

- **R70 (abierto, medio):** la regla "solo un `insurer_manager` tiene membresía" la aplica el service
  dentro de una transacción con bloqueo de fila, no un trigger (el rol de aplicación no recibe
  `EXECUTE` sobre funciones en demo). Una escritura directa en la base podría romperla.
  Mitigación: única vía de escritura por API de administración y pruebas de integración; las rutas
  institucionales exigen además rol `insurer_manager` leído de la base.
- **R71 (abierto, bajo):** el acceso de `platform_admin` solo puede concederse fuera de la API
  (operación administrativa en base de datos). Falta documentar ese procedimiento operativo antes
  del despliegue.
- **R72 (abierto, bajo):** cada petición de un gestor añade una consulta para resolver su organización
  vigente. Coste aceptable en el alcance académico; revisar si crece el volumen.
- **R73 (abierto, bajo):** la migración del directorio sigue pendiente en Supabase demo y solo debe aplicarse si el despliegue de ese incremento se autoriza. No se requiere para la operación local; nunca ejecutar contra Supabase sin autorización específica.

### Actualización fase 2 — M02/M09 (2026-12-07)

- **R73 actualizado:** las migraciones de organización de la tarea 1.6 y las dos nuevas migraciones M02/M09 constan aplicadas en desarrollo local y manual. Supabase demo no se modificó en esta tarea; cualquier diferencia de su esquema debe verificarse por separado antes de un despliegue que requiera estas tablas.
- **R74 (abierto, alto):** los PDF se almacenan localmente y no hay persistencia compartida, copia de respaldo ni alta disponibilidad. La carga está deshabilitada en demo/producción; no habilitarla hasta desplegar y probar un adaptador privado duradero, retención y recuperación.
- **R75 (abierto, alto):** la pérdida, exposición o rotación descoordinada de las claves de cifrado/HMAC puede exponer o volver irrecuperables números de póliza y romper la detección de duplicados. Mantener las claves fuera de Git; definir respaldo, acceso y rotación antes de producción.
- **R76 (abierto, medio):** PDF.js extrae texto de PDF sintéticos y convencionales, pero no se usa OCR ni se acredita una revisión antimalware/sanitización. Archivos sin texto quedan en revisión y no pueden publicarse como condiciones ni confirmarse como versión.
- **R77 (abierto, medio):** la extracción y descarga consumen memoria proporcional al documento; existen límites de 15 MiB, 200 páginas y 1 000 000 de caracteres. Revisar límites, concurrencia y limpieza de archivos temporales antes de habilitar cargas con volumen real.

### Actualización fases 3 y 4 — IA (2026-12-07)

- **R25 (sigue abierto, alto):** el adaptador DeepSeek está implementado pero deshabilitado por defecto y bloqueado en demo/producción. Sin términos, retención ni transferencia verificados no se usan datos reales ni se ha llamado al proveedor.
- **R78 (abierto, alto):** la cita literal reduce invenciones pero no acredita que la interpretación sea correcta ni completa. Mitigación: confirmación humana, citas visibles, abstención y avisos; falta evaluación con el modelo real.
- **R79 (abierto, medio):** la redacción por patrones no elimina nombres ni otros identificadores libres. Solo documentos sintéticos.
- **R80 (abierto, medio):** la protección ante prompt injection (datos delimitados, sin herramientas, contrato estricto, citas verificadas) no es completa; un documento hostil puede degradar el resultado.
- **R81 (abierto, medio):** perder `POLICY_NUMBER_ENCRYPTION_KEY` deja ilegibles resultados y conversaciones (clave derivada).
- **R82 (abierto, bajo):** límites de frecuencia y concurrencia en memoria del proceso; no sirven para varias instancias. La cuota diaria puede excederse levemente con peticiones simultáneas.
- **R83 actualizado (abierto, medio):** la exportación v2 incluye pólizas/cláusulas propias, metadatos de documentos, reclamos, finanzas, interacciones y conversaciones. No existe retención automática; validar plazos y borrado con asesoría jurídica antes de datos reales.
- **R84 (abierto, medio):** los plazos de reembolso se registran y muestran, pero aún no generan recordatorios automáticos ni sincronización n8n. La persona titular debe vigilar las fechas hasta implementar y validar las notificaciones.
- **R85 (abierto, alto):** ClaimAssistant y FinancialInsights usan el simulador validado; no se evaluaron con un proveedor real ni con datos reales. Mantenerlos identificados como simulados y no habilitar transmisión externa antes de revisar consentimiento, contratos y evaluación.
- **R86 (abierto, medio):** los movimientos son registros manuales del usuario y no estados de cuenta conciliados. Evitar presentarlos como contabilidad certificada o como estado oficial de la aseguradora.

### Actualización IA real (2026-12-07, ADR 0024)

- R01: validado con DeepSeek real y datos sintéticos, incluida una instrucción maliciosa dentro de un PDF que no se obedeció. Una muestra pequeña no elimina el riesgo. Abierto.
- R04 y R25: la API ya recibió datos, solo sintéticos. Sigue **pendiente** la validación jurídica y contractual de DeepSeek (conservación, entrenamiento, transferencia internacional). Abierto; no se admiten datos reales.
- Nuevo, precios fijos en código: si el proveedor cambia tarifas, la estimación puede quedar corta. Revisar antes de ampliar el presupuesto. Abierto.
- Nuevo, respuestas fuera de esquema o truncadas: se observaron en real; se reintenta una vez y, si persiste, se informa sin mostrar contenido. Mitigado parcialmente.

### Actualización fases 7 y 8 (2026-12-07)

- **R73 actualizado:** migración `20261209000008-create-assistance-directory.js` aplicada a `seguria_test` (up, down y reaplicación), `seguria_dev` y `seguria_manual`. Supabase demo no se modificó.
- **R87 (abierto, medio):** los datos del directorio son confirmados por el gestor de la organización; SegurIA no comprueba la legitimidad, disponibilidad ni vigencia real de cada proveedor. Mostrar fuente/fecha y distinguir los datos sintéticos; no presentarlos como recomendación certificada.
- **R88 (abierto, bajo):** la bandeja de notificaciones, la consulta de auditoría y n8n no están integrados en estos paneles. La interfaz informa su estado/no disponibilidad y no simula su funcionamiento.

### Actualización correo y M12 (2026-12-07, ADR 0025)

- **R42 (abierto):** confirmado experimentalmente que con HTML hubo reescritura de enlaces y píxel de apertura. Mitigación: correo solo en texto. No depende de una garantía del proveedor.
- **R43 (mitigado parcialmente, no aceptado):** en texto plano no se observó reescritura. Los tokens siguen bloqueados con remitente `@resend.dev` hasta aprobación expresa (`EMAIL_AUTH_RESEND_DEV_APPROVED`). Sustituye «no se enviarán tokens válidos» solo si esa aprobación se registra.
- **R44 (abierto):** open tracking observado en HTML; no observado en texto plano.
- **R89 (abierto, medio):** Resend almacena y muestra el contenido, token incluido, 30 días; evitarlo es de pago. Mitigación: cuentas sintéticas, enlace a localhost, vencimiento y uso único.
- **R90 (abierto, medio):** el proveedor puede cambiar el tratamiento del texto plano sin aviso. Repetir la prueba inocua antes de cada activación.
- **R91 (abierto, bajo):** la firma de n8n no usa nonce; una repetición dentro de 300 s solo vuelve a ejecutar un proceso deduplicado.
- **R92 (abierto, bajo):** workflows no ejecutados en un n8n real; requieren `crypto` y acceso a `$env` en el nodo Code.
- **R93 (abierto, bajo):** la migración de notificaciones solo está aplicada en `seguria_test`.
- **R93 (actualización):** la bandeja de M12 requiere esa migración antes de reiniciar un backend con el código nuevo.

### Actualización M12 y M16 (2026-12-07)

- **R92 (actualización):** los workflows ya no necesitan `crypto` ni `$env`; siguen sin ejecutarse en un n8n real.
- **R93 (cerrado en local):** migración aplicada en `seguria_manual`; sigue pendiente en `seguria_dev` y en la demostración.
- **R94 (abierto, medio):** RF-27/HU-27 sin cubrir: el administrador no puede consultar las ejecuciones de los workflows.
- **R95 (abierto, bajo):** `backend/.env.manual` y su secreto de automatización están dentro de una carpeta sincronizada por OneDrive.

### Actualización M16 (2026-12-07, ADR 0026)

- **R91 (mitigado):** una solicitud firmada repetida responde 409; solo se admite si el intento anterior falló.
- **R92 (cerrado en local):** los tres workflows se ejecutaron en n8n 3.4.5. El disparo por horario sigue sin probarse.
- **R93 (cerrado):** migraciones aplicadas en `seguria_test`, `seguria_dev` y `seguria_manual`; pendientes en la demostración.
- **R94 (cerrado):** el administrador consulta las ejecuciones. Queda fuera lo que nunca llega al backend (R98).
- **R95 (abierto, bajo):** sin cambios; `backend/.env.manual` contiene ahora el secreto de automatización y se sincroniza por OneDrive, con su historial de versiones. Mitigación: secreto exclusivo local y rotación con `-Rotate`. La clave de cifrado de n8n está fuera de OneDrive.
- **R96 (abierto, medio):** cualquier contenedor de Docker Desktop alcanza los servicios en loopback del equipo por `host.docker.internal`, incluido el backend manual. Los endpoints exigen sesión o firma. No ejecutar contenedores de procedencia desconocida junto al entorno.
- **R97 (abierto, bajo):** perder la clave de cifrado de n8n deja ilegibles sus credenciales. Mitigación: copia segura de la clave; si se pierde, regenerar y reimportar.
- **R98 (abierto, bajo):** un fallo en el que n8n no llega al backend no aparece en el panel; solo en n8n.
- **R99 (abierto, bajo):** el webhook de Resend no se ha probado con eventos reales y requiere URL HTTPS pública y autorización.

### Cierre de validación M16 (2026-12-07)

- **R92 (cerrado en local):** el disparo por horario de WF-01 se comprobó con publicación temporal. Los horarios diarios de WF-02 y WF-03 se verificaron en su configuración, sin esperar su disparo.
- **R97 (abierto, bajo):** procedimiento de respaldo documentado en `automation/n8n-workflows/README.md`; la copia la debe hacer la responsable.
- **R100 (abierto, bajo):** el README de workflows se revirtió sin causa determinada durante el cierre. Revisar `git diff` antes de cada commit.

### Validación de Resend y cierre de la fase 3 (2026-12-07)

- **R43 y R89 (sin cambios, no aceptados):** no se envió ningún token.
- **R90 (abierto, medio):** la prueba inocua no se repitió antes de esta activación; solo se autorizó un envío, sin token. Repetirla antes de cualquier activación futura.
- **R95 (abierto, bajo):** la API Key se retiró de `.env.manual`, pero puede constar en el historial de OneDrive. Se mitiga al revocarla en Resend (pendiente de la responsable).
- **R99 (abierto, bajo):** el aviso quedó «aceptado»; la entrega no está confirmada.
- **R101 (abierto, bajo):** el panel administrativo muestra el estado agregado, no el identificador del proveedor de cada correo; hoy se consulta en la base.

### Verificación en el panel de Resend y revocación de la clave (2026-12-07)

- **R43 y R89 (sin cambios, abiertos, no aceptados):** el correo verificado no llevaba token; la verificación no aporta evidencia sobre el tratamiento de enlaces con token.
- **R90 (abierto, medio):** en el panel, el cuerpo de la solicitud tenía `html: null` y el contenido en `text`, con el enlace original `http://localhost:5173/iniciar-sesion`. Solo se revisó el cuerpo de la solicitud, no el mensaje final recibido. El texto copiado del panel parece unir los saltos de línea; no se ha determinado si es un defecto del mensaje o del copiado.
- **R95 (abierto, bajo):** la API Key `SegurIA-Development` fue revocada por la responsable; una copia en el historial de OneDrive ya no es utilizable. El riesgo sigue abierto por el secreto de automatización de `backend/.env.manual`.
- **R99 (abierto, bajo):** Resend registró los eventos *Sent* y *Delivered* hacia la dirección sintética `delivered+seguria@resend.dev`. Esa es la entrega en el proveedor; la recepción de esos eventos por el webhook de SegurIA sigue sin probar (requiere URL HTTPS pública), y la base mantiene el estado `accepted`.

### Baja de cuenta y auditoría (2026-12-07, ADR 0027)

- **R102 (abierto, medio):** la política de conservación de la baja no tiene validación jurídica ni plazos. Solo datos sintéticos.
- **R103 (abierto, medio):** respaldos, registros del proveedor y exportaciones descargadas pueden conservar datos de una cuenta eliminada.
- **R104 (abierto, bajo):** una baja pendiente se reintenta cada diez minutos sin alertar a nadie; el aviso final no se reintenta.
- **R105 (abierto, bajo):** `audit_logs` crece sin purga mientras no exista un plazo aprobado.
- **R106 (reducido, 2026-12-08):** las migraciones 20261210000001–2 están aplicadas en `seguria_dev` y `seguria_manual`; Supabase demo sigue sin ellas.

### Roles (2026-12-08, ADR 0028)

- **R107 (mitigado en el código, 2026-12-08; migración `20261212000001` aplicada en desarrollo y manual el 2026-12-08; pendiente en demo):** con SQL arbitrario, el rol de base de la aplicación puede insertar cuentas `platform_admin` (también recreando una existente) o degradarlas; la API no lo permite.
- **R108 (reducido, bajo, 2026-12-08):** una gestora terminó en `/mi-cuenta` sin menú para volver a su panel. Corregido en `726f066` y `5456c44`. El mismo día se validaron las cinco cuentas sintéticas en Chrome automatizado (once pasos por cuenta, incluidos retorno, recarga, cierre de sesión y rechazo de rutas ajenas). **Sigue abierto** hasta la comprobación manual de la responsable. El `none` anterior de Credential Manager se debía a que se consultó desde otra cuenta de Windows: las cinco entradas existen.
- **R109 (reducido, 2026-12-08: scripts de preparación y verificación actualizados y la consulta posterior probada en local; sin ejecutar en Supabase):** las migraciones 20261211000001–2 y el código de asignación deben desplegarse juntos. `verify-demo-supabase.sql` no comprueba aún los privilegios de `roles` ni `TEMPORARY`.

## Riesgos del cierre del segundo avance (2026-12-08)

- **R110 (reducido, 2026-12-08; bajo):** con SQL arbitrario, el rol de la aplicación ya no puede borrar un administrador, cambiar su estado fuera del ciclo legítimo ni antedatar la auditoría (migración `20261213000002`). Aún puede cambiar su contraseña, crear sesiones o tokens y encadenar la baja. Ver ADR 0028.
- **R111 (reducido, 2026-12-08; medio):** respaldo cifrado de desarrollo y manual con claves protegidas, restaurado con éxito; eliminados los seis volcados sin cifrar. Sigue sin copia externa, sin periodicidad y sin probar en infraestructura desplegada (RNF-14 parcial).
- **R112 (cerrado, 2026-12-08):** el anteproyecto original embebe el libro de marca y los mockups, nombres de entidades reales y menciones regulatorias, y el repositorio es público. Con autorización de la responsable se versionó solo una copia abreviada y depurada (`anteproyecto-version-abreviada.md`).
- **R113 (abierto, bajo):** `main` y `develop` no tienen protección de rama en GitHub.
- **R114 (reducido, 2026-12-08):** el límite global de 100 peticiones por IP cada 15 minutos bloqueaba la demostración. Corregido solo para el entorno manual (1000). **Antes de desplegar** hay que fijar `RATE_LIMIT_MAX` según el uso real y el proxy.
- **R115 (cerrado, 2026-12-08):** la carpeta de la clave de n8n quedó restringida a la cuenta propietaria y SYSTEM, y n8n reinició correctamente. También se retiró la lectura del grupo sandbox en `private-storage`, `logs` y `recovery`.
- **R116 (cerrado, 2026-12-08):** el inicio de sesión aplica por 15 minutos 30 solicitudes por IP (incluidas las correctas), 10 fallidas por IP y 5 fallidas por cuenta, iguales en todos los entornos.

## Riesgos del bloque ampliado (2026-12-08)

- **R117 (abierto, medio):** detrás de Vercel → Render, con `TRUST_PROXY=false` todos los usuarios comparten la IP del proxy: el límite global y los de inicio de sesión se agotan entre todos y no distinguen al atacante. Verificar la topología real tras desplegar y configurar los saltos exactos; nunca `true`.
  **14/12:** refresh, CSRF y logout ya cuentan por sesión (30 cada 15 min) con un techo de 600 por IP. Siguen compartidos por IP los límites de inicio de sesión y el global: verificar `TRUST_PROXY` al desplegar.
- **R118 (abierto, medio):** el adaptador de Supabase Storage (ADR 0029) solo está probado con respuestas simuladas. La clave secreta del proyecto es de alto privilegio. No activar sin la prueba real y el respaldo de `DOCUMENT_ENCRYPTION_KEY`.
- **R119 (abierto, medio):** la IA en demo (ADR 0030) está apagada; activarla requiere decisión expresa y validación del proveedor (R43/R89). La restricción a cuentas sintéticas no impide escribir datos reales a mano.
- **R120 (abierto, bajo):** el estado de integraciones refleja la última ejecución registrada; no detecta una caída posterior ni distingue n8n del disparo manual.
- **R121 (abierto, bajo):** los limitadores y la concurrencia de IA viven en memoria: válidos para una sola instancia.

## Riesgos del motor de agentes (ADR 0032)

- **R122 (abierto, alto):** el motor de agentes solo se validó con el simulador. Con DeepSeek real no se ha comprobado `tool_choice: required`, la calidad de las decisiones ni el costo. No presentarlo como validado.
- **R123 (abierto, medio):** un bucle consume varias llamadas por consulta (PolicyReader reenvía lo leído): el presupuesto vigente puede agotarse antes. Medir en la validación real.
- **R124 (abierto, medio):** la memoria episódica contiene respuestas derivadas de pólizas (puede incluir salud). Mitigado con cifrado, aislamiento, 90 días, invalidación y borrado; no habilita datos reales.
- **R125 (abierto, medio):** una cita literal válida no prueba que la afirmación se siga de ella, y la memoria puede arrastrar esa interpretación. La memoria nunca es citable y se invalida al cambiar la fuente.
- **R126 (abierto, bajo):** sin conjunto de evaluación de agentes con métricas (entregable 3 del curso).

### Actualización 2026-12-08 · cierre de la dimensión de IA

- **Carrera de borrado de memoria (declarada en el ADR 0032): cerrada.** Generación por titular verificada bajo bloqueo; `agents-race.test.js` reproduce borrado total, individual, de conversación, revocación, delegación y baja con ejecuciones en vuelo.
- **R122 (abierto, alto):** sin cambios: solo simulado. Hay protocolo, estimación y tope; falta la autorización.
- **R123 (abierto, medio):** los límites acumulados por ejecución y la reserva global están implementados y sus guardas se verificaron en modo simulado. El consumo real de los ocho agentes y PolicyReader con DeepSeek sigue sin medirse; no reducir la severidad hasta esa validación.
- **R126 (reducido, bajo):** existe el conjunto de 64 casos con métricas y regresión en CI. Falta ejecutarlo con el modelo real, confirmar la cantidad exigida y decidir sobre el LLM como juez.
- **R124 y R125:** sin cambios. EXC-02 de la evaluación ilustra R125.
- **R127 (abierto, bajo):** los límites por ejecución de llamadas, salida y costo (10, 24 576 y USD 0,10) son propuestas sin medición real y podrían cortar lecturas largas de PolicyReader.
- **R128 (cerrado en simulado, 2026-12-08):** EXC-02, CA-08 y SC-08 corregidos sin modificar el conjunto ni la línea base: 64/64 y abstención 12/12. Evidencia: `docs/arquitectura/24-evaluacion-de-agentes.md`.

### Actualización 2026-12-08 · exposición de la API

- **Documentación interactiva (hallazgo): cerrado.** Se cierra por `APP_ENV` o `NODE_ENV`.
- **R129 (abierto, bajo):** no se midió si los tiempos de respuesta de recuperación, reenvío o inicio de sesión permiten enumerar cuentas; el webhook de correo (no activado) admite repetir un evento firmado durante 5 minutos.
- Detalle y matriz por entorno: `docs/arquitectura/25-exposicion-de-la-api.md`. Nada probado desplegado.

### Actualización 2026-12-08 · recuperación y cierre

- **R130 (abierto, medio):** las barreras de pago garantizado y de divulgación son expresiones regulares: pueden no reconocer otras formulaciones o bloquear una consulta legítima. El aislamiento no depende de ellas. Revisar con consultas reales sintéticas.
- **R131 (mitigado 2026-12-16):** `GET /api/auth/csrf`, `POST /api/auth/refresh` y `POST /api/auth/logout` se limitaban a 30 por sesión o por IP cada 15 minutos con un techo compartido de 600, de modo que, detrás del proxy (`TRUST_PROXY=false`), una ráfaga de otros visitantes dejaba a una persona sin poder restaurar su sesión («Servicio no disponible»). Ahora una solicitud **sin cookie válida nunca se limita** (no toca la base y responde 401 hacia el inicio de sesión); con sesión reconocible el cupo es de 120 por sesión; una cookie sin sesión cuenta por IP con 120; y el techo por IP, de 3000, solo cuenta a quien trae cookie. La interfaz reintenta sola, con la espera que indica el servidor y hasta 4 veces, sin cerrar la sesión. Pendiente: los límites de inicio de sesión por IP siguen compartidos (R141) y el valor de `TRUST_PROXY` (R117) no cambia.
  **14/12:** resuelto para sesiones reconocibles: el cupo de 30 es por sesión, no por IP. Sin cookie válida se sigue contando por IP.
- **R132 (abierto, bajo):** el equipo de desarrollo entra en Modern Standby y deja pruebas sin respuesta; fue la causa comprobada de un tiempo agotado en integración (82 s suspendido frente a un límite de 60 s).
- R122 (alto), R123 (medio), R129 (bajo) y RNF-14 (parcial) **sin cambios**.

### Actualización 2026-12-09 · reanálisis controlado de pólizas (ADR 0033)

- **R133 (abierto, bajo):** `ai_citations.extracted_clause_id` conserva `ON DELETE CASCADE`. La conservación de las citas históricas depende de que el código nunca borre cláusulas vigentes ni sustituidas (solo el resultado pendiente y la baja de cuenta); `intelligence.test.js` lo verifica. Valorar `RESTRICT` reordenando los borrados.
- **R134 (abierto, bajo):** el histórico de cláusulas sustituidas es dato personal y crece con cada reanálisis (máximo 3 intentos por documento). Se elimina con la baja de cuenta (verificado en `account-deletion.test.js`) y se incluye en la exportación del titular; no hay purga por antigüedad.
- **R135 (abierto, bajo):** al agotarse los 3 intentos no hay reintento por API; la recuperación es una nueva versión de la póliza o el procedimiento operativo documentado en el ADR 0033 (restablecer el contador con respaldo previo).
- **Pendiente de despliegue:** la migración `20261216000001` está aplicada solo en `seguria_test`; falta `seguria_dev`, `seguria_manual` y Supabase demo (con respaldo y backend detenido). La reversión se detiene si ya hay histórico.

### Actualización 2026-12-09 · primer intento real con DeepSeek y corrección del protocolo del bucle

- **R122 (abierto, alto; actualizado):** la primera evaluación real (COV-01, `backend/evals/reports/real-20261209T1705.json`) **falló**: 4 llamadas, 6 801 tokens de entrada, estado `insufficient_info` por `step_limit` y una llamada a herramienta inexistente. Causas halladas en el motor (no en el modelo): en el último turno se retiraban las herramientas de consulta sin avisar al modelo, que seguía viendo `buscar_clausulas` en su historial y la pedía de nuevo (`UNKNOWN_TOOL`); no se detectaban consultas equivalentes (solo firma exacta) ni se les respondía con el resultado previo; el error de herramienta inexistente no traía la lista de funciones válidas ni la forma de terminar; las instrucciones no decían cuándo detenerse ni cómo cerrar; la descripción de `buscar_clausulas` invitaba a repetirla; y un `arguments` que no era JSON se reenviaba tal cual al proveedor en el mensaje `assistant`. Corregido y probado con proveedor guionizado (`agent-real-protocol.test.js`); **sigue sin validarse con el modelo real**.
- **R136 (abierto, medio):** los turnos de corrección (consulta repetida contestada o error de protocolo, hasta 3 por ejecución) no gastan pasos propios del agente, aunque sí cuentan en el tope global (7 decisiones, 10 llamadas, tokens y USD 0,10). El peor caso por consulta pasa de 4 a 7 llamadas de un agente puntual. Medir en la validación real; si el modelo real las usa a menudo, es señal de instrucciones insuficientes, no de que haga falta subir topes.
- **R137 (abierto, medio):** el gasto real se limita ahora con un tope TOTAL de USD 0,10 entre `seguria_manual` y `seguria_test` (hasta esta fecha ≈ USD 0,026), verificado antes de iniciar (`backend/evals/lib/spend.js`, `npm run ai:spend`). La verificación es de planificación (peor caso extrapolado linealmente); el tope duro es la reserva atómica con el remanente. Si una base no se puede leer o falta la estimación, no se inicia. No cubre gasto hecho fuera de SegurIA.

## Riesgos del control de consumo y los catálogos (2026-12-09, ADR 0035 y 0036)

| ID | Riesgo | Probabilidad | Impacto | Mitigación y estado |
|---|---|---|---|---|
| R123 | El libro compartido de gasto solo cubre un equipo | Media | Alto | Demo y producción en `AI_REAL_EXECUTION=off`; base central propuesta. Abierto |
| R124 | En `automatic`, el arranque procesa el atraso acumulado | Baja | Medio | `off` por defecto; los pendientes obsoletos se cierran. Abierto |
| R125 | La autorización de una persona se pierde al reiniciar | Media | Bajo | El trabajo queda pendiente y visible; se vuelve a pedir. Aceptación pendiente |
| R126 | Provincias sin fuente oficial y catálogos sin consumidor | Media | Bajo | Marcado en pantalla y ADR 0036. Abierto |

## Riesgos del despliegue de demostración (2026-12-15)

| ID | Riesgo | Probabilidad | Impacto | Mitigación y estado |
|---|---|---|---|---|
| R141 | Con `TRUST_PROXY=false` en la demo (Vercel → Render), el backend toma como IP del cliente la del proxy que le entrega la solicitud, de modo que los visitantes comparten los contadores por IP: 10 inicios de sesión fallidos y 30 totales por ventana (`loginIpFailureLimiter`, `loginIpTotalLimiter`), 5 registros cada 15 minutos (R37) y los límites de sesión. Unos pocos intentos fallidos podrían bloquear la demo a todas las personas por un rato. Deducido del código; no medido con tráfico real | Media | Medio (disponibilidad de la demo; no expone datos) | **Aceptado el 2026-12-15 por la responsable para la demo, sin cambiar la configuración.** Mitigación operativa: no hacer inicios de sesión fallidos ni pruebas de límites durante la demostración; el bloqueo (429) termina al vencer la ventana. **Alternativa:** `TRUST_PROXY=2` (un salto de Render y uno de Vercel) para contar la IP real de cada visitante. **Contrapartida:** quien llame directamente a Render, sin pasar por Vercel, podría falsear su IP con `X-Forwarded-For` y eludir o repartir los límites; además hay que comprobar el número real de saltos antes de cambiarlo. `TRUST_PROXY=true` no se admite (ADR 0020). Abierto |

## Riesgos del análisis al subir pólizas y versiones (2026-12-14, ADR 0034 enmienda del 14/12)

| ID | Riesgo | Probabilidad | Impacto | Mitigación y estado |
|---|---|---|---|---|
| R138 | Una versión nueva de póliza no se analiza: desde `ec532ba` (2026-12-10) el alta y la subida de versión no emiten `policy_created` ni `policy_version_added`, y la pantalla solo pedía el análisis al crear la póliza | Alta (ocurre siempre) | Medio | El titular debe pulsar «Analizar póliza». Corregido en la pantalla (`PoliciesPage.tsx`, commit `717d31b`: la subida de versión pide el análisis si la IA está autorizada). La cola conserva el soporte de ambos eventos sin emisor en producción. Cerrado, salvo R139 |
| R139 | Si la llamada de análisis falla tras subir una póliza o una versión, la pantalla descarta el error y no reintenta | Media | Bajo | El titular llega a la pantalla de análisis, que muestra el estado real (`not_started`) y permite «Analizar póliza». No hay reintento automático ni aviso del fallo. Aceptado; vigilar si la demostración lo exige |
| R140 | La llave de DeepSeek del despliegue de demostración la provee el curso (profesor) y su saldo es compartido. El tope de 0,50 USD (`AI_BUDGET_USD`, llevado en la tabla `ai_budget` de la base, que sí sobrevive a los reinicios) solo cuenta el gasto de esta instalación; los libros de gasto en archivo (`AI_SHARED_LEDGER_FILE`, `AI_EXTERNAL_LEDGER_FILE`) están desactivados en Render y nada ve el consumo de otras personas con la misma llave | Media | Medio | Tope local de 0,50 USD, un intento por llamada, 20 consultas diarias por usuario, 12 activaciones automáticas por titular cada 24 h y concurrencia 2. Solo datos sintéticos. `AI_REAL_EXECUTION=off` detiene el gasto. La llave vive únicamente como variable secreta en Render; ante un uso ajeno sospechoso se pide su rotación al profesor. Abierto (2026-12-15) |
| R142 | Sin `AI_SHARED_LEDGER_FILE` y `AI_EXTERNAL_LEDGER_FILE`, el backend usa por omisión (con `LLM_PROVIDER=deepseek` y `NODE_ENV` distinto de `test`) un libro de gasto en un archivo local que no existe en Render y **falla cerrado**: `reserveShared` convierte cualquier fallo del archivo en `AI_BUDGET_EXHAUSTED`, antes de tocar la base y sin llamar a DeepSeek. Toda la IA queda bloqueada con el mensaje «Se agotó el presupuesto…» aunque no se haya gastado nada, y el registro no dice el motivo | Alta (ocurrió el 15/12) | Alto (la demostración de IA no funciona) | **Detectado el 2026-12-15** con Daniela (`ai_budget` en 0, sin filas en `ai_provider_attempts`, dos `ai_interactions` con `AI_BUDGET_EXHAUSTED`). Corregido sin cambiar código: ambas variables vacías en Render, que apaga el candado del archivo y deja el control persistente en la base. Pendiente (opcional): que el libro se desactive por omisión con `APP_ENV=demo` y que el motivo real se registre en el log. Diagnóstico en `docs/despliegue/guion-15-diciembre.md` §8. Mitigado |
