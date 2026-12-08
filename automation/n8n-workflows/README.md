# Workflows de n8n

Los tres workflows solo **disparan** un endpoint firmado del backend (ADR 0011 y 0025). No
contienen reglas de negocio, no acceden a la base de datos y no envían correos.

| Archivo                            | Endpoint                                             | Frecuencia      |
| ---------------------------------- | ---------------------------------------------------- | --------------- |
| `01-procesamiento-polizas.json`    | `POST /api/internal/notifications/policy-processing` | Cada 15 minutos |
| `02-recordatorios-tramites.json`   | `POST /api/internal/notifications/claim-deadlines`   | Cada hora       |
| `03-recordatorios-renovacion.json` | `POST /api/internal/notifications/policy-renewals`   | Cada hora       |

## Contrato

- Sin cuerpo. Cabeceras `X-SegurIA-Timestamp` (segundos Unix) y `X-SegurIA-Signature`
  (`sha256=<hex>` de HMAC-SHA256 sobre `<timestamp>.POST.<ruta>`).
- Respuesta: `{ selected, created, duplicates, emails: { sent, failed, skipped }, emailMode }`,
  sin identificadores ni datos personales.
- Repetir una llamada es seguro: los avisos se deduplican.

La frecuencia permite reintentar correos fallidos y enviar los que exceden el lote de 20 antes
de que venza la ventana de 23 horas.

## Probar el contrato sin n8n

1. Genere un secreto de 32 bytes y configúrelo como `AUTOMATION_HMAC_SECRET` en el backend
   (la responsable, en su archivo local; nunca en el repositorio ni en un chat).
2. Aplique las migraciones y reinicie el backend.
3. Con la misma clave en `SEGURIA_AUTOMATION_SECRET`, desde `backend/`:
   `node scripts/trigger-automation.js claim-deadlines`

El disparador ejecuta el nodo de firma de cada JSON y solo admite una API local.

## Requisitos de n8n (todavía no instalado ni probado)

- `SEGURIA_API_URL` y `SEGURIA_AUTOMATION_SECRET` como variables de entorno de n8n. El secreto
  coincide con `AUTOMATION_HMAC_SECRET` del backend y nunca se escribe en estos archivos.
- `NODE_FUNCTION_ALLOW_BUILTIN=crypto` y acceso a `$env` desde el nodo Code
  (`N8N_BLOCK_ENV_ACCESS_IN_NODE=false`). Revisar ambos ajustes según la versión.
- Se importan inactivos.
- El límite global de peticiones del backend también aplica a estos disparos.
