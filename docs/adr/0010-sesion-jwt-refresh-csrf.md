# ADR 0010 · Sesión: JWT, refresh token y CSRF

- Estado: Aceptado · Fecha: 2026-11-27 · Responsable: Ana María Ocampo Esquivel

## Contexto

Los docs 03, 04 y 06 recomiendan access token corto en memoria y refresh token en cookie `HttpOnly`. Usar cookies introduce riesgo de CSRF.

## Decisión

- **Contraseñas:** bcrypt con factor 12, sujeto a pruebas de rendimiento. Login con mensaje genérico, tiempo constante y rate limit.

### Política de contraseñas (NIST SP 800-63B-4, docs FWD 03 §9 y 06 §3)

- Mínimo **15 caracteres** mientras no exista MFA.
- **Sin reglas arbitrarias de composición** (no se exigen mayúsculas, números ni símbolos) y sin rotación obligatoria.
- Se permiten contraseñas largas, frases de contraseña, pegar texto y gestores de contraseñas.
- Comprobación contra una lista de **contraseñas comunes o comprometidas**.
- **Nunca se trunca una contraseña de forma silenciosa.**

**Limitación de bcrypt:** bcrypt solo procesa los primeros **72 bytes** de la contraseña e ignora el resto. Un carácter Unicode puede ocupar de 1 a 4 bytes en UTF-8, por lo que 64 caracteres pueden superar 72 bytes (por ejemplo, con tildes o emojis). Para no truncar en silencio:

- La validación (Zod) rechaza, con un mensaje claro, cualquier contraseña cuya representación UTF-8 supere 72 bytes.
- El máximo de caracteres informado al usuario se deriva de ese límite en bytes, no al revés.

Antes de implementar la autenticación se presentará la estrategia detallada para su aprobación.
- **Access token:** JWT HS256, 15 minutos, con `iss` y `aud`, algoritmo fijo al verificar, payload mínimo (`sub`, `role`). En memoria del frontend.
- **Refresh token:** opaco, 7 días, en cookie `HttpOnly` + `Secure` + `SameSite`, guardado **hasheado**, **rotado** en cada uso y revocable. Reutilización detectada → revocar toda la familia.
- **CSRF:** en los endpoints que dependen de la cookie (`/auth/refresh`, `/auth/logout`) se usará una **librería mantenida y probada** más verificación de `Origin`. No se implementan mecanismos criptográficos propios.

## Pendiente

- Seleccionar la librería CSRF y presentarla (paquete, versión, compatibilidad con Express 5) para aprobación antes de instalarla.

## Consecuencias

+ Sesión persistente sin exponer tokens a XSS en `localStorage`.
− Más piezas que probar (rotación, revocación, CSRF).
