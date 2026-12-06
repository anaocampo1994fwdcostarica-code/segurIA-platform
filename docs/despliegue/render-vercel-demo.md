# Preparación de despliegue demo · Render + Vercel

Estado: preparación documental; no se han creado servicios ni publicado la aplicación.
Rama de referencia: `Ana`.

## Decisión de arquitectura

- **Render Web Service:** backend Node/Express, con directorio raíz del servicio `backend`.
- **Vercel Static Site:** frontend Vite, con directorio raíz del proyecto `frontend`.
- **Supabase demo:** PostgreSQL remoto ya preparado; el backend usa únicamente
  `seguria_demo_app`, TLS `verify-full` y el pooler de sesión. El migrador no se configura
  como usuario permanente del backend.
- El navegador usa el dominio público de Vercel. Vercel debe reescribir `/api/:path*`
  hacia el hostname HTTPS real de Render; así las solicitudes permanecen bajo el origen
  público del frontend y el backend valida ese origen exacto.

No se añade todavía `vercel.json`: el destino de rewrite depende del hostname real que
Render asignará al servicio. No se debe versionar un destino ficticio ni introducir un
hostname manualmente antes de crear el servicio.

## Compatibilidad confirmada

Render ofrece Web Services gratuitos, pero los suspende tras 15 minutos sin tráfico y el
arranque posterior puede tardar aproximadamente un minuto. El filesystem es efímero y el
plan Free no debe tratarse como producción. Render recomienda escuchar en `0.0.0.0` y en
`PORT`; el código demo ya lo exige mediante `HOST=0.0.0.0` y `PORT` dinámico.

Vercel Hobby es gratuito para proyectos personales/no comerciales y permite integración
Git, despliegues automáticos y proyectos privados según la cuenta conectada. La entrega
académica debe mantenerse dentro de ese uso permitido y de sus límites de uso.

Ambas plataformas documentan Node 24 como disponible/default vigente. Se debe seleccionar
Node `24.x` en ambos paneles; el repositorio declara Node `>=24`, por lo que conviene fijar
la versión del panel para evitar cambios automáticos inesperados.

Referencias oficiales consultadas:

- [Render Free](https://render.com/docs/free)
- [Render Node.js version](https://render.com/docs/node-version)
- [Render health checks](https://render.com/docs/health-checks)
- [Render environment variables](https://render.com/docs/environment-variables)
- [Vercel Hobby](https://vercel.com/docs/plans/hobby)
- [Vercel Node.js versions](https://vercel.com/docs/functions/runtimes/node-js/node-js-versions)
- [Vercel rewrites](https://vercel.com/docs/routing/rewrites)

## Configuración de Render

Crear un **Web Service** desde el repositorio privado conectado, seleccionando la rama
`Ana` y sin activar despliegues de otras ramas.

Valores del panel:

| Campo | Valor |
| --- | --- |
| Root Directory | `backend` |
| Runtime | Node |
| Node version | `24.x` |
| Build command | `npm ci` |
| Start command | `npm start` |
| Plan | Free |
| Health check path | `/api/health` |

El servicio debe recibir `PORT` de Render y no fijar un puerto manual. `HOST=0.0.0.0`
es obligatorio para Render. No ejecutar migraciones ni seeders desde Build o Start.

Variables requeridas, introducidas únicamente en el panel de Render:

```text
NODE_ENV=production
APP_ENV=demo
HOST=0.0.0.0
PORT=(lo proporciona Render; no sobrescribir)
SUPABASE_PROJECT_REF=<ref de 20 letras>
DB_HOST=<session-pooler host real>
DB_PORT=5432
DB_NAME=postgres
DB_APP_USER=seguria_demo_app.<ref>
DB_APP_PASSWORD=<secreto existente del rol app>
DB_SSL_MODE=verify-full
DB_SSL_CA_PEM=<PEM de la CA con saltos como \n>
DB_POOL_MAX=5
DB_POOL_IDLE_MS=10000
DB_POOL_ACQUIRE_MS=10000
APP_PUBLIC_URL=https://<dominio-publico-vercel>
CORS_ALLOWED_ORIGINS=https://<dominio-publico-vercel>
EMAIL_PROVIDER=disabled
EMAIL_FROM=SegurIA <no-reply@example.test>
JWT_ACCESS_SECRET=<secreto independiente>
CSRF_SECRET=<secreto independiente y distinto>
JWT_ISSUER=seguria-api
JWT_AUDIENCE=seguria-web
COOKIE_SECURE=true
MANUAL_CAPTURE_ENABLED=false
TRUST_PROXY=false
```

`TRUST_PROXY=false` es la configuración inicial conservadora. Solo se cambiará a un
número de saltos o lista IP/CIDR explícita después de observar la topología efectiva
Render ← Vercel y validarla; nunca se usará `true`.

La CA se traslada de forma segura copiando el contenido desde el gestor de secretos o
archivo local protegido al campo `DB_SSL_CA_PEM`; no se pega en Git, chat, logs ni esta
documentación. Las contraseñas de Supabase se copian desde el gestor de contraseñas y no
se regeneran durante este paso.

## Configuración de Vercel

Crear el proyecto desde el repositorio conectado, seleccionando la rama `Ana`.

| Campo | Valor |
| --- | --- |
| Root Directory | `frontend` |
| Framework | Vite |
| Install command | `npm ci` |
| Build command | `npm run build` |
| Output directory | `dist` |
| Node version | `24.x` |

No se requieren secretos en Vercel. `VITE_API_URL` debe permanecer vacío para que el
frontend use rutas relativas `/api`. Después de conocer el hostname Render, configurar en
Vercel un rewrite equivalente a:

```json
{
  "source": "/api/:path*",
  "destination": "https://<hostname-real-render>/:path*"
}
```

Debe configurarse mediante `vercel.json` aprobado o la configuración equivalente del
panel, sustituyendo el placeholder por el hostname real. No desplegar mientras exista el
placeholder.

## Orden exacto

1. Confirmar que el uso académico cumple las condiciones del plan gratuito.
2. Autorizar la conexión de GitHub en Render y Vercel.
3. Crear el Web Service de Render en la rama `Ana`, sin desplegar aún si el panel permite
   guardar antes de iniciar.
4. Introducir variables Render sin mostrarlas ni almacenarlas en archivos del repositorio.
5. Desplegar Render y comprobar `/api/health` y `/api/ready`.
6. Copiar el hostname HTTPS real de Render y preparar el rewrite de Vercel.
7. Crear/configurar Vercel con root `frontend`, Node 24.x y `VITE_API_URL` vacío.
8. Configurar el rewrite `/api` con el hostname real de Render.
9. Actualizar en Render `APP_PUBLIC_URL` y `CORS_ALLOWED_ORIGINS` con el dominio Vercel
   definitivo; redeploy controlado.
10. Validar cookies `HttpOnly; Secure; SameSite=Strict`, Origin exacto, CSRF, health,
    readiness y enlaces sintéticos. Mantener correo deshabilitado.

## Validación y rollback

Validar primero `GET /api/health`, después `GET /api/ready`, CORS exacto desde el dominio
Vercel, rechazo de un origen externo, cookies y CSRF con una cuenta sintética. No enviar
correos ni ejecutar migraciones.

Si falla Render, conservar la versión previa mediante el rollback del servicio y corregir
solo la configuración causante. Si falla Vercel, volver al deployment anterior y retirar
el rewrite defectuoso. Supabase no se modifica durante estos rollbacks.

La validación de localhost quedó cerrada el 2026-12-06: frontend, proxy, health, readiness,
Origin y rechazo de origen externo fueron comprobados; el backend se detuvo al finalizar.
