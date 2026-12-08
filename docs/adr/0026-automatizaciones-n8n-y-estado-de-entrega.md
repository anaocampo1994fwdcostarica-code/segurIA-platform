# ADR 0026 · Ejecución local de n8n, bitácora de automatizaciones y estado de entrega del correo

- Estado: Aceptado · Fecha: 2026-12-07 · Responsable: Ana María Ocampo Esquivel
- Complementa los ADR 0011 y 0025 · Cubre RF-27/HU-27 y HU-28

## Contexto

El ADR 0025 dejó n8n sin instalar y dos brechas: el administrador no podía consultar las
ejecuciones y no se registraba el identificador ni el estado de entrega del proveedor de correo.

## Decisión

### Instalación

- Docker Desktop, n8n Community Edition **3.4.5** (estable el 2026-12-07), imagen oficial fijada por
  digest `sha256:099941b764c43f6f3acd2683714fe32abb3a7eb3a2f3cb9ace1c7ad9bd0d668d`.
- Licencia Sustainable Use License 1.0: uso interno propio, personal o no comercial.
- Puerto 5678 solo en `127.0.0.1`; datos en un volumen de Docker; clave de cifrado en
  `%LOCALAPPDATA%\SegurIA\n8n`, montada como archivo. Todo fuera de OneDrive y del repositorio.
- Protección SSRF activada con un único destino privado permitido: `host.docker.internal`.
  API pública de n8n deshabilitada.

### Conectividad

El backend manual sigue escuchando **solo** en `127.0.0.1:3001`. Se comprobó que el contenedor lo
alcanza por `host.docker.internal` porque Docker Desktop enruta ese nombre al loopback del equipo.
No se abrió ningún puerto ni se cambió la identidad del entorno manual. Es un comportamiento de
Docker Desktop en Windows, no una garantía para otros motores o para la demostración (R96).

### Disparadores y horarios (America/Costa_Rica)

| Workflow | Programación    | Nota                                                           |
| -------- | --------------- | -------------------------------------------------------------- |
| WF-01    | Cada 15 minutos | Disparo posterior a la lectura (desviación aprobada, ADR 0025) |
| WF-02    | Diario 08:00    | Conforme al anteproyecto                                       |
| WF-03    | Diario 08:15    | Conforme al anteproyecto                                       |

Cada workflow tiene además un disparador manual. Los tres quedan **sin publicar**.

Como la ventana de reintento del correo es de 23 horas, WF-01 reintenta los correos pendientes de
los tres tipos, con espera creciente (5 minutos y 2 horas), hasta 3 intentos. Cada ejecución envía
como máximo 20 correos y no inicia envíos pasados 40 segundos.

### Bitácora (RF-27 / HU-27)

- Tabla `automation_runs`: workflow, estado, inicio, fin, duración, conteos, modo de correo, código
  de error y correlación (identificador de ejecución de n8n). Sin usuarios, destinatarios ni
  contenido. Retención de 90 días, aplicada al registrar una ejecución.
- `GET /api/admin/automation-runs`: solo `platform_admin`, con filtros y paginación.
- Solo se registran solicitudes con firma válida y sin cuerpo.

### Repetición

La huella de la firma es única mientras su ejecución esté en curso o haya terminado bien: una
repetición responde `409` (`REPLAY_REJECTED` o `RUN_IN_PROGRESS`). Si falló, el reintento de n8n con
la misma firma se admite. Dos disparos del mismo workflow en el mismo segundo comparten firma y el
segundo se rechaza.

### Estado de entrega (HU-28)

| Estado      | Evidencia exigida                                      |
| ----------- | ------------------------------------------------------ |
| `pending`   | Programado, sin respuesta del proveedor                |
| `accepted`  | La API aceptó el mensaje. **No** significa entregado   |
| `delivered` | Evento firmado `email.delivered`                       |
| `failed`    | Rechazo o error de la API, rebote, o ventana vencida   |
| `disabled`  | Proveedor apagado, preferencia retirada o no permitido |
| `simulated` | Modo simulado; no salió ningún correo                  |

Se guardan el identificador del proveedor y un código técnico, sin el texto de sus respuestas. Los
correos anteriores ya marcados como enviados quedan sin estado: no hay evidencia para asignarlo. Un
correo `disabled` no se envía después aunque se active el proveedor.

`POST /api/webhooks/resend` verifica la firma Svix sobre el cuerpo original, con tolerancia de 300 s.
Sin `RESEND_WEBHOOK_SECRET` responde `404`. **No está activado**: requiere autorización, una URL
HTTPS pública y el secreto del proveedor. Cada aviso enviado lleva una etiqueta con su identificador
aleatorio para correlacionar el evento. El estado cubre los avisos de M12, no los correos de
verificación o recuperación.

## Alternativas descartadas

- Exponer el backend a la red o publicar un proxy: innecesario.
- Registro de firmas usadas aparte: la bitácora ya lo resuelve.
- Consultar a Resend por sondeo: exige activar el proveedor y ampliar el uso de la clave.

## Consecuencias

- Las automatizaciones quedan auditables sin exponer datos de titulares.
- Un fallo en el que n8n no llega al backend solo consta en n8n, no en la bitácora.
- Si WF-01 no está publicado, los correos fallidos de WF-02 y WF-03 no se reintentan.
- Riesgos R95 a R99 en el registro de riesgos.
