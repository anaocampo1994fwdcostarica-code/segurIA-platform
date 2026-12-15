# Plan de preparación pública: Render + Supabase

Fecha de revisión: 2026-12-10. Estado: preparación técnica y documental. No se crearon servicios, no se conectó GitHub, no se desplegó, no se modificó Supabase y no se contrataron planes.

## Decisión de arquitectura

Usar **Render Static Site** para React/Vite, **Render Web Service** para Express y el proyecto Supabase ya configurado para PostgreSQL. El navegador debe llamar a `/api` en el mismo origen público del sitio; una regla de rewrite de Render enviará esas rutas al servicio API. Esto mantiene el patrón de rutas relativas que ya usa la app y permite las cookies de sesión `SameSite=Strict` con `credentials: same-origin`.

```mermaid
flowchart LR
  Browser[Navegador del profesor] -->|HTTPS, mismo origen /api| Static[Render Static Site\nReact + Vite]
  Static -->|rewrite /api/*| API[Render Web Service\nExpress, Node 24]
  API -->|PostgreSQL TLS verify-full\nSupavisor session pooler :5432| DB[(Supabase PostgreSQL)]
  API -->|Storage API\nAES-256-GCM, bucket privado| Files[(Supabase Storage)]
  API -.->|desactivado hasta autorización| DeepSeek[DeepSeek]
  API -.->|desactivado o pendiente de dominio| Resend[Resend]
  N8N[n8n privado, alternativa pendiente] -->|HMAC sobre HTTPS| API
```

No recomiendo poner la URL de la API directamente en `VITE_API_URL` con dos orígenes distintos: el cliente usa `credentials: same-origin`, las cookies no se compartirían y el CORS actual no admite credenciales ni la cabecera CSRF. El rewrite evita ese cambio de autenticación. La regla final requiere el hostname asignado al servicio API; por eso no añadí un `render.yaml` con un destino ficticio. Se puede versionar la plantilla cuando exista ese hostname o se confirme un dominio propio.

## Inventario local confirmado

| Elemento | Evidencia local | Estado y límite |
| --- | --- | --- |
| Proyecto Supabase | `backend/.env.demo` y `.env.demo.migrations` apuntan al proyecto descrito como `seguria-platform` en ADR 0020, región AWS us-west-2/Oregon. El identificador se omite aquí. | Configuración local presente; la conectividad y el estado remoto de migraciones no quedaron comprobados en esta revisión. |
| PostgreSQL | Sequelize y `pg`; conexión demo configurada por Supavisor session pooler, puerto 5432, TLS `verify-full`, CA y rol de aplicación separado del migrador. `seguria_dev` y `seguria_manual` son conexiones locales. | PostgreSQL es el único servicio Supabase que usa la aplicación actualmente. No se encontró Supabase Auth ni dependencia `supabase-js`. |
| Supabase Storage | Adaptador servidor usa Storage REST con `fetch`, cifra los objetos con AES-256-GCM, exige bucket privado al arrancar y no entrega URLs públicas o firmadas al navegador. | El adaptador existe, pero el `.env.demo` actual no configura bucket/clave Storage ni selecciona ese driver. Al faltar la selección, queda `local`; en `APP_ENV=demo` la escritura local no está habilitada. **La carga de documentos en producción no está lista.** |
| Autenticación | JWT de acceso, refresh en cookie `HttpOnly`, CSRF doble envío; roles propios. | No migrar a Supabase Auth. La configuración segura depende del proxy HTTPS y del origen final. |
| Documentos | PDF e imágenes se almacenan en el proveedor elegido; `DOCUMENT_STORAGE_PATH` fuera del repo para local. Límite actual 15 MB, verificación de tipo/firma/hash. | En un Web Service Render el sistema de archivos normal es efímero. Se debe activar el bucket privado Supabase Storage antes de aceptar cargas. |
| n8n | Tres JSON de workflow, Docker Compose 3.4.5, loopback local, volumen y clave fuera del repo. Los workflows están `active: false`, con horario `America/Costa_Rica`; llaman `host.docker.internal:3001`. | Se ensayaron ejecuciones manuales con datos sintéticos. No se validaron horarios publicados ni un host externo; las URLs actuales no sirven en producción. |
| Correo | `EMAIL_PROVIDER=disabled` en demo actual; integración Resend está en el código. | No se debe cambiar hasta verificar dominio remitente, límites, webhooks y política de notificaciones. |
| DeepSeek | Claves no se muestran ni se copian; demo no habilita IA por defecto. | Mantener `LLM_PROVIDER=disabled` o `simulated`, `AI_REAL_EXECUTION=off`, sin gasto ni ledger. |
| Swagger | Rutas OpenAPI/Swagger se registran en desarrollo/pruebas; el servidor las cierra en `APP_ENV=demo` o `production`. | No exponer documentación interactiva en producción sin decidir el acceso. Puede entregarse el JSON estático de especificación para revisión académica. |
| CI | `.github/workflows/ci.yml` usa Node 24.x e incluye lint, formato, backend unitario, PostgreSQL de CI, integración, frontend, TypeScript, cobertura y build. | El workflow está versionado; no se verificó que GitHub esté conectado a Render ni se disparó CI remoto para este checkpoint. |

El comando de solo lectura `npm run db:demo:migrate:status` terminó con código 1 y no devolvió el estado de migraciones. El parseo y las guardas estáticas de la configuración local pasaron; la identidad efectiva y la conectividad remota no quedaron comprobadas, por lo que no reporto qué migraciones están pendientes. Requiere comprobarlas en la próxima sesión autorizada; no se ejecutó `migrate`, `undo`, SQL remoto ni seed.

## Configuración prevista de Render

### API — Web Service

| Campo | Valor previsto |
| --- | --- |
| Root directory | `backend` |
| Runtime | Node |
| Node | `24.x` (`package.json` declara `>=24`; CI ya usa `24.x`) |
| Build | `npm ci` |
| Start | `npm start` |
| Health check | `/api/health`; comprobar además `/api/ready` después del deploy |
| Host | `0.0.0.0` |
| Port | usar `PORT` proporcionado por Render; no fijar 3000 |
| Región | Oregon, para aproximar la región Supabase configurada |
| Disco local | ninguno para documentos; Render usa filesystem efímero por defecto |

`backend/src/index.js` ya escucha `env.PORT` y `env.HOST`; los ejemplos demo ya admiten `0.0.0.0`. Build/Start no deben ejecutar migraciones, seeders ni generación de cuentas.

### UI — Static Site

| Campo | Valor previsto |
| --- | --- |
| Root directory | `frontend` |
| Install | `npm ci` |
| Build | `npm run build` |
| Publish directory | `dist` |
| `VITE_API_URL` | vacío; usar llamadas relativas `/api` |
| Rutas React | rewrite final `/*` → `/index.html` |
| API | rewrite `/api/*` → `https://<hostname-api-real>/api/*`, conservando el prefijo |

Crear primero el Web Service, anotar el hostname real, y después agregar la regla `/api/*` a Static Site antes del fallback SPA. Render documenta rewrites a destinos públicos externos y sitios estáticos gratuitos con TLS gestionado. Validar `Set-Cookie`, CSRF, `Origin` y rutas privadas en el dominio final; el proxy no se da por comprobado solo por guardar la regla.

### Variables Render — nombres, nunca valores en Git

**API runtime:** `NODE_ENV`, `APP_ENV=demo`, `HOST=0.0.0.0`, `PORT` administrado por Render, `APP_PUBLIC_URL`, `CORS_ALLOWED_ORIGINS`, `TRUST_PROXY`, `RATE_LIMIT_MAX`, `DB_HOST`, `DB_PORT=5432`, `DB_NAME=postgres`, `DB_APP_USER`, `DB_APP_PASSWORD`, `DB_SSL_MODE=verify-full`, `DB_SSL_CA_PEM` (o secret file con `DB_SSL_CA_FILE`), `DB_POOL_MAX`, `DB_POOL_IDLE_MS`, `DB_POOL_ACQUIRE_MS`, `JWT_ACCESS_SECRET`, `CSRF_SECRET`, `JWT_ISSUER`, `JWT_AUDIENCE`, `POLICY_NUMBER_ENCRYPTION_KEY`, `POLICY_NUMBER_HMAC_KEY`, `DOCUMENT_STORAGE_DRIVER=supabase`, `SUPABASE_PROJECT_REF`, `SUPABASE_STORAGE_URL`, `SUPABASE_STORAGE_BUCKET`, `SUPABASE_STORAGE_SECRET_KEY`, `DOCUMENT_ENCRYPTION_KEY`, `EMAIL_PROVIDER=disabled`, `LLM_PROVIDER=disabled`, `AI_REAL_EXECUTION=off`, `RECOVERY_LIMIT=3`, `MANUAL_CAPTURE_ENABLED=false`.

La CA necesita una ruta que exista en Render o el contenido PEM cargado como secreto de entorno, con saltos normalizados. El rol `seguria_demo_app` pertenece solo al servicio; `seguria_demo_migrator` se usa desde un operador controlado para estado/migración, no en el proceso web. No subir `.env.demo`, `.env.demo.migrations`, certificados, claves ni respaldos.

**Frontend:** ninguna clave, contraseña ni token de servicio. `VITE_API_URL` vacío. Las variables `VITE_*` quedan embebidas en JavaScript y son públicas.

## Supabase y persistencia

1. Mantener la base existente y el session pooler de IPv4 en puerto `5432`; el transaction pooler `6543` no es destino del runner DDL.
2. Conservar `verify-full`, la CA, validación del hostname y pool reducido. La aplicación usa Sequelize/`pg`; no usa Supabase Auth ni la Data API para sus tablas privadas.
3. Habilitar la configuración ya implementada de Supabase Storage solo después de verificar bucket privado, políticas, cuota y costo. El secreto de servicio se queda solo en Render API. No habilitar acceso anónimo, `public=true` ni URLs públicas.
4. Mantener el cifrado AES-GCM del objeto en el backend. La descarga pasa por endpoints autenticados que validan propietario y permisos; no se trasladan archivos médicos al cliente, CDN público o n8n.
5. Probar carga, lectura autorizada, denegación entre dos titulares y organizaciones, hash, borrado de cuenta y persistencia tras reinicio con fixtures sintéticos. Comprobar que una limpieza fallida deja estado pendiente y se reanuda de forma segura.
6. Supabase DB backups **no respaldan objetos de Storage**. El backup y restauración deben exportar base y objetos por separado, cifrados fuera del servicio, con prueba de restauración sintética.
7. El estado de migraciones remotas está pendiente. Secuencia: revisar snapshot/backup disponible, `db:demo:migrate:status`, revisar SQL de migración, aplicar de forma manual aprobada y comprobar `/api/ready` + smoke tests. No ejecutar migraciones desde Render Build, Start ni CI.

## n8n, Resend y DeepSeek

Los tres workflows están inactivos y apuntan a `host.docker.internal`. Para ejecutarlos fuera de esta computadora se necesita un proceso n8n siempre disponible, persistencia del directorio de n8n/clave de cifrado, `GENERIC_TIMEZONE=America/Costa_Rica`, editor no público o con autenticación fuerte, SSRF restrictivo, retención corta y HMAC separado. Se deben actualizar los nodos `baseUrl` al API HTTPS real y validar cada workflow, su horario, idempotencia, límite de tres intentos, errores y ausencia de PII. No se debe publicar el editor de n8n a asegurados.

Opciones sin contratar ahora:

- Omitir automatización programada durante la demostración y mantener workflows desactivados; es lo único sin costo ni nueva superficie.
- Self-host n8n Community en un Render Private Service con disco persistente. Estimación mínima orientativa: servicio `0.5 CPU / 512 MB` **USD 7/mes** más disco **USD 0.25/GB/mes**, ancho de banda y operación. Requiere evaluar RAM y condiciones de licencia antes de elegirlo.
- n8n Cloud Starter figura en **EUR 20/mes con facturación anual**, 2.5k ejecuciones/mes; no incluye administración de la base de SegurIA y sería otro encargado que procesa metadatos. Se requiere decisión contractual y de privacidad antes de usarlo.

Resend sigue desactivado hasta tener dominio/remitente verificado, secreto webhook, políticas de destinatario y pruebas de rebote/reintento. DeepSeek permanece apagado; su prueba futura necesita autorización independiente de consumo y presupuesto, que esta instrucción expresamente no concede.

## Seguridad, sesiones y privacidad

- TLS termina en Render y el enlace a Supabase valida certificado/host. Forzar HTTPS y usar variables privadas de Render.
- Mantener roles `insured`, `insurer_manager`, `platform_admin`; cuentas de demo sintéticas. Prohibido publicar credenciales en repositorio, capturas o documentación.
- Cookies de producción deben conservar prefijo `__Secure-`, `HttpOnly`, `Secure`, `SameSite=Strict`, `Path=/api/auth`, sin Domain. CSRF y refresh se validan después del rewrite same-origin.
- `CORS_ALLOWED_ORIGINS` y `APP_PUBLIC_URL` deben ser el origen HTTPS exacto del sitio, nunca `*` ni un placeholder. Validar que un origen arbitrario recibe rechazo.
- `TRUST_PROXY=false` es seguro como valor inicial, pero puede hacer que el rate limit vea una IP compartida. Verificar los saltos/IP que Render añade antes de confiar en proxy; luego establecer el número mínimo de saltos y probar IP falsificada. No fijar `true`.
- El valor demo documentado de `RATE_LIMIT_MAX=1000` es provisional; revisar límites por endpoint de login/registro y carga frente al proxy antes de recibir tráfico público.
- `GET /api/health` comprueba que Express responde; `GET /api/ready` debe confirmar PostgreSQL. Swagger se mantiene cerrado en demo/producción.
- Validar aviso de privacidad/términos vigentes y responsables de datos antes de publicar. Las rutas y modelos existentes no sustituyen una revisión del texto legal.
- Logs no deben contener prompts, tokens, PII ni contenido de documentos. Definir retención, notificación de incidentes y revisión de audit logs.

## Costos y disponibilidad (10-12-2026)

| Opción | Estimación | Limitaciones que afectan la presentación |
| --- | ---: | --- |
| Render Static Site | USD 0 | Tráfico/build consumen cuotas compartidas. TLS gestionado. |
| Render Web Service Free | USD 0 | Se duerme tras 15 min inactivo; arranque cercano a 1 min; filesystem efímero; 750 horas por workspace/mes; no persist disk. No adecuado si se exige disponibilidad constante. |
| Render Web Service pequeño `0.5c-512mb` | USD 7/mes | 512 MB RAM; cómputo siempre disponible. Storage persistente opcional USD 0.25/GB/mes, aunque no se recomienda para los PDF de esta app. |
| Supabase Free existente | USD 0 | Hasta 500 MB DB, 1 GB Storage, 5 GB egress + 5 GB cached; puede pausarse tras una semana de inactividad; sin backups automáticos. Riesgo para disponibilidad y documentos. |
| Supabase Pro existente | USD 25/mes base | Incluye crédito de cómputo suficiente para una instancia Micro, 8 GB DB, 100 GB Storage, 250 GB egress/cache y backup diario de DB con 7 días. Storage objects no están incluidos en el backup de DB. |
| Render pequeño + Supabase Pro | aprox. USD 32/mes | Más exceso de cuota, dominio si se compra y posible n8n. No contratar sin autorización. |
| n8n self-host básico en Render | desde aprox. USD 7.25/mes | 512 MB + 1 GB disk referencial; no incluye exceso de ancho de banda ni soporte. RAM y persistencia deben probarse. |
| n8n Cloud Starter | EUR 20/mes anual | 2.5k ejecuciones mensuales; requiere contrato y revisión de privacidad. |

Los valores son tarifas públicas consultadas el 10-12-2026, antes de impuestos/uso excedente; no son cotización ni recomendación de compra. Mantener alertas/spend caps y revisar precios el día de decisión.

## Procedimiento de despliegue y rollback

1. **Antes de publicar:** confirmar cuenta Render y permisos GitHub, rama a publicar, dominio/origen, plan Supabase, Storage, backup de base+objetos, textos legales, cuentas sintéticas y aprobación explícita para despliegue público.
2. Verificar `db:demo:migrate:status` con la guarda de identidad; no migrar si el destino no valida exactamente. Aplicar migraciones aprobadas desde el operador, no al arrancar el web service.
3. Crear primero API de Render en la región acordada; configurar variables secretas en panel, `APP_ENV=demo`, `HOST=0.0.0.0`, `PORT` dinámico, TLS PostgreSQL y Storage privado. Confirmar `/api/health` y `/api/ready`.
4. Crear Static Site, configurar build/publish y las dos reglas (API antes que SPA). Configurar origen exacto en CORS/API. Verificar login, refresh, CSRF, logout y recarga en el navegador.
5. Ejecutar recorrido de cuenta sintética: roles, aislamiento organizacional, PDF privado, carga/descarga tras reinicio, finanzas y póliza. Verificar que DeepSeek y Resend siguen apagados y no hay datos médicos reales.
6. Si se habilitan n8n o correo, hacerlo después en despliegue separado, con pruebas y aprobación de costo; comprobar horario Costa Rica, HMAC, errores e idempotencia.
7. **Rollback de aplicación:** restaurar el deployment anterior del Web Service y Static Site; revertir variables/rutas al último valor conocido. No revertir migraciones destructivas automáticamente. Si la versión anterior no es compatible con el esquema ya migrado, detener tráfico y planear forward-fix.
8. **Rollback de datos:** pausar escrituras, tomar copia antes de restaurar, restaurar primero en proyecto aislado y validar; una restauración de Supabase reemplaza datos y requiere autorización explícita. Recuperar objetos Storage desde su respaldo separado.

## Pruebas posteriores al despliegue

- `GET /api/health` y `/api/ready`; TLS y rechazo de origen ajeno.
- Registro/login sintéticos, cookie segura, refresh/rotación, CSRF, logout y límites de autenticación.
- Tres perfiles y acceso entre organizaciones; recurso privado ajeno → 404/403 según contrato.
- PDF propio: MIME/tamaño/hash, descarga, bucket privado, cifrado, persistencia tras reinicio, borrado y ausencia de URLs públicas.
- UI en URL profunda (React Router), fallback SPA, `/api` mantiene el prefijo, Swagger no se abre.
- Auditoría/logs no contienen secretos, PII, texto PDF ni conversación.
- Estado de IA simulado/deshabilitado y proveedor real sin llamadas; correo `disabled`.
- Si n8n aprobado: horarios con zona `America/Costa_Rica`, firma HMAC, replay, reintentos limitados, idempotencia y registro backend.

## Decisiones/autorizaciones que hacen falta para no retrasar el 15–16 de diciembre

1. Confirmar si el proyecto Supabase existente se mantiene en Free para una prueba con baja disponibilidad o si autorizas evaluar/cambiar a Pro; no haré el upgrade.
2. Confirmar si ya existe dominio propio para usar el origen público o si se usará temporalmente el subdominio Render; indicar el hostname público una vez elegido.
3. Autorizar el uso de Render y la conexión del repositorio GitHub (público a propósito desde 2026-12-14, para que el profesor acceda sin invitación; sin secretos y solo datos sintéticos) cuando el plan y las variables estén revisados. Esto no autoriza todavía desplegar, publicar, hacer push ni cambiar de rama.
4. Disponer del panel Supabase para verificar estado de migraciones y Storage, sin compartir claves en chat. El `.env.demo` actual no configura Storage; se requiere bucket privado y disponibilidad de las claves/envs en gestor seguro.
5. Decidir si los tres workflows n8n deben correr en la presentación. Si sí, confirmar alternativa y presupuesto; actualmente están inactivos y su URL es local.
6. Confirmar remitente/dominio para Resend o mantener correo desactivado, recomendado para la primera publicación.
7. Aprobar revisión final de términos y aviso de privacidad; cargar solo cuentas y documentos sintéticos.
8. Dar autorización de despliegue público como paso separado después de completar checklist, revisar URL y verificar rollback.

## Referencias consultadas

- Render [Static Sites](https://render.com/docs/static-sites), [rewrites](https://render.com/docs/redirects-rewrites), [Free limits](https://render.com/docs/free), [persistent disks](https://render.com/docs/disks), [pricing](https://render.com/pricing), [Blueprints](https://render.com/docs/blueprint-spec).
- Supabase [pricing](https://supabase.com/pricing), [Storage pricing](https://supabase.com/docs/guides/storage/pricing), [egress](https://supabase.com/kb/faqs/platform/egress-cost), [database backups](https://supabase.com/docs/guides/platform/backups).
- n8n [pricing](https://n8n.io/pricing/), [licensing FAQ](https://support.n8n.io/article/can-i-use-your-license-for-my-use-case).
