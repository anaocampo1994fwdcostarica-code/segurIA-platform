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

## Variables

`EMAIL_PROVIDER`, `RESEND_API_KEY`, `EMAIL_FROM`, `APP_PUBLIC_URL`,
`EMAIL_VERIFICATION_TTL_MINUTES` y `EMAIL_REQUEST_TIMEOUT_MS`. La clave no se
versiona ni se imprime. El dominio y remitente deben estar autorizados por
Resend antes de una prueba real.

## Limitaciones y riesgos

El rate limiting es en memoria y no coordina múltiples instancias; no se agrega
Redis ni una cola/outbox. Existe una ventana inevitable entre commit y entrega:
si el proveedor falla, la cuenta permanece pendiente y el reenvío permite
recuperación. Las respuestas públicas son genéricas, aunque no se afirma
eliminación absoluta de canales laterales temporales. Resend procesará el correo
y el secreto temporal del enlace; la revisión contractual y jurídica permanece
pendiente.
