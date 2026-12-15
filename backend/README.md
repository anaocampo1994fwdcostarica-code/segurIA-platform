# SegurIA · Backend

API REST de SegurIA: Node.js 24 LTS, Express 5 (CommonJS), Sequelize 6 y PostgreSQL 17.
Arquitectura: `docs/arquitectura/08-arquitectura.md`. Modelo de datos (DER y diccionario):
`docs/arquitectura/22-modelo-de-datos.md`, regenerable con `node scripts/generate-data-dictionary.js`. Usuarios de base de datos: ADR 0014.

## Configuración local

### 1. PostgreSQL (una sola vez)

Ejecutar como superusuario `postgres` en una terminal interactiva. Pide las contraseñas con `\password`, sin escribirlas en comandos ni archivos:

```powershell
psql -U postgres -h 127.0.0.1 -f src/database/setup/setup-local.sql
```

Crea `seguria_dev`, `seguria_migrator` (estructura), `seguria_app` (solo datos) y el esquema `seguria_meta` (historial de migraciones, sin acceso para la app). **No volver a ejecutarlo** sobre una instalación existente.

### 2. Variables de entorno (archivos privados, excluidos de Git)

| Archivo           | Plantilla                 | Lo usa                   |
| ----------------- | ------------------------- | ------------------------ |
| `.env`            | `.env.example`            | Servidor y sequelize-cli |
| `.env.migrations` | `.env.migrations.example` | Solo sequelize-cli       |

El servidor **no arranca** si recibe `DB_MIGRATOR_USER` o `DB_MIGRATOR_PASSWORD`.

### 3. Instalar y migrar

```powershell
npm ci
npm run db:migrate
npm run db:seed        # datos SINTÉTICOS (Aseguradora Demo S.A.)
npm run dev
```

En desarrollo, el frontend se abre en `http://localhost:5173`; Vite reenvía
`/api` al backend local en `http://127.0.0.1:3000`. El backend continúa
escuchando solo en `127.0.0.1:3000` y `APP_PUBLIC_URL` debe ser
`http://localhost:5173` para que los enlaces de verificación y recuperación
usen el origen habitual. CORS acepta únicamente los dos orígenes loopback
explícitos, sin comodines.

## Scripts

En CI se reutilizan `lint`, `format:check`, `test:unit`, `test:integration`,
`db:test:migrate` y `db:test:seed` contra un PostgreSQL 17 efímero. El job no
usa las credenciales ni los archivos de entorno locales.

| Script                                                         | Qué hace                                                 |
| -------------------------------------------------------------- | -------------------------------------------------------- |
| `npm run dev`                                                  | Servidor con recarga automática (`node --watch`)         |
| `npm start`                                                    | Servidor                                                 |
| `npm run db:migrate` / `db:migrate:undo` / `db:migrate:status` | Aplicar / revertir la última / ver estado de migraciones |
| `npm run db:seed` / `db:seed:undo`                             | Ejecutar / revertir seeders sintéticos                   |

Nunca se usa `sequelize.sync()` (ni `force` ni `alter`): el esquema solo cambia mediante migraciones reversibles.

## Documentación de API

En desarrollo y pruebas, Swagger UI está disponible en
`http://127.0.0.1:3000/api/docs` y el contrato JSON en
`/api/docs/openapi.json`. Las rutas se deshabilitan automáticamente en
producción. El contrato fuente es `backend/openapi/seguria.openapi.json` y no
contiene credenciales ni datos reales.

## Endpoints

| Endpoint          | 200                                                                  | 503                                                                   |
| ----------------- | -------------------------------------------------------------------- | --------------------------------------------------------------------- |
| `GET /api/health` | `{"status":"ok"}`: el proceso HTTP responde (no consulta PostgreSQL) | —                                                                     |
| `GET /api/ready`  | `{"status":"ready","database":"ok"}`                                 | `{"status":"not_ready","database":"unavailable"}` (tiempo límite 3 s) |

Ninguna respuesta expone errores internos ni credenciales. El servidor solo escucha en `127.0.0.1` durante la fase local.

### Verificación de correo

`POST /api/auth/verify-email` consume un token únicamente mediante una acción
explícita POST y activa cuentas pendientes elegibles. `POST
/api/auth/resend-verification` responde `202` de forma genérica y aplica un
límite específico. El proveedor de correo está deshabilitado por defecto;
`simulated` es exclusivo de pruebas y `resend` exige `RESEND_API_KEY`, `EMAIL_TEST_RECIPIENT`, un
remitente y un dominio autorizados. No se realizan envíos reales con la
configuración predeterminada. El contrato detallado está en
`docs/arquitectura/19-verificacion-correo-electronico.md`.

## Pólizas y documentos (M02/M09)

Las migraciones `20261208000001` y `20261208000002` crean las tablas de documentos,
procesamiento acotado, productos, condiciones, pólizas y versiones. Ejecútelas con
los runners del entorno objetivo (`db:migrate`, `db:test:migrate` o
`db:manual:migrate`); no se ejecutan al arrancar el backend.

Las cargas PDF están limitadas a 15 MiB, 200 páginas y 1 000 000 de caracteres.
Los originales se guardan fuera del repositorio en un directorio privado por
`APP_ENV`; `DOCUMENT_STORAGE_PATH` opcional debe apuntar fuera del repositorio.
No se persiste el texto extraído ni se procesa OCR. Las cargas están deshabilitadas
para `demo` y producción hasta incorporar almacenamiento privado duradero.

Las operaciones con números de póliza requieren
`POLICY_NUMBER_ENCRYPTION_KEY` y `POLICY_NUMBER_HMAC_KEY`, ambas de 32 bytes
codificadas en Base64URL. Genere valores independientes con un CSPRNG, guárdelos
solo en el gestor de secretos del entorno y resguárdelos antes de usarlos: no se
registran, versionan ni muestran. La pérdida de la clave AES impide descifrar los
números; la rotación requiere un procedimiento coordinado para conservar búsquedas.

## Inteligencia artificial (fases 3 y 4)

La IA está **deshabilitada por defecto**. Configure en el `.env` local (nunca en el chat ni en GitHub):

- `LLM_PROVIDER=simulated`: respuestas de prueba identificadas, sin red ni costo.
- `LLM_PROVIDER=deepseek` y `DEEPSEEK_API_KEY`: modelo real, **solo con datos sintéticos**.
- Modelo: `LLM_MODEL=deepseek-flash`. Presupuesto global acumulado: `AI_BUDGET_USD` (con `0`, el valor por defecto, no se llama al proveedor).
- Límites: `AI_RATE_LIMIT_PER_MINUTE`, `AI_DAILY_LIMIT`, `AI_MAX_CONCURRENCY`, `AI_MAX_INPUT_TOKENS`, `LLM_MAX_TOKENS`, `LLM_TIMEOUT_MS`.
- Razonamiento del proveedor: desactivado en todas las decisiones de los agentes (ADR 0032).
- Límites por ejecución completa (delegaciones y reintentos incluidos): 10 llamadas, el doble de `AI_MAX_INPUT_TOKENS` de entrada, 24 576 tokens de salida y USD 0,10.
- Evaluación de agentes (simulada por defecto): `npm run eval` (`evals/README.md`).
- Consumo por agente y modelo: `SELECT agent, model, status, count(*), sum(charged_nano) / 1e9 AS usd FROM ai_provider_attempts GROUP BY 1,2,3;` Detalle en el ADR 0024.

Requiere las claves de póliza (de ellas se deriva el cifrado de resultados). Después de migrar:

- desarrollo: `npx sequelize-cli db:seed --seed 20261209000001-synthetic-ai-content.js`
- manual: `npm run db:manual:seed:ai`
- PDF ficticio para probar: `node scripts/synthetic-policy-pdf.js <ruta.pdf>`
