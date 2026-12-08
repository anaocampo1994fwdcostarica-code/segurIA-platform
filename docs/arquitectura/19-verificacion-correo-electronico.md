# Verificación segura de correo electrónico (tarea 1.4.4)

Estado: implementado para desarrollo y pruebas con datos sintéticos. La
validación jurídica, configuración de dominio y prueba controlada real de Resend
continúan pendientes.

## Arquitectura y frontera de módulos

`identity-access` genera y valida tokens, mantiene el estado de usuario y
activa cuentas. `notifications` construye el mensaje y selecciona el proveedor;
no accede a modelos privados de identidad. La integración llama a notifications
solo después de confirmar la transacción de PostgreSQL.

## Ciclo de vida y concurrencia

Los tokens se generan con `crypto.randomBytes(32)`, se codifican base64url y se
persisten únicamente como SHA-256. Expiran en 24 horas, tienen hash único,
`used_at` e `invalidated_at`. El modelo Sequelize usa `timestamps: false`
porque la migración solo contiene `created_at`; no se consulta `updated_at`.

Verificación y reenvío bloquean primero el usuario y después los tokens del
usuario. La verificación bloquea el token encontrado antes de consumirlo. Esto
evita activaciones dobles y permite invalidar tokens anteriores sin cambiar
roles, membresías, contraseñas o consentimientos.

## Cierre de desarrollo

Dictamen: **CERRADA EN ALCANCE DE DESARROLLO — VALIDACIÓN INTEGRAL DE ENVÍO REAL DIFERIDA A DESPLIEGUE.**

La responsable informó CI #28 exitosa y una prueba externa, inocua y fuera del
backend, que confirmó conectividad con Resend, aceptación del remitente de
pruebas y recepción en Gmail. No se enviaron tokens válidos, no se configuró la
API key en SegurIA y no se modificó PostgreSQL. El enlace ficticio fue reescrito
por `us-east-1.resend-clicks.com`, incluyendo el fragmento en la URL de
seguimiento. Por ese motivo no se habilitarán tokens válidos con el remitente de
pruebas.

Durante el desarrollo se conserva `EMAIL_PROVIDER=disabled` como predeterminado,
`simulated` para pruebas y `EMAIL_TEST_RECIPIENT` como barrera fail-closed. La
validación jurídica, contractual, de privacidad, tracking y dominio propio queda
pendiente para despliegue.

Pendientes trasladados a fase 9: dominio y remitente autorizados, desactivación
verificada de open/click tracking, prueba de enlace sin reescritura, entorno
aislado, credenciales seguras, flujo integral real, revisión jurídica y
contractual, entregabilidad y manejo de errores.

## Actualización 2026-12-07 (ADR 0025)

Los correos de verificación, reenvío y recuperación se envían solo en texto plano. Una prueba con
token falso mostró reescritura de enlaces y píxel de apertura en HTML, y ninguna de las dos en
texto plano. Es evidencia experimental. Los tokens siguen bloqueados con `onboarding@resend.dev`
hasta aprobación expresa.

## Endpoints

- `POST /api/auth/verify-email`: consume el token mediante POST, activa una
  cuenta pendiente y devuelve confirmación genérica. GET no consume tokens.
- `POST /api/auth/resend-verification`: acepta correo normalizado y devuelve
  siempre `202` genérico; solo genera/envía para una cuenta pendiente elegible.

No se emiten JWT ni sesiones. El enlace usa un fragmento (`#token`) para que la
futura pantalla frontend lo retire de la URL antes de solicitar confirmación.

## Correo y Resend

El proveedor predeterminado es `disabled`; `simulated` sirve para pruebas y
`resend` requiere configuración explícita. Se usa `fetch` nativo contra
`https://api.resend.com/emails`, Bearer token, remitente configurado y
`Idempotency-Key` por usuario/token. El timeout está configurado y los cuerpos
de respuestas no se registran. No se ejecutó ningún envío real.

Resend documenta el endpoint, campos `from`, `to`, `subject`, `html`, y la
autenticación Bearer en su documentación oficial. También documenta claves de
idempotencia de hasta 256 caracteres y su ventana operativa de 24 horas. La
entrega no se considera garantizada solo por aceptación de la API.

Fuentes consultadas el 2 de diciembre de 2026: [Email API de Resend](https://resend.com/features/email-api),
[ejemplo oficial con fetch](https://resend.com/aws-lambda) y [documentación oficial de idempotencia](https://resend.com/blog/engineering-idempotency-keys).

Resend documenta que el seguimiento de aperturas y clics se configura a nivel
de dominio; el seguimiento de clics reescribe los enlaces mediante redirecciÃ³n
y el de aperturas usa un pÃ­xel. La API de envÃ­o de este proyecto no envÃ­a
propiedades de tracking no documentadas. La responsable debe verificar en el
panel de Resend, antes de la prueba, que el remitente de onboarding y su
configuraciÃ³n aplicable no habiliten esos mecanismos; el repositorio no puede
confirmar esa configuraciÃ³n de cuenta. Fuentes: [configuraciÃ³n de tracking por
dominio](https://resend.com/blog/open-and-click-tracking) y [actualizaciÃ³n de
tracking mediante la API de dominios](https://resend.com/changelog/update-click-open-tracking-via-api).

## Variables

`EMAIL_PROVIDER`, `RESEND_API_KEY`, `EMAIL_FROM`, `APP_PUBLIC_URL`,
`EMAIL_TEST_RECIPIENT`, `EMAIL_VERIFICATION_TTL_MINUTES` y
`EMAIL_REQUEST_TIMEOUT_MS`. La clave no se versiona ni se imprime. Con
`EMAIL_PROVIDER=resend`, la clave y `EMAIL_TEST_RECIPIENT` son obligatorios;
el adaptador compara exactamente el destinatario normalizado y bloquea
cualquier otro sin llamar a Resend.

## Controles de reenvio

El registro emite el token inicial dentro de la transaccion. Para el reenvio,
el usuario se bloquea primero y luego se consulta `email_verification_tokens`.
Se aplican 60 segundos entre emisiones y un maximo de cinco emisiones totales
por cuenta en una ventana movil de 24 horas, incluyendo la emision inicial,
porque el modelo existente no distingue inicial de reenvio. Un bloqueo conserva
el token vigente, no crea ni invalida tokens y mantiene la respuesta publica
generica `202`. El rate limit independiente de IP (3 solicitudes cada 15
minutos) permanece vigente.

## Prueba manual aislada

La opcion recomendada es una base de datos manual independiente, cuya creacion
requiere autorizacion separada. Mientras no exista, no debe habilitarse Resend
contra `seguria_dev`; tampoco debe reutilizarse `seguria_test` mientras Jest o
limpiezas automaticas puedan ejecutarse. Los fixtures actuales de integracion
son sinteticos, pero no constituyen un entorno manual persistente.

La prueba futura debe usar un correo autorizado en `EMAIL_TEST_RECIPIENT`,
`EMAIL_PROVIDER=resend`, un proceso local en loopback y documentos identificados
como `DOCUMENTO SINTETICO DE PRUEBA - SIN VALIDEZ JURIDICA`. Al terminar, se
debe volver a `EMAIL_PROVIDER=disabled`, detener el proceso y limpiar solo los
registros creados en el entorno aislado.

## Limitaciones y riesgos

El rate limiting es en memoria y no coordina múltiples instancias; no se agrega
Redis ni una cola/outbox. Existe una ventana inevitable entre commit y entrega:
si el proveedor falla, la cuenta permanece pendiente y el reenvío permite
recuperación. Las respuestas públicas son genéricas, aunque no se afirma
eliminación absoluta de canales laterales temporales. Resend procesará el correo
y el secreto temporal del enlace; la revisión contractual y jurídica permanece
pendiente.
