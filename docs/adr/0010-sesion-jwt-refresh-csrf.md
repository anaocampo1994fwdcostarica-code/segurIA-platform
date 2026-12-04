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

## Ampliación 2026-12-04 · Tarea 1.5, bloque A

Estado: Aceptado por la responsable. Resuelve el pendiente anterior y concreta la
estrategia para 1.5, 1.6 y 1.7 con **un único sistema de sesiones**.

### Dependencias aprobadas

`jsonwebtoken` 9.0.3 (MIT), `cookie-parser` 1.4.7 (MIT) y `csrf-csrf` 4.1.0 (ISC),
instaladas con versión exacta. `npm audit` no registró hallazgos nuevos (23
moderados preexistentes en herramientas de desarrollo, `sequelize` y `uuid`).

### Access token

- HS256 con la clave `JWT_ACCESS_SECRET` decodificada (≥32 bytes); al verificar solo
  se admite HS256 (`none`, `HS384`, `HS512` y `RS256` se rechazan).
- Vigencia de 15 minutos; se rechaza cualquier token con `exp - iat` mayor.
- Claims exactos: `sub`, `sid`, `role`, `iss`, `aud`, `iat`, `exp`, `jti`. Un claim
  adicional invalida el token. Sin correo, nombre ni datos de negocio.
- El rol del token es informativo: `requireAuth` usa el rol leído de la base de datos.
- Todos los fallos responden el mismo `401 UNAUTHENTICATED` con `WWW-Authenticate: Bearer`.

### Sesiones

- `auth_sessions` es la familia de refresh tokens. Caducidad absoluta de 7 días desde el
  inicio de sesión (nunca se extiende) e inactividad de 30 minutos.
- `requireAuth` consulta en cada petición la sesión y el usuario: sesión inexistente,
  de otro usuario, revocada o expirada, y usuario no `active` o sin correo verificado
  producen el mismo 401. Una sesión expirada se marca `revoked_reason = expired`.
- **Actividad:** solo una petición protegida real actualiza `last_used_at` e
  `idle_expires_at`, como máximo una vez por minuto (escritura condicional). La
  renovación del access token **no** cuenta como actividad: una pestaña que solo renueva
  en segundo plano no mantiene viva una sesión inactiva. El frontend no debe sondear
  endpoints protegidos en segundo plano.
- PostgreSQL no disponible responde `503 SERVICE_UNAVAILABLE`, nunca 401.
- No se guardan IP, user-agent ni huellas del dispositivo. La organización activa se
  agregará a esta tabla en 1.6.

### Refresh token y concurrencia

- 32 bytes de `crypto.randomBytes` en base64url; solo se persiste su SHA-256 (hex).
- **Rotación estricta**, sin ventana de gracia: en una transacción se bloquea la sesión
  (`SELECT … FOR UPDATE`), se marca el token vigente como rotado enlazando su sucesor y
  se inserta el sucesor. Un token ya rotado que vuelve a presentarse es reutilización:
  se revoca la sesión completa (`reuse`).
- Garantías en la base de datos: hash único con formato fijo; como máximo un token
  vigente por sesión (índice único parcial); el sucesor pertenece a la misma sesión y
  cada token tiene a lo sumo un predecesor (FK diferida e índice único); los tokens
  rotados se conservan para detectar reutilización.
- **Solicitudes concurrentes:** el bloqueo de la sesión serializa las renovaciones;
  la segunda recibe el token ya rotado y revoca la sesión. Para evitarlo, el frontend
  (bloque C) hará una sola renovación en vuelo por pestaña y coordinará pestañas con
  `navigator.locks`. Limitaciones: `navigator.locks` solo coordina pestañas del mismo
  origen y navegador, no existe en contextos inseguros ni en navegadores antiguos, y no
  protege frente a un atacante. La seguridad la garantiza siempre el backend; en el peor
  caso, la coordinación fallida cierra la sesión (falla de forma segura).

### Cookies

| Cookie | Desarrollo | Producción | Atributos |
|---|---|---|---|
| Refresh | `seguria_rt` | `__Secure-seguria_rt` | `HttpOnly`, `SameSite=Strict`, `Path=/api/auth`, sin `Domain`, `Secure` si `COOKIE_SECURE=true` |
| CSRF | `seguria_csrf` | `__Secure-seguria_csrf` | Iguales a la anterior |

Se borran con los mismos `Path`, `SameSite`, `Secure` y sin `Domain`. El frontend y la
API comparten origen mediante proxy inverso; no se habilita CORS con credenciales ni
`SameSite=None`.

### CSRF

- `csrf-csrf` (doble envío firmado con HMAC) vinculado a la sesión: el identificador de
  sesión de `getSessionIdentifier` deriva de la cookie de refresh, de modo que un token
  CSRF o una cookie de otra sesión no se aceptan. Cabecera `x-csrf-token`.
- Además, en toda petición que cambie estado bajo `/api/auth`: `Origin` exacto contra la
  lista permitida y `Sec-Fetch-Site` igual a `same-origin` cuando el navegador lo envía.
- **Login CSRF:** el login no tiene sesión previa; lo protegen la verificación de `Origin`
  y `Sec-Fetch-Site`, la exigencia de JSON (415 para formularios) y CORS sin credenciales.
- SameSite y CORS son defensas adicionales, no sustitutos.

### Recuperación de contraseña

Token de 32 bytes con hash SHA-256, vigencia de 30 minutos (restricción en la base),
uso único, un solo token utilizable por usuario (índice único parcial) e invalidación de
los anteriores. El consumo bloquea la fila del usuario, cambia la contraseña, revoca
todas sus sesiones (`password_reset`) y no inicia sesión. El login y el refresh leen el
estado del usuario y de la sesión dentro de su propia transacción, de modo que no pueden
completar una sesión revocada por un restablecimiento concurrente.

### Contraseñas comunes

Lista local derivada de SecLists (MIT) con procedencia en
`backend/src/modules/identity-access/data/common-passwords.NOTICE.md`, más el rechazo de
contraseñas formadas por un bloque repetido. Se aplica al elegir contraseña (registro y
restablecimiento), nunca al iniciar sesión.

### Configuración

`JWT_ACCESS_SECRET` y `CSRF_SECRET` son obligatorios, independientes y en base64url sin
relleno de 32 a 96 bytes; no tienen valor por defecto. `JWT_ISSUER=seguria-api`,
`JWT_AUDIENCE=seguria-web`. `COOKIE_SECURE` solo acepta `true` o `false` y es
obligatoriamente `true` en producción.

## Implementación 2026-12-04 · Tarea 1.5, bloque B

Precisiones de lo implementado (no cambian las decisiones anteriores):

- **Identificador CSRF:** es el `id` de `auth_sessions` resuelto por el servidor a partir
  de la cookie de refresh, no el refresh token. No cambia al rotar, por lo que el token
  CSRF es común a todas las pestañas de la sesión y `GET /api/auth/csrf` no invalida el
  de otra pestaña. Un token de otra sesión no valida.
- **Peticiones sin Origin:** `refresh` y `logout` (dependen de cookies) lo exigen → 403.
  `login`, `forgot-password` y `reset-password` lo admiten ausente para clientes no
  navegadores; si está presente debe ser exacto, y `null` se rechaza. `Sec-Fetch-Site`,
  si llega, debe ser `same-origin`. El rechazo de CORS responde 403, no 500.
- **Orden de bloqueos:** `users` → `auth_sessions` → `refresh_tokens` /
  `password_reset_tokens`. Login y restablecimiento bloquean `users` FOR UPDATE; refresh
  FOR SHARE. El login compara bcrypt fuera de la transacción y, ya con el bloqueo,
  comprueba que `password_hash` no cambió: una contraseña validada antes de un
  restablecimiento no crea sesión, y una sesión creada antes es revocada por él.
- **Revocación persistente:** la reutilización y la expiración se confirman dentro de la
  transacción y el 401 se produce fuera de ella.
- **Logout:** sin cookie, cookie inválida o sesión ya cerrada → 204; sesión activa con
  CSRF incorrecto → 403 sin revocar; fallo de PostgreSQL → 503.
- **Limitadores:** en memoria de una sola instancia (R53). Por cuenta, la clave es un
  HMAC del correo con una clave aleatoria del proceso.
