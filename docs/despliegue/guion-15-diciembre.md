# Guion de despliegue · 15 de diciembre

Estado: **preparación**. No se ha creado ningún servicio en Render ni en Vercel. Solo datos sintéticos.
Este guion complementa [render-vercel-demo.md](render-vercel-demo.md) y [supabase-demo.md](supabase-demo.md)
y, donde difieran (IA, PDF y correo), prevalece lo decidido el 14/12: bucket privado (ADR 0029),
DeepSeek con tope de 0,50 USD (ADR 0030) y Resend gratuito hacia un único buzón.

**Ningún secreto va al chat, a Git ni a este archivo.** Se copian del gestor de contraseñas al panel.

## 1. Variables de Render (backend)

Ajustes del servicio: rama `main`, Root Directory `backend`, runtime Node, build `npm ci`, start
`npm start`, plan Free, health check `/api/health`, Auto-Deploy **After CI Checks Pass**.
Una sola instancia. No definir `PORT` (lo da Render) ni ninguna `DB_MIGRATOR_*` (el servidor no arranca).

### Fijas (se pueden escribir tal cual)

```text
NODE_VERSION=24
NODE_ENV=production
APP_ENV=demo
HOST=0.0.0.0
DB_PORT=5432
DB_NAME=postgres
DB_SSL_MODE=verify-full
DB_POOL_MAX=5
DB_POOL_IDLE_MS=10000
DB_POOL_ACQUIRE_MS=10000
JWT_ISSUER=seguria-api
JWT_AUDIENCE=seguria-web
COOKIE_SECURE=true
MANUAL_CAPTURE_ENABLED=false
TRUST_PROXY=false
RATE_LIMIT_MAX=1000
DOCUMENT_STORAGE_DRIVER=supabase
LLM_PROVIDER=deepseek
LLM_MODEL=deepseek-flash
LLM_MAX_TOKENS=6144
AI_DEMO_ENABLED=true
AI_REAL_EXECUTION=automatic
AGENT_JOBS_ENABLED=true
AI_BUDGET_USD=0.50
AI_TOTAL_CAP_USD=0.50
AI_MAX_ATTEMPTS=1
AI_MAX_RUN_CALLS=10
AI_DAILY_LIMIT=20
AI_RATE_LIMIT_PER_MINUTE=5
AI_MAX_CONCURRENCY=2
EMAIL_PROVIDER=resend
EMAIL_FROM=SegurIA <onboarding@resend.dev>
AI_SHARED_LEDGER_FILE=
AI_EXTERNAL_LEDGER_FILE=
```

- `AI_SHARED_LEDGER_FILE=` y `AI_EXTERNAL_LEDGER_FILE=` van **vacías a propósito** (hallazgo del 15/12): si faltan, con
  `LLM_PROVIDER=deepseek` el backend usa por omisión un libro de gasto en un archivo local que **no existe en Render**
  y bloquea toda consulta de IA con «Se agotó el presupuesto…» sin haber gastado nada. Vacías, ese candado se apaga y
queda el control persistente en la base (`ai_budget`, `AI_BUDGET_USD`). Render admite valores vacíos.
- `AI_REAL_EXECUTION=automatic` (aprobado el 14/12): con `manual` no correrían CoverageAI,
  ExclusionAI ni DocumentCheck al ocurrir su evento. También retoma trabajos pendientes tras un
  reinicio. Lo limitan el tope de 0,50 USD y 12 ejecuciones automáticas por usuario cada 24 h.
- `LLM_MAX_TOKENS=6144` (aprobado el 14/12): es el máximo de PolicyReader; los demás usan 2048.
- `AI_DAILY_LIMIT=20` es **por usuario**; la concurrencia de 2 la comparten todos.
- `AI_DAILY_LIMIT` y `AI_RATE_LIMIT_PER_MINUTE` son obligatorias: sus valores por omisión (60 y 10)
  superan el máximo de la demo y el servidor no arranca.

### Propias del proyecto (no secretas)

| Variable | Valor |
| --- | --- |
| `SUPABASE_PROJECT_REF` | ref de 20 letras |
| `DB_HOST` | host del session pooler (Dashboard → Connect) |
| `DB_APP_USER` | `seguria_demo_app.<ref>` |
| `SUPABASE_STORAGE_URL` | `https://<ref>.supabase.co` |
| `SUPABASE_STORAGE_BUCKET` | `seguria-demo-documentos` |
| `APP_PUBLIC_URL` | URL de Vercel (primero un valor provisional `https://pendiente.example.test`) |
| `CORS_ALLOWED_ORIGINS` | la misma URL, sin barra final |

### Secretas (solo en el panel)

| Variable | De dónde sale |
| --- | --- |
| `DB_APP_PASSWORD` | gestor de contraseñas (rol `seguria_demo_app`) |
| `DB_SSL_CA_PEM` | CA de Supabase en una sola línea, ver abajo |
| `JWT_ACCESS_SECRET`, `CSRF_SECRET` | dos secretos distintos; generar y guardar en el gestor |
| `POLICY_NUMBER_ENCRYPTION_KEY`, `POLICY_NUMBER_HMAC_KEY` | dos más, distintos; van juntas o ninguna |
| `DOCUMENT_ENCRYPTION_KEY` | otro distinto, de **exactamente** 32 bytes |
| `SUPABASE_STORAGE_SECRET_KEY` | Supabase → Project Settings → API Keys → clave secreta |
| `DEEPSEEK_API_KEY` | panel de DeepSeek |
| `RESEND_API_KEY` | panel de Resend |
| `EMAIL_TEST_RECIPIENT` | tu correo; lo escribes solo tú en Render |

Generar un secreto de 32 bytes y copiarlo sin mostrarlo (repetir por cada variable):

```powershell
node -e "process.stdout.write(require('node:crypto').randomBytes(32).toString('base64url'))" | Set-Clipboard
```

CA en una línea, al portapapeles:

```powershell
(Get-Content "$env:LOCALAPPDATA\SegurIA\certs\supabase-prod-ca-2021.crt" -Raw) -replace "`r?`n", '\n' | Set-Clipboard
```

### Bloque .env para «Add from .env» (34 fijas + 7 del proyecto = 41 variables)

Render → servicio → **Environment** → **Add from .env** → pegar. Sin secretos. Como el repositorio es
público, el ref y el host de Supabase aparecen aquí como marcadores; los valores reales están en
`%LOCALAPPDATA%\SegurIA\demo\render-variables.env` (fuera del repositorio): abrirlo, copiar todo y pegar.

```text
NODE_VERSION=24
NODE_ENV=production
APP_ENV=demo
HOST=0.0.0.0
DB_PORT=5432
DB_NAME=postgres
DB_SSL_MODE=verify-full
DB_POOL_MAX=5
DB_POOL_IDLE_MS=10000
DB_POOL_ACQUIRE_MS=10000
JWT_ISSUER=seguria-api
JWT_AUDIENCE=seguria-web
COOKIE_SECURE=true
MANUAL_CAPTURE_ENABLED=false
TRUST_PROXY=false
RATE_LIMIT_MAX=1000
DOCUMENT_STORAGE_DRIVER=supabase
LLM_PROVIDER=deepseek
LLM_MODEL=deepseek-flash
LLM_MAX_TOKENS=6144
AI_DEMO_ENABLED=true
AI_REAL_EXECUTION=automatic
AGENT_JOBS_ENABLED=true
AI_BUDGET_USD=0.50
AI_TOTAL_CAP_USD=0.50
AI_MAX_ATTEMPTS=1
AI_MAX_RUN_CALLS=10
AI_DAILY_LIMIT=20
AI_RATE_LIMIT_PER_MINUTE=5
AI_MAX_CONCURRENCY=2
EMAIL_PROVIDER=resend
EMAIL_FROM=SegurIA <onboarding@resend.dev>
AI_SHARED_LEDGER_FILE=
AI_EXTERNAL_LEDGER_FILE=
SUPABASE_PROJECT_REF=<ref de 20 letras>
DB_HOST=<host del session pooler>
DB_APP_USER=seguria_demo_app.<ref>
SUPABASE_STORAGE_URL=https://<ref>.supabase.co
SUPABASE_STORAGE_BUCKET=seguria-demo-documentos
APP_PUBLIC_URL=https://pendiente.example.test
CORS_ALLOWED_ORIGINS=https://pendiente.example.test
```

- Después de importar, comprobar que `EMAIL_FROM` quedó sin comillas añadidas y que son 41 variables (las dos del libro de gasto vacías).
- `SUPABASE_STORAGE_URL` debe ser exactamente `https://<ref>.supabase.co`; si no, el servidor no arranca.
- Las 11 secretas (tabla anterior) se añaden **una a una** a mano. **No** definir `PORT`, `DB_MIGRATOR_*`,
  `AUTOMATION_HMAC_SECRET` ni `RESEND_WEBHOOK_SECRET` (las dos últimas apagan sus rutas por diseño).
- La llave de DeepSeek la provee el curso y su saldo es compartido: el tope de 0,50 USD solo cuenta el gasto de
  esta instalación (riesgo R140).

## 2. Variables de Vercel (frontend)

Ajustes: rama de producción `main`, Root Directory `frontend`, Framework Vite, install `npm ci`,
build `npm run build`, salida `dist`, Node 24.x.

**Ninguna variable ni secreto.** `VITE_API_URL` se deja sin definir (rutas relativas `/api`).

## 3. Plantilla de `vercel.json`

Ya está lista en [vercel.json.example](vercel.json.example). Se copia como `frontend/vercel.json`
cambiando solo `REEMPLAZAR-HOSTNAME-RENDER`:

```json
{
  "rewrites": [
    { "source": "/api/:path*", "destination": "https://REEMPLAZAR-HOSTNAME-RENDER.onrender.com/api/:path*" },
    { "source": "/((?!api/).*)", "destination": "/index.html" }
  ]
}
```

El archivo tiene que llegar a `main` por PR (`fix/vercel-rewrite` → `develop` → `main`).

## 4. Bucket privado (ADR 0029)

1. Supabase → Storage → **New bucket**: `seguria-demo-documentos`, **Public desactivado**.
2. Límite de tamaño: 16 MB (la aplicación admite PDF de 15 MB y añade 32 bytes al cifrar).
3. **No restringir tipos MIME** a PDF: se sube cifrado como `application/octet-stream`.
4. No crear políticas de acceso: solo entra el backend con la clave secreta.
5. Generar `DOCUMENT_ENCRYPTION_KEY` y guardarla en el gestor. **Si se pierde, los PDF son ilegibles.**
6. El backend comprueba al arrancar que el bucket existe y es privado; si no, no arranca.
7. Prueba real (nunca hecha): subir, abrir y borrar un PDF sintético; comprobar que sin sesión no se
   puede descargar. El ADR 0029 sigue «Propuesto» hasta registrar esta evidencia.

## 5. Antes de empezar

- [x] PR 1, 2 y 3 fusionados; `main` (`3ad2dc5`, con la letra g y el respaldo) con CI en verde (corrida 160).
- [x] Supabase: respaldo cifrado y 58 de 58 migraciones (14/12).
- [x] `verify-demo-supabase.sql` terminó con código 0 el 15/12: consulta 1 con 22 de 22 en `t`, consulta 3
      con 16 de 16 en `t`, una membresía «implícita del creador (PG16+)» aceptable.
- [x] Bucket `seguria-demo-documentos`: privado, límite de 16 MB, sin políticas (se creó público por error y se
      corrigió antes de subir cualquier archivo). El ADR 0029 sigue «Propuesto» hasta la prueba real del apartado 4.
- [x] Secretos internos de Render generados y guardados en el Administrador de credenciales de Windows
      (`SegurIA.Demo.*`, ver 6.2); `DB_APP_PASSWORD` importada desde `.env.demo`.
- [x] Cuentas: Render (proyecto «SegurIA»), Resend con su API key y la llave de DeepSeek provista por el curso.
- [ ] Contenido sintético cargado (6.3).
- [ ] Confirmado el uso académico de los planes gratuitos.

## 6. Paso a paso

| # | Tú, en el panel | Yo | Autorizas |
| - | --------------- | -- | --------- |
| 1 | Crear el bucket (apartado 4) | Reviso la configuración que me describas | Crear el bucket |
| 2 | Render → New Web Service, repositorio y rama `main`; pegar variables | Te dicto el orden y reviso nombres | Crear el servicio |
| 3 | Desplegar | Compruebo `/api/health` y `/api/ready` (200) | El primer despliegue |
| 4 | Pasarme el hostname `*.onrender.com` (no es secreto) | Preparo `frontend/vercel.json` y la rama | Push y los dos PR |
| 5 | Vercel → importar el repositorio (apartado 2) | Compruebo que carga y que `/api/health` responde por Vercel | Crear el proyecto |
| 6 | Render: poner la URL de Vercel en `APP_PUBLIC_URL` y `CORS_ALLOWED_ORIGINS` | Compruebo origen propio y rechazo de uno ajeno | Redesplegar |
| 7 | Registrar `daniela@demo.example.test` desde la web y ejecutar la activación | Te doy el `UPDATE` exacto | El `UPDATE` |
| 8 | Entrar como Daniela, aceptar el consentimiento de IA | Guío los datos de demo (apartado 7) | — |
| 9 | Revisar el saldo en DeepSeek | Verifico roles, límites, cookies y consola | Cada llamada de prueba a DeepSeek |

Activación de la cuenta (SQL Editor, revisar antes con un `SELECT`):

```sql
UPDATE seguria.users SET status='active', email_verified_at=now()
 WHERE status='pending_email_verification' AND email='daniela@demo.example.test';
```

No llegará el correo de verificación: solo se envía a `EMAIL_TEST_RECIPIENT`. Con
`onboarding@resend.dev`, ese buzón debe ser el de tu propia cuenta de Resend.

## 6.1 Render → New → Web Service: campos exactos

1. **New +** → **Web Service** → pestaña **Public Git Repository** → pegar
   `https://github.com/anaocampo1994fwdcostarica-code/segurIA-platform` → **Connect**.
2. Completar (el resto, por omisión):

| Campo | Valor |
| --- | --- |
| Name | `seguria-demo-api` (el hostname será `<name>.onrender.com`; si está tomado, Render añade un sufijo) |
| Project / Environment | proyecto «SegurIA» / Production |
| Language | Node |
| Branch | `main` |
| Region | Oregon (US West), la más cercana a Supabase (us-west-2) |
| Root Directory | `backend` |
| Build Command | `npm ci` |
| Start Command | `npm start` |
| Instance Type | Free |
| Environment Variables | **Add from .env** (41 variables) y luego las 11 secretas, una a una |
| Health Check Path (Advanced) | `/api/health` |
| Auto-Deploy (Advanced) | **After CI Checks Pass** si aparece; con un repositorio añadido por URL pública puede no estar disponible: en ese caso **Off** y desplegar a mano |

3. **No pulsar «Deploy Web Service»** hasta tener la autorización expresa de la responsable (el primer despliegue es
   un cambio remoto). Una sola instancia. Sin Pre-Deploy Command, sin Docker.
4. Tras desplegar: comprobar `https://<hostname>.onrender.com/api/health` y `/api/ready` (200).
   Si el servidor no arranca, el registro (**Logs**) nombra la variable inválida, nunca su valor.

## 6.2 Secretos internos: `render-secret.ps1`

Los cinco secretos internos (`JWT_ACCESS_SECRET`, `CSRF_SECRET`, `POLICY_NUMBER_ENCRYPTION_KEY`,
`POLICY_NUMBER_HMAC_KEY`, `DOCUMENT_ENCRYPTION_KEY`) viven en el Administrador de credenciales con el prefijo
`SegurIA.Demo.`. El script está **fuera del repositorio**, en `%LOCALAPPDATA%\SegurIA\scripts\render-secret.ps1`,
nunca imprime valores y no sobrescribe sin preguntar:

```powershell
$s = "$env:LOCALAPPDATA\SegurIA\scripts\render-secret.ps1"
& $s status                          # qué hay guardado, sin valores
& $s verify                          # formato y unicidad, sin valores
& $s copy JWT_ACCESS_SECRET          # al portapapeles; pegar en el gestor y en Render; Enter lo borra
& $s copy DB_APP_PASSWORD            # ídem
```

Formato exigido por `env.js`: base64url sin relleno, 32 bytes (43 caracteres), con mayúsculas y minúsculas y al
menos 16 símbolos distintos; `DOCUMENT_ENCRYPTION_KEY` de exactamente 32 bytes y distinta de las demás.
**Si se pierde `DOCUMENT_ENCRYPTION_KEY`, los PDF son ilegibles.** Borrar después el historial del portapapeles
(Win+V). Las claves externas (DeepSeek, Resend y la **Secret key** de Supabase en Project Settings → API Keys)
se copian a mano desde sus paneles a Render.

## 6.3 Contenido sintético de la demostración (documentos legales y consentimiento de IA)

El SQL ya está generado (sin conexión a ninguna base) en `%LOCALAPPDATA%\SegurIA\demo\contenido-demo.sql`:
24 líneas, dentro de `BEGIN … COMMIT`, con 4 documentos legales y sus 4 versiones, 1 fuente de conocimiento y 3
artículos ficticios; todos con `ON CONFLICT DO NOTHING` (se puede repetir sin duplicar). Para regenerarlo, desde
`backend`: `node scripts/demo-supabase/generar-sql-contenido.js > contenido-demo.sql` y revisarlo.

**Forma recomendada (psql con el rol de la aplicación, que tiene INSERT/UPDATE en esas tablas; `verify-demo-supabase.sql`
lo comprueba).** El rol `postgres` del SQL Editor no es miembro del migrador, así que puede recibir
«permission denied for table». Desde `backend\`, en PowerShell:

```powershell
$psql = "C:\Program Files\PostgreSQL\17\bin\psql.exe"
$env:PGSSLMODE = "verify-full"
$env:PGSSLROOTCERT = "$env:LOCALAPPDATA\SegurIA\certs\supabase-prod-ca-2021.crt"
$env:PGHOST = "<host del session pooler>"
$env:PGPORT = "5432"
$env:PGDATABASE = "postgres"
$env:PGUSER = "seguria_demo_app.<ref>"
& $psql -v ON_ERROR_STOP=1 -f "$env:LOCALAPPDATA\SegurIA\demo\contenido-demo.sql"   # pide la contraseña
$LASTEXITCODE   # debe ser 0
```

- La contraseña se pega cuando psql la pide: `& $s copy DB_APP_PASSWORD` en otra ventana (6.2).
- Verificación (mismo rol, solo lectura):
  `& $psql -c "SELECT (SELECT count(*) FROM seguria.legal_documents) AS docs, (SELECT count(*) FROM seguria.legal_document_versions) AS versiones, (SELECT count(*) FROM seguria.knowledge_sources) AS fuentes, (SELECT count(*) FROM seguria.knowledge_articles) AS articulos;"`
  Esperado: 4, 4, 1 y 3.
- Al terminar: `Remove-Item Env:PGSSLMODE, Env:PGSSLROOTCERT, Env:PGHOST, Env:PGPORT, Env:PGDATABASE, Env:PGUSER`.
- **Alternativa:** pegar el contenido del archivo en el SQL Editor (`Get-Content -Raw <archivo> | Set-Clipboard`). Si
  responde «permission denied», usar la forma recomendada. Es una operación remota: requiere autorización.
- La misma advertencia aplica al `UPDATE` de activación del paso 7 de la tabla anterior: ejecutarlo igual, con psql
  y el rol de la aplicación, si el SQL Editor no tiene permisos.

## 7. Datos de demo (desde la interfaz)

1. Daniela (Daniela Mora Rojas) → «Analizar mi póliza»: subir
   `docs/demo/Poliza_SegurVida_Medico_Integral_Empresarial_v1.0_2026-12-12.pdf`.
2. Revisar y confirmar los datos, incluidos número de póliza y vigencia; dejarlos como en el entorno local
   (versión confirmada con vigencia 01/01/2027).
   Para probar atenciones en fechas actuales (sin la advertencia «fuera de vigencia»), usar la variante
   `docs/demo/Poliza_SegurVida_Medico_Integral_Empresarial_v1.0_2026-12-12_vigencia-2026-07-01.pdf`: mismo contenido,
   montos y cláusulas; vigencia 01/07/2026–30/06/2027 (se genera con `backend/scripts/shift-demo-policy-validity.js`).
   Subirla como **versión nueva** vuelve a ejecutar PolicyReader y, tras confirmar, CoverageAI y ExclusionAI (ADR 0034).
3. **Daniela vincula su póliza** (detalle de la póliza → «Vincular con mi aseguradora», ADR 0040): elegir
   «SegurVida Costa Rica S.A. (ficticia) · Médico Integral Empresarial», leer qué se comparte y qué no, marcar el
   consentimiento y confirmar. Requiere la aseguradora, el producto y los proveedores de la sección 7 bis y que la rama
   `feature/vincular-aseguradora` ya esté desplegada. Sin este paso la póliza queda «Sin aseguradora vinculada» y
   Red de atención no muestra proveedores. Se puede revocar con «Desvincular» (queda auditado).
4. «Mis reembolsos» → crear el trámite **«Hospitalización»** con sus requisitos y dejar al menos uno faltante.
5. Comprobar un caso de «Estimar costos» y una pregunta a SeguroChat.

## 7 bis. Cuentas de personal de la demo (Administrador y Gestor)

El registro público solo crea `insured`. El personal se crea así, sin saltar validaciones (ADR 0028, R107):

| Cuenta | Nombre sintético | Rol final |
| ------ | ---------------- | --------- |
| `admin.demo@example.test` | Laura Jiménez Vargas | `platform_admin` |
| `gestor.demo@example.test` | Carlos Solís Méndez | `insurer_manager` de «SegurVida Costa Rica S.A. (ficticia)» |

1. **Contraseñas.** Se generan con `%LOCALAPPDATA%\SegurIA\scripts\staff-secret.ps1 generate` (43 caracteres, aleatorias) y viven
   en el Administrador de credenciales como `SegurIA.Demo.<correo>`. El script no está en el repositorio, no imprime valores y no
   sobrescribe. Para copiar una sin mostrarla: `staff-secret.ps1 copy <correo>` (limpia el portapapeles al pulsar Enter).
2. **Registro** por la API pública (`POST /api/auth/register`, solo términos y aviso de privacidad; sin consentimiento opcional).
   Las dos cuentas nacen `insured` y `pending_email_verification`. Responde 202 aunque la cuenta ya exista.
3. **Verificar el correo** (no llega correo a `example.test`), con el rol de la aplicación `seguria_demo_app`, que ya hace esta
   actualización en la aplicación. La guarda revierte si no afecta exactamente 2 filas:
   ```sql
   DO $ DECLARE n integer; BEGIN
     UPDATE seguria.users SET status='active', email_verified_at=now()
      WHERE status='pending_email_verification' AND email IN ('admin.demo@example.test','gestor.demo@example.test');
     GET DIAGNOSTICS n = ROW_COUNT;
     IF n <> 2 THEN RAISE EXCEPTION 'Se esperaban 2 filas y se afectaron %', n; END IF;
   END $;
   ```
   El SQL Editor de Supabase (rol `postgres`) **no** sirve: no tiene `UPDATE` sobre las tablas de `seguria` (`42501`).
4. **Ascender solo al administrador, con el migrador `seguria_demo_migrator`.** `user_roles` es la fuente de verdad y
   `users.role` es una copia que sincroniza el disparador `user_roles_sync_copy`; escribir `users.role` falla con `SG002`. Solo el
   dueño de las tablas puede conceder `platform_admin` (R107). Guarda de exactamente 1 fila:
   ```sql
   UPDATE seguria.user_roles SET role_code='platform_admin'
    WHERE role_code='insured'
      AND user_id=(SELECT id FROM seguria.users WHERE email='admin.demo@example.test' AND status='active' AND role='insured');
   ```
   Este paso **no deja fila en `audit_logs`** (lo hace el migrador, no la aplicación): es el alta controlada del ADR 0028.
5. **Aseguradora, gestor y producto por la API, con un único login de `admin.demo` y uno de `gestor.demo`** (15/12/2026):
   1. `admin.demo`: `POST /api/admin/organizations` con «SegurVida Costa Rica S.A. (ficticia)» y `DEMO-0002`. Su nombre coincide con el
      del PDF de la póliza de Daniela; «Aseguradora Demo S.A.» (`DEMO-0001`, del seeder local) ya no se usa en la demo.
   2. `admin.demo`: `PUT /api/admin/users/<id>/access` con `insurer_manager` y la organización nueva. La aplicación audita
      `access.user_updated` y revoca las sesiones del gestor, por lo que el login de `gestor.demo` va **después**.
   3. `gestor.demo`: `POST /api/organizations/current/insurance-products` con `medical`, «Médico Integral Empresarial» y `MIE-2026`.
   4. `admin.demo`: `PATCH /api/admin/organizations/<id de DEMO-0001>` con `{"isActive":false}`, después del paso 2.
   5. Proveedores sintéticos de la organización: `node scripts/demo-supabase/generar-sql-proveedores.js > proveedores-demo.sql`,
      revisar y ejecutar con el rol de la aplicación como en 6.3 (es un cambio remoto: requiere autorización).
6. **Comprobaciones con un único login de `gestor.demo`** (el límite de intentos es compartido; R141): su organización responde 200,
   una organización ajena 404, `/api/admin/*` 403 y `/api/policies` 403. La auditoría muestra `auth.registered`, `auth.login` y
   `access.user_updated` con organización.

Los scripts de apoyo (registro, SQL, comprobaciones) se ejecutan desde una carpeta temporal y no guardan secretos.

## 8. Si algo falla

- Parar y no improvisar. Render y Vercel permiten volver al despliegue anterior.
- IA: poner `AI_REAL_EXECUTION=off` y redesplegar detiene el gasto.
- **Libro de gasto en archivo:** no se usa en Render (`AI_SHARED_LEDGER_FILE` y `AI_EXTERNAL_LEDGER_FILE` vacías). El presupuesto que
  cuenta es el de la base (`ai_budget`), que sobrevive a los reinicios. Sin esas variables, el candado falla cerrado (ver abajo).

### Diagnóstico de «Se agotó el presupuesto disponible para consultas con IA»

Ese mensaje es el código `AI_BUDGET_EXHAUSTED` (HTTP 429) de `budget.service.js`, y **no siempre significa saldo agotado**. Tres causas:
(a) el libro compartido en archivo no se puede leer, bloquear o escribir (falla cerrado, **antes** de tocar la base);
(b) la reserva no cabe bajo `AI_BUDGET_USD` en `ai_budget`; (c) el libro externo existe pero es ilegible. El límite diario muestra otro
mensaje («Alcanzó el límite diario…») y un error del proveedor, «Proveedor no disponible…».

Cómo distinguirlas, en solo lectura y con el rol `seguria_demo_app` (apartado 6.3):

```sql
SELECT committed_nano FROM seguria.ai_budget;                              -- gasto comprometido
SELECT status, count(*), sum(charged_nano) FROM seguria.ai_provider_attempts GROUP BY status;  -- intentos al proveedor
SELECT status, error_code, count(*), max(created_at) FROM seguria.ai_interactions GROUP BY 1, 2;
```

Si `ai_budget` está en 0, no hay filas en `ai_provider_attempts` y `ai_interactions` muestra `AI_BUDGET_EXHAUSTED`, el rechazo ocurrió
**antes** de la base y de DeepSeek: es la causa (a). Los registros de Render no muestran el motivo, porque el código lo oculta.
- Base: corregir hacia delante; no usar `migrate:undo` sin autorización.
- Render Free se suspende tras 15 minutos: abrir la demo unos minutos antes.
