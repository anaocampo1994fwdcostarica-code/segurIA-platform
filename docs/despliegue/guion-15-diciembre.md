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
```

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

- [x] PR 1, 2 y 3 fusionados; `main` (`822de6e`) contiene las correcciones, con CI en verde.
- [x] Supabase: respaldo cifrado y 58 de 58 migraciones (14/12).
- [ ] Ejecutar `verify-demo-supabase.sql`: todo en `t`.
- [ ] PR de la letra g a `develop` y `main`, si debe verse en la demo.
- [ ] Contenido sintético cargado (documentos legales y consentimiento de IA):
      `node scripts/demo-supabase/generar-sql-contenido.js` desde `backend`, revisar y ejecutar en el SQL Editor.
- [ ] Cuentas de DeepSeek (recarga mínima) y Resend (plan gratuito) creadas.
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

## 7. Datos de demo (desde la interfaz)

1. Daniela (Daniela Mora Rojas) → «Analizar mi póliza»: subir
   `docs/demo/Poliza_SegurVida_Medico_Integral_Empresarial_v1.0_2026-12-12.pdf`.
2. Revisar y confirmar los datos, incluidos número de póliza y vigencia; dejarlos como en el entorno local
   (versión confirmada con vigencia 01/01/2027).
3. «Mis reembolsos» → crear el trámite **«Hospitalización»** con sus requisitos y dejar al menos uno faltante.
4. Comprobar un caso de «Estimar costos» y una pregunta a SeguroChat.

## 8. Si algo falla

- Parar y no improvisar. Render y Vercel permiten volver al despliegue anterior.
- IA: poner `AI_REAL_EXECUTION=off` y redesplegar detiene el gasto.
- El libro de gasto en archivo se pierde al reiniciar Render; el presupuesto registrado en la base se conserva.
- Base: corregir hacia delante; no usar `migrate:undo` sin autorización.
- Render Free se suspende tras 15 minutos: abrir la demo unos minutos antes.
