# Registro backend de asegurados (tarea 1.4.3)

Estado: implementado para desarrollo y pruebas con datos exclusivamente sintéticos.
No constituye aprobación jurídica de documentos ni habilitación de producción.

## Endpoints

- `GET /api/legal-documents/registration` expone solo las versiones publicadas,
  vigentes, íntegras (SHA-256), de audiencia `registration` y de los tipos
  permitidos: términos, aviso de privacidad y consentimientos específicos.
- `POST /api/auth/register` acepta `fullName`, `email`, `password` y decisiones
  por versión legal. Devuelve siempre `202` y el mismo mensaje para solicitudes
  válidas, incluso si el correo ya existía.

Los términos son obligatorios y se guardan como evidencia `granted`; el aviso
de privacidad es obligatorio y se registra como `presented`. Los consentimientos
específicos son opcionales y nunca se infieren del aviso de privacidad.

## Reglas de seguridad

El servidor fija el rol `insured`, el estado `pending_email_verification` y
`email_verified_at = null`. No acepta atributos internos, roles, estados,
organizaciones, hashes, permisos ni fechas suministradas por cliente. El correo
se recorta y convierte a minúsculas; la contraseña se conserva exactamente como
la envía el usuario y se valida entre 15 y 64 caracteres y 72 bytes UTF-8.

La creación del usuario y de todas sus evidencias se ejecuta en una transacción.
La restricción única de correo protege los registros concurrentes; ante conflicto
la transacción no altera la cuenta ni sus consentimientos existentes y responde
de forma genérica. El endpoint aplica un máximo de cinco solicitudes por IP cada
quince minutos antes de ejecutar bcrypt. La clave usa la normalización IPv6 de
`express-rate-limit`; no usa el correo ni datos personales como clave.

No se crean tokens, sesiones, JWT ni correos. La cuenta queda pendiente de la
tarea 1.4.4, que incorporará verificación de correo.

## Límites pendientes

Los documentos expuestos en pruebas son sintéticos. La publicación de documentos
legales reales, la base jurídica definitiva, retención, revocación y activación
de cuentas requieren validación jurídica y las tareas posteriores.
