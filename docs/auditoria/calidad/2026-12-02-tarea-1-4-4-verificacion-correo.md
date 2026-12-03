# Evidencia de calidad — tarea 1.4.4

## Endurecimiento posterior

Se agregÃ³ `EMAIL_TEST_RECIPIENT` como barrera fail-closed del adaptador Resend.
La comparaciÃ³n es exacta y normalizada; no hay envÃ­o a destinatarios distintos.
TambiÃ©n se implementÃ³ un cooldown de 60 segundos y un lÃ­mite de cinco
emisiones totales por cuenta en 24 horas, incluyendo el token inicial. Ambos
controles se evalÃºan bajo el bloqueo transaccional del usuario y conservan el
token vigente cuando rechazan el reenvÃ­o.

La prueba manual sigue bloqueada hasta disponer de un entorno de base de datos
independiente, documentos sintÃ©ticos identificados sin validez jurÃ­dica y
confirmaciÃ³n manual de la configuraciÃ³n de aperturas/clics de Resend. No se
realizaron envÃ­os reales ni se modificÃ³ `seguria_dev`.

## Alcance validado

## Cierre documental

Dictamen: **CERRADA EN ALCANCE DE DESARROLLO — VALIDACIÓN INTEGRAL DE ENVÍO REAL DIFERIDA A DESPLIEGUE.**

La responsable informó CI #28 exitosa y una prueba externa de conectividad y
recepción realizada directamente contra Resend. El remitente de pruebas fue
aceptado y el mensaje llegó a Gmail, pero el enlace ficticio fue reescrito por
`us-east-1.resend-clicks.com`, incluyendo su fragmento. No se usaron tokens
válidos, no se configuró la credencial en el backend y no se tocó PostgreSQL.

El desarrollo conserva `EMAIL_PROVIDER=disabled` por defecto y el proveedor
simulado para pruebas. La prueba integral real, el dominio propio, el tracking,
el sandbox manual y las revisiones jurídica, contractual y de privacidad se
trasladan a fase 9.

Tokens criptográficos, persistencia hash, expiración, consumo único,
invalidación, activación, reenvío, proveedor simulado/deshabilitado, adaptador
Resend con `fetch`, plantillas HTML/texto, OpenAPI y regresión del registro.
No se implementaron frontend, login, JWT, sesiones ni recuperación de contraseña.

## Pruebas

- Unitarias: 25 suites, 177 pruebas.
- Cobertura unitaria: 97.30 % statements, 94.64 % branches, 93.39 % functions,
  98.37 % lines.
- Integración en `seguria_test`: 3 suites, 18 pruebas.
- No se modificó `seguria_dev` ni se realizaron envíos reales.
- ESLint, Prettier y contrato OpenAPI validados.

Las pruebas cubren formato/hash de tokens, expiración, uso único, estados
incompatibles, reenvío, invalidación, registro atómico, ausencia de secretos,
controladores, esquemas, rate limits, plantillas, modo sin proveedor y carreras
concurrentes de verificación/reenvío.

## Configuración real pendiente

Para una prueba posterior se requiere una API key creada por la responsable,
un dominio/remitente verificado en Resend y `EMAIL_PROVIDER=resend`. No se
solicitaron ni crearon credenciales durante esta intervención.
