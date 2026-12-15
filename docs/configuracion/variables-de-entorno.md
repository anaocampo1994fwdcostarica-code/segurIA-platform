# Variables de entorno

Fuente de verdad: `backend/src/config/env.js` (servidor), `backend/src/config/security.js`
(CORS, límite global y proxy) y las plantillas `backend/.env*.example` y `frontend/.env*.example`.
Si el servidor recibe una variable inválida o le falta una obligatoria, **no arranca** y solo muestra
el nombre de la variable, nunca su valor.

> **Solo datos sintéticos y sin secretos en Git.** Los archivos reales (`.env`, `.env.migrations`,
> `.env.test`, `.env.manual`, `.env.local`...) están ignorados por Git: se crean copiando la plantilla
> `*.example` y se completan solo en la máquina local. Esta página no contiene valores.

## Dónde se configura cada archivo

| Archivo real (ignorado por Git)  | Plantilla                         | Lo lee                                   | Cuándo                                         |
| -------------------------------- | --------------------------------- | ---------------------------------------- | ---------------------------------------------- |
| `backend/.env`                   | `backend/.env.example`            | Servidor (`npm run dev`, `npm start`)    | Desarrollo local                               |
| `backend/.env.migrations`        | `backend/.env.migrations.example` | Solo `sequelize-cli` (`npm run db:*`)    | Desarrollo local                               |
| `backend/.env.test`              | `backend/.env.test.example`       | Solo Jest (pruebas)                      | Pruebas (base `seguria_test`)                  |
| `backend/.env.test.migrations`   | `backend/.env.test.migrations.example` | Solo `db:test:*`                    | Pruebas                                        |
| `backend/.env.manual` y `.env.manual.migrations` | plantillas `.env.manual*.example` | `npm run manual`, `db:manual:*` | Validación manual aislada (`seguria_manual`)   |
| `backend/.env.demo.migrations`   | `backend/.env.demo.migrations.example` | `npm run db:demo:*`                 | Demostración remota (no desplegada)            |
| Panel del servicio demo          | `backend/.env.demo.example`       | Servidor remoto                          | Despliegue (pendiente; no se usa en local)     |
| `frontend/.env.local`            | `frontend/.env.example`           | Vite (`npm run dev`, `npm run build`)    | Opcional                                       |
| `frontend/.env.manual`           | `frontend/.env.manual.example`    | Vite (`npm run dev:manual`)              | Validación manual                              |

El servidor se niega a arrancar si recibe `DB_MIGRATOR_USER` o `DB_MIGRATOR_PASSWORD`: esas
credenciales viven solo en los archivos `*.migrations`.

## Backend: obligatorias

Sin estas seis variables el servidor no arranca (los valores se generan localmente; los secretos con
`node -e "console.log(require('node:crypto').randomBytes(32).toString('base64url'))"`).

| Variable             | Qué hace                                                                                   |
| -------------------- | ------------------------------------------------------------------------------------------ |
| `DB_HOST`            | Servidor PostgreSQL (local: `127.0.0.1`).                                                  |
| `DB_NAME`            | Base de datos (local: `seguria_dev`; pruebas exigen `seguria_test`).                       |
| `DB_APP_USER`        | Usuario de la aplicación (solo SELECT/INSERT/UPDATE/DELETE).                               |
| `DB_APP_PASSWORD`    | Contraseña de ese usuario. Se define al crear los roles con `setup-local.sql`.             |
| `JWT_ACCESS_SECRET`  | Firma del token de acceso (base64url, 32 bytes o más).                                     |
| `CSRF_SECRET`        | Firma del token CSRF. Debe ser distinto de `JWT_ACCESS_SECRET`.                            |

En `.env.migrations` son obligatorias `DB_MIGRATOR_USER` y `DB_MIGRATOR_PASSWORD` (usuario dueño de
la estructura); la conexión (`DB_HOST`, `DB_PORT`, `DB_NAME`) se toma de `.env`.

## Backend: opcionales (valor por defecto entre paréntesis)

### Aplicación y base de datos

| Variable                                    | Qué hace                                                                                      |
| ------------------------------------------- | --------------------------------------------------------------------------------------------- |
| `NODE_ENV`                                  | `development` (por defecto), `test` o `production`.                                           |
| `APP_ENV`                                   | `development` (por defecto), `manual`, `demo` o `production`.                                 |
| `HOST` (`127.0.0.1`)                        | Interfaz de escucha. `0.0.0.0` solo con `APP_ENV=demo` o `production`.                        |
| `PORT` (`3000`)                             | Puerto del servidor (pruebas: `3001`).                                                        |
| `DB_PORT` (`5432`)                          | Puerto de PostgreSQL.                                                                         |
| `DB_POOL_MAX` (`10`), `DB_POOL_IDLE_MS`, `DB_POOL_ACQUIRE_MS` | Tamaño y tiempos del pool de conexiones.                                    |
| `DB_SSL_MODE` (`disable`)                   | TLS hacia la base; `verify-full` (demo) exige una CA.                                         |
| `DB_SSL_CA_FILE`, `DB_SSL_CA_PEM`           | Certificado de la CA (exactamente una fuente). Solo demo.                                     |
| `SUPABASE_PROJECT_REF`                      | Identificador del proyecto Supabase de demostración. Solo demo.                               |
| `CORS_ALLOWED_ORIGINS`                      | Orígenes `https` permitidos. Obligatoria solo en `APP_ENV=demo`; en local CORS acepta los orígenes loopback fijos. |
| `TRUST_PROXY` (`false`)                     | Política de proxy: `false`, saltos 0-3 o lista IP/CIDR; nunca `true`.                         |
| `RATE_LIMIT_MAX` (100; 1000 en `manual`)    | Límite global de peticiones por IP y ventana.                                                 |

### Sesión y claves de datos

| Variable                                                  | Qué hace                                                                 |
| --------------------------------------------------------- | ------------------------------------------------------------------------ |
| `JWT_ISSUER` (`seguria-api`), `JWT_AUDIENCE` (`seguria-web`) | Emisor y audiencia del token.                                         |
| `COOKIE_SECURE` (`false`)                                 | Solo `true` o `false`. Producción exige `true`.                          |
| `POLICY_NUMBER_ENCRYPTION_KEY`, `POLICY_NUMBER_HMAC_KEY`  | Cifrado y búsqueda exacta de números de póliza. Se configuran ambas o ninguna. |

### Correo (Resend; deshabilitado por defecto)

| Variable                                                  | Qué hace                                                                 |
| --------------------------------------------------------- | ------------------------------------------------------------------------ |
| `EMAIL_PROVIDER` (`disabled`)                             | `disabled`, `simulated` (pruebas) o `resend`.                            |
| `RESEND_API_KEY`                                          | Obligatoria solo con `EMAIL_PROVIDER=resend`.                            |
| `EMAIL_FROM`, `EMAIL_TEST_RECIPIENT`                      | Remitente y destinatario de prueba (este último, obligatorio con `resend`). |
| `APP_PUBLIC_URL` (`http://localhost:5173`)                | Origen usado en los enlaces de verificación y recuperación.              |
| `EMAIL_VERIFICATION_TTL_MINUTES` (`1440`), `EMAIL_REQUEST_TIMEOUT_MS` (`10000`) | Vigencia del enlace y tiempo máximo de la petición.   |
| `RESEND_WEBHOOK_SECRET`                                   | Secreto del webhook de estados (`whsec_...`). Vacío: la ruta no existe.  |

### Inteligencia artificial (DeepSeek; deshabilitada por defecto)

| Variable                                                  | Qué hace                                                                 |
| --------------------------------------------------------- | ------------------------------------------------------------------------ |
| `LLM_PROVIDER` (`disabled`)                               | `disabled`, `simulated` o `deepseek`. En demo y producción permanece apagada. |
| `DEEPSEEK_API_KEY`                                        | Obligatoria solo con `LLM_PROVIDER=deepseek`.                            |
| `AI_REAL_EXECUTION` (`off`)                               | Autoriza el consumo real: `off`, `manual` o `automatic` (ADR 0035).      |
| `LLM_MODEL` (`deepseek-flash`), `LLM_TIMEOUT_MS`, `LLM_MAX_TOKENS`, `AI_MAX_INPUT_TOKENS` | Modelo y límites por llamada.            |
| `AI_BUDGET_USD` (`0`)                                     | Presupuesto global en USD; con `0` no se llama al proveedor real.        |
| `AI_MAX_ATTEMPTS`, `AI_MAX_RUN_CALLS`, `AI_MAX_CONCURRENCY`, `AI_RATE_LIMIT_PER_MINUTE`, `AI_DAILY_LIMIT` | Reintentos, llamadas por ejecución, concurrencia y topes. |
| `AI_DEMO_ENABLED` (`false`)                               | Habilita la IA en demo, solo con cuentas sintéticas.                     |
| `AI_TOTAL_CAP_USD`, `AI_EXTERNAL_LEDGER_FILE`, `AI_SHARED_LEDGER_FILE` | Tope total y libros locales de gasto (avanzadas; no están en las plantillas). |

### Agentes y automatización

| Variable                                                  | Qué hace                                                                 |
| --------------------------------------------------------- | ------------------------------------------------------------------------ |
| `AGENT_JOBS_ENABLED`                                      | Orquestación automática por eventos. Sin valor: activa en desarrollo y pruebas, apagada en demo y producción. |
| `AGENT_JOBS_INLINE` (`false`)                             | Solo pruebas: vacía la cola dentro del evento.                           |
| `AGENT_JOBS_MAX_ATTEMPTS`, `AGENT_JOBS_LEASE_SECONDS`, `AGENT_JOBS_DRAIN_BATCH` | Reintentos, arrendamiento y lote de la cola.       |
| `AGENT_AUTO_DAILY_LIMIT`, `AGENT_AUTO_BUDGET_RESERVE_PCT` | Tope diario por titular y reserva de presupuesto.                        |
| `AUTOMATION_HMAC_SECRET`                                  | Firma de los endpoints internos de n8n. Vacío: desactivados. Debe ser distinto de los secretos de sesión. |

### Documentos y validación manual (avanzadas)

| Variable                                                  | Qué hace                                                                 |
| --------------------------------------------------------- | ------------------------------------------------------------------------ |
| `DOCUMENT_STORAGE_PATH`                                   | Ruta absoluta, fuera del repositorio, para los documentos privados locales. |
| `DOCUMENT_STORAGE_DRIVER` (`local`)                       | `local` o `supabase` (solo demo).                                        |
| `SUPABASE_STORAGE_URL`, `SUPABASE_STORAGE_SECRET_KEY`, `SUPABASE_STORAGE_BUCKET`, `DOCUMENT_ENCRYPTION_KEY` | Solo con `supabase`.        |
| `EMAIL_RESEND_VALIDATION`, `EMAIL_AUTH_RESEND_DEV_APPROVED` (`false`) | Validación real de Resend; solo `APP_ENV=manual`.            |
| `MANUAL_CAPTURE_ENABLED` (`false`), `MANUAL_CAPTURE_OPERATOR_KEY`, `MANUAL_CAPTURE_RECIPIENTS`, `MANUAL_CAPTURE_TTL_MS`, `MANUAL_CAPTURE_MAX_ITEMS` | Captura de correos del entorno manual (solo `@example.test`). |

## Frontend

Toda variable `VITE_*` es **pública**: Vite la incrusta en el JavaScript del navegador. Nunca poner
contraseñas, claves ni tokens.

| Variable        | Obligatoria | Qué hace                                                                                         |
| --------------- | ----------- | ------------------------------------------------------------------------------------------------ |
| `VITE_API_URL`  | No          | URL base de la API. Vacía (recomendado en local): rutas relativas `/api/...` y proxy de Vite hacia `http://127.0.0.1:3000`. Si se define, debe ser `http(s)` absoluta y sin credenciales. |
| `VITE_APP_ENV`  | No          | Solo en `frontend/.env.manual` (`manual`); lo usa `npm run dev:manual`.                          |
