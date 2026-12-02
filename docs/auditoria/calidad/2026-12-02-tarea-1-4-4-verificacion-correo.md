# Evidencia de calidad — tarea 1.4.4

## Alcance validado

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
