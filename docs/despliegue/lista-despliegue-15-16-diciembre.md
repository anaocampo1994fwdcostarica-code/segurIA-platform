# Lista de despliegue · 15–16 de diciembre

Estado: **no desplegado**. Nada de esta lista se ha ejecutado contra servicios remotos. Solo datos
sintéticos. Detalle de paneles y variables en [render-vercel-demo.md](render-vercel-demo.md) y
[supabase-demo.md](supabase-demo.md).

**Dominios de demostración:** las cuentas manuales locales conservan `@example.test`; las cuentas nuevas de la
demo remota usan `@demo.example.test` (la IA de demo admite ese subdominio). Ambos son dominios reservados.

## 1. Decisiones necesarias antes del día 15

| # | Decisión | Alternativa gratuita | Si no se decide |
| - | -------- | -------------------- | --------------- |
| D1 | Documentos PDF en demo | Bucket privado de Supabase (ADR 0029) | Cargas con 503: no se demuestran pólizas nuevas; mostrar M02/M09 en local |
| D2 | IA en demo | `LLM_PROVIDER=simulated` con `AI_DEMO_ENABLED=true` (sin costo) | Agentes deshabilitados; mostrar en local |
| D3 | IA real (DeepSeek) | No es gratuita; presupuesto ≤ 1 USD y validación del proveedor | Mantener simulada |
| D4 | Correo | Deshabilitado | Cuentas activadas a mano (paso 10) |
| D5 | n8n | Mostrarlo en local; no hay alojamiento gratuito estable contemplado | Workflows sin publicar |
| D6 | Uso académico de los planes gratuitos de Render, Vercel y Supabase | — | No desplegar |
| D7 | Aviso final real de la baja de cuenta (lo exige el enunciado) | Resend con remitente de pruebas hacia un único buzón controlado; exige autorización expresa | La baja no envía ningún correo: declarar el requisito como **no cumplido** |

La IA simulada se identifica en la interfaz; nunca presentarla como IA real.

## 2. Bloqueadores del código

| Bloqueador | Estado |
| ---------- | ------ |
| El rewrite documentado quitaba `/api` | Corregido (`vercel.json.example`) |
| Rutas del navegador sin `index.html` | Corregido en la plantilla |
| PDF bloqueados en demo | Alternativa implementada y apagada; falta prueba real (D1) |
| IA bloqueada en demo | Habilitación controlada preparada; apagada (D2) |
| Sin documentos legales ni consentimiento de IA en la base demo | Generador `scripts/demo-supabase/generar-sql-contenido.js` |
| Migraciones de Supabase atrasadas (20261210–20261213) | **Pendiente**: ejecutar en el paso 3 |
| Todos los usuarios comparten la IP del proxy (R117) | **Pendiente**: medir y ajustar `TRUST_PROXY` y `RATE_LIMIT_MAX` |
| Webhook de Resend y estado «entregado» | **Pendiente**: requiere URL pública y autorización |
| Respaldo remoto y recuperación desplegada (RNF-14) | **Pendiente** |

## 3. Día 15: base, backend y frontend

1. Integrar `Ana` → `develop` → `main` con CI en verde. Etiquetar el commit desplegado.
2. Respaldar la base demo (`pg_dump` con el migrador) y guardar el archivo fuera del repositorio.
3. `npm run db:demo:migrate:status` y después `npm run db:demo:migrate`.
4. Repetir `setup-demo-supabase.sql` si el verificador lo pide y ejecutar `verify-demo-supabase.sql`:
   todas las comprobaciones en `true`.
5. Generar, revisar y ejecutar en el SQL Editor el contenido sintético:
   `node scripts/demo-supabase/generar-sql-contenido.js > contenido-demo.sql` (guardarlo fuera de Git).
6. Crear el servicio en Render con las variables de la guía. TLS a la base con `verify-full` y CA.
7. `GET /api/health` y `GET /api/ready` deben responder 200.
8. Copiar `vercel.json.example` a `frontend/vercel.json` con el hostname real; PR y despliegue.
9. Fijar en Render `APP_PUBLIC_URL` y `CORS_ALLOWED_ORIGINS` con el dominio de Vercel.
10. Registrar cuentas `@demo.example.test` desde la interfaz y activarlas como dueño de las tablas
    (SQL Editor), revisando antes cuáles son:
    `UPDATE seguria.users SET status='active', email_verified_at=now() WHERE status='pending_email_verification' AND email LIKE '%@demo.example.test';`
    Gestor y administrador: `supabase-demo.md` (R107).

## 4. Día 16: verificación

| Área | Comprobación |
| ---- | ------------ |
| Transporte | HTTPS en ambos dominios; sin contenido mixto |
| Cookies | `__Secure-seguria_rt` y CSRF con `HttpOnly; Secure; SameSite=Strict; Path=/api/auth` |
| Origen y CSRF | Origen ajeno → 403; renovar sin token CSRF → rechazado |
| CORS | Todo el tráfico va por el mismo origen; la API no habilita credenciales entre orígenes |
| Límites | Revisar `RateLimit-Policy`; probar desde dos redes que no compartan contador antes de fijar `TRUST_PROXY` |
| Roles | Cada rol solo ve su portal; recurso ajeno → 404 |
| Integraciones | Panel de administración: deshabilitado o simulado, sin «operativo» sin evidencia |
| IA (si D2) | Cuenta sintética con consentimiento; cuenta ajena a `@example.test` o sus subdominios admitidos → rechazada |
| PDF (si D1) | Subir, descargar y borrar un PDF sintético; bucket privado; sin acceso anónimo |
| Arranque en frío | Render Free se suspende: abrir la demo unos minutos antes |
| Una instancia | No escalar: limitadores y concurrencia de IA están en memoria |

### Aviso final de la baja de cuenta (solo si se autoriza D7)

No ejecutar sin autorización expresa. Es una **excepción temporal** a D4 (correo deshabilitado), a la
comprobación de «Integraciones» y a «solo datos sintéticos»: un buzón real de pruebas queda en la base
demo y en Resend. Empieza y termina en la misma sesión. Detalle en
`docs/arquitectura/26-propuesta-baja-de-cuenta-programada.md` §8.1.

- [ ] Comprobar en el panel y la documentación de Resend que el remitente de pruebas puede escribir al buzón elegido (buzón dedicado a pruebas, sin datos de terceros).
- [ ] Configurar en Render `EMAIL_PROVIDER=resend`, `RESEND_API_KEY`, `EMAIL_FROM=SegurIA <onboarding@resend.dev>` (sin comillas; el valor `@example.test` de la guía no sirve) y `EMAIL_TEST_RECIPIENT` con ese buzón. La clave no se escribe en el repositorio ni en el chat.
- [ ] Registrar una cuenta desechable con ese mismo correo y activarla a mano. No llegará el correo de verificación (bloqueado por R43; es lo esperado). En el SQL Editor, sustituyendo la dirección en minúsculas y sin guardarla en la evidencia:
      `UPDATE seguria.users SET status='active', email_verified_at=now() WHERE status='pending_email_verification' AND email='<buzón de prueba>';`
- [ ] Eliminarla desde Mi cuenta → Seguridad y privacidad: la pantalla debe decir que se envió.
- [ ] Verificar la **recepción** en el buzón y el estado de entrega en Resend; «aceptado» no basta.
- [ ] Verificar `integration_logs` (`account_deletion`, `success`) y auditoría `account.deletion.notice` con detalle `sent`.
- [ ] Guardar la evidencia sin dirección, clave ni identificadores personales.
- [ ] Si el envío falla no hay reintento: repetir exige registrar otra cuenta.
- [ ] Volver a `EMAIL_PROVIDER=disabled`, restaurar `EMAIL_FROM`, quitar `EMAIL_TEST_RECIPIENT`, retirar la clave y revocarla.
- [ ] Declarar el límite: solo ese destinatario recibe correo y no hay reintento si el envío falla.

## 5. Respaldos y rollback

- Antes de cada cambio de base: volcado cifrado y guardado fuera del repositorio. El respaldo de la
  base **no incluye** los objetos del bucket ni las claves: copiarlos aparte.
- Backend o frontend: volver al despliegue anterior en el panel.
- Base: preferir corregir hacia delante. `migrate:undo --confirm=<ref>` revierte una migración; la de
  baja de cuenta y las de consumo de IA se niegan a revertir con datos.
- Suspender el servicio es el último recurso seguro.

## 6. Fuera de alcance del despliegue académico

Datos reales, producción comercial, dominio propio de correo, alta disponibilidad y validación
jurídica (Ley 8968), que sigue pendiente.

## Exposición de la API (comprobar sobre la URL desplegada)

Matriz en `docs/arquitectura/25-exposicion-de-la-api.md`.

- [ ] `NODE_ENV=production` y `APP_ENV=demo` configurados.
- [ ] `/api/docs/` y `/api/docs/openapi.json` responden 404.
- [ ] `/__manual/capture/verification` responde 404.
- [ ] `/api/internal/notifications/policy-renewals` responde 404 sin secreto (o 401 sin firma si n8n se activa).
- [ ] `/api/webhooks/resend` responde 404 mientras no se active.
- [ ] Una ruta privada sin sesión responde 401 y `/api/ready` no muestra datos de infraestructura.
- [ ] Antes de arrancar el backend nuevo, migrar hasta `20261215000001`.
