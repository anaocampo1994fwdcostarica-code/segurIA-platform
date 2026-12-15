# Los tres workflows de n8n de SegurIA

Documento para la evaluación. Describe los tres workflows versionados en `automation/n8n-workflows/` (`01-procesamiento-polizas.json`, `02-recordatorios-tramites.json`, `03-recordatorios-renovacion.json`), verificados contra el código del backend. Decisiones: ADR 0011, 0025 y `docs/adr/0026-automatizaciones-n8n-y-estado-de-entrega.md`. Instalación y operación detalladas: `automation/n8n-workflows/README.md`. Evidencia: `docs/auditoria/calidad/2026-12-07-m16-n8n.md`.

## Idea general

n8n solo dispara; el negocio vive en el backend. Cada workflow hace una única llamada `POST` sin cuerpo y firmada a un endpoint interno. n8n no contiene reglas de negocio, no accede a la base de datos ni a documentos, no llama a DeepSeek y no envía correos (los envía `notifications.service` / `transactional.service` con Resend, regla 3 de CLAUDE.md).

Estructura común de nodos (idéntica en los tres, solo cambia la ruta y el horario):

| Nodo | Tipo n8n | Qué hace |
|---|---|---|
| `Programacion` | `scheduleTrigger` | Disparador por horario (America/Costa_Rica, ajuste `settings.timezone`). |
| `Ejecucion manual` | `manualTrigger` | Disparador manual alternativo; entra al mismo nodo `Preparar`. |
| `Preparar` | `set` | Fija `baseUrl` (`http://host.docker.internal:3001`, el backend local), `path` (ruta del endpoint) y `timestamp` (segundos Unix). |
| `Firmar` | `crypto` (HMAC SHA256, hex) | Calcula la firma sobre `<timestamp>.POST.<path>` con la credencial cifrada `SegurIA HMAC`. |
| `Disparar backend` | `httpRequest` | `POST` a `baseUrl + path` con las cabeceras `X-SegurIA-Timestamp`, `X-SegurIA-Signature` (`sha256=<hex>`) y `X-SegurIA-Execution-Id` (id de ejecución de n8n, solo correlación). Timeout 60 s, sin seguir redirecciones, 3 intentos con 5 s de espera. |

Conexiones: `Programacion` y `Ejecucion manual` van a `Preparar`, luego `Firmar`, luego `Disparar backend`.

## WF-01 · Aviso de lecturas de póliza

- **Id y nombre:** `seguria-policy-processing`, «SegurIA 1 · Aviso de lecturas de póliza».
- **Disparador:** cada 15 minutos (campo `minutes`, intervalo 15) o manual.
- **Endpoint:** `POST /api/internal/notifications/policy-processing`, que ejecuta `dispatchProcessing` (`backend/src/modules/notifications/transactional.service.js`).
- **Problema que resuelve:** el titular inicia la lectura de su póliza y esta puede tardar o fallar; el workflow hace que se entere del resultado como aviso `policy_processed`. Selecciona las lecturas terminadas en las últimas 48 horas y crea un aviso por lectura (clave de deduplicación `processing:<id>:<fin>`).
- **Función adicional:** es el disparo frecuente, así que también reintenta los correos pendientes de los tres tipos de aviso (espera creciente de 5 minutos y 2 horas, hasta 3 intentos, ventana de 23 horas; máximo 20 correos por ejecución, sin iniciar envíos pasados 40 s, ADR 0026). Si WF-01 no está publicado, los correos fallidos de WF-02 y WF-03 no se reintentan.
- **Entrada:** ninguna (sin cuerpo). **Salida:** `{ runId, selected, created, duplicates, emails, emailMode }`, solo conteos.

## WF-02 · Recordatorios de trámites

- **Id y nombre:** `seguria-claim-deadlines`, «SegurIA 2 · Recordatorios de trámites».
- **Disparador:** diario a las 08:00 (hora de Costa Rica) o manual.
- **Endpoint:** `POST /api/internal/notifications/claim-deadlines` (`dispatchClaimDeadlines`).
- **Problema que resuelve:** evitar que el asegurado pierda plazos de reembolsos e indemnizaciones. Avisa de plazos de trámites en los próximos 7 días, de requisitos pendientes, de cada vuelta a «información requerida» y de saldos aprobados sin pago registrado (un aviso por requisito/estado y trámite, sin duplicados).
- **Entrada/salida:** igual que WF-01.

## WF-03 · Recordatorios de renovación

- **Id y nombre:** `seguria-policy-renewals`, «SegurIA 3 · Recordatorios de renovación».
- **Disparador:** diario a las 08:15 o manual.
- **Endpoint:** `POST /api/internal/notifications/policy-renewals` (`dispatchRenewals`).
- **Problema que resuelve:** recordar vencimientos y renovaciones de pólizas con 30 días de antelación (aviso `policy_renewal`, un aviso por póliza y fecha).
- **Entrada/salida:** igual que WF-01.

## Seguridad

Verificada en `backend/src/modules/notifications/internal.routes.js`, `automation-signature.js` y `automation-runs.service.js`:

- **Firma HMAC-SHA256** de `<timestamp>.POST.<ruta sin query>`, comparada en tiempo constante. Tolerancia de reloj ±300 s; fuera de ella, `401`.
- **Sin secreto no existe la ruta:** si `AUTOMATION_HMAC_SECRET` no está configurado, el router responde `404`. El secreto vive solo en el entorno del backend y en la credencial cifrada `SegurIA HMAC` de n8n; los JSON no contienen secretos ni nodos de código.
- **Sin cuerpo:** una solicitud con cuerpo se rechaza con `400 BODY_NOT_ALLOWED`.
- **Anti-repetición:** la huella (SHA-256) de la firma es única mientras la ejecución esté en curso o haya terminado bien; una repetición responde `409` (`REPLAY_REJECTED` o `RUN_IN_PROGRESS`). Si la ejecución anterior falló, el reintento de n8n con la misma firma se admite.
- **Sin datos personales:** n8n no maneja usuarios, destinatarios ni contenido. La bitácora `automation_runs` guarda solo workflow, estado, tiempos, conteos, modo de correo, código de error y correlación; retención de 90 días. Solo se registran solicitudes con firma válida. Consulta: `GET /api/admin/automation-runs` (solo `platform_admin`).
- **Red:** n8n corre en Docker Desktop con puerto 5678 solo en `127.0.0.1`, imagen fijada por digest y protección SSRF con un único destino permitido (`host.docker.internal`). Los tres workflows quedan sin publicar (`"active": false`) hasta que la responsable lo autorice.
- **Datos:** solo sintéticos.

## Cómo importarlos y probarlos

Detalle completo en `automation/n8n-workflows/README.md`. Resumen de comandos (PowerShell, desde la raíz del repositorio, con Docker Desktop abierto):

1. Generar el secreto de firma (no se muestra): `powershell -ExecutionPolicy Bypass -File automation\local\automation-secret.ps1 -Action generate`.
2. Arrancar n8n: `docker compose -f automation\local\docker-compose.yml up -d`.
3. Cargar la credencial cifrada: `... automation-secret.ps1 -Action import`.
4. Importar los workflows: `docker compose -f automation\local\docker-compose.yml exec n8n n8n import:workflow --separate --input=/tmp/wf` (tras copiar la carpeta con `cp`).
5. Ejecutar uno: `... exec -e N8N_RUNNERS_BROKER_PORT=5690 n8n n8n execute --id=seguria-claim-deadlines`.
6. Probar el contrato sin n8n, desde `backend/`: `node scripts/trigger-automation.js claim-deadlines` (solo admite una API local).
7. Pruebas automáticas: `backend/tests/unit/automation-contract.test.js` (existen exactamente los tres workflows oficiales y el disparador los cubre) y `backend/tests/unit/automation-runs.test.js` (bitácora, repetición, reintentos y webhook de Resend).

Revisar el resultado de cada disparo en el panel de administración (bitácora de automatizaciones).

## Límites conocidos

- El webhook de Resend para el estado de entrega (`POST /api/webhooks/resend`) existe pero no está activado (ADR 0026).
- Si n8n no llega al backend, el fallo solo consta en n8n, no en la bitácora.
- El comportamiento `host.docker.internal` es propio de Docker Desktop en Windows; el traslado a la demostración exige otra URL HTTPS, otro secreto y autorización de despliegue.
