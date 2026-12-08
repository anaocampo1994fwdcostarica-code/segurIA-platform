# Workflows de n8n

Los tres workflows solo **disparan** un endpoint firmado del backend (ADR 0011 y 0025). No
contienen reglas de negocio, no acceden a documentos ni a la base de datos, no llaman a DeepSeek y
no envían correos.

| Archivo                            | Disparador      | Pasos                                          | Problema que resuelve                                             |
| ---------------------------------- | --------------- | ---------------------------------------------- | ----------------------------------------------------------------- |
| `01-procesamiento-polizas.json`    | Cada 15 minutos | Preparar → firmar → `POST …/policy-processing` | El titular se entera de que una lectura de póliza terminó o falló |
| `02-recordatorios-tramites.json`   | Cada hora       | Preparar → firmar → `POST …/claim-deadlines`   | Recordar plazos de reembolsos e indemnizaciones (7 días)          |
| `03-recordatorios-renovacion.json` | Cada hora       | Preparar → firmar → `POST …/policy-renewals`   | Recordar vencimientos y renovaciones (30 días)                    |

La lectura de la póliza la inicia el titular desde SegurIA; el backend verifica titularidad,
consentimiento y presupuesto. n8n actúa solo después.

## Contrato y seguridad

- Sin cuerpo. Cabeceras `X-SegurIA-Timestamp` (segundos Unix) y `X-SegurIA-Signature`
  (`sha256=<hex>` de HMAC-SHA256 sobre `<timestamp>.POST.<ruta>`).
- La clave está en la credencial cifrada `SegurIA HMAC` de n8n; los JSON no contienen secretos ni
  nodos de código, y n8n mantiene bloqueado el acceso al entorno.
- Repetición: se rechaza fuera de ±300 s; dentro de esa ventana solo vuelve a ejecutar un proceso
  deduplicado (`dedupe_key`). No hay registro de firmas usadas.
- Respuesta: `{ selected, created, duplicates, emails, emailMode }`, sin identificadores ni datos
  personales.
- Errores: 3 intentos con 5 s de espera. El correo fallido se reintenta en ejecuciones
  posteriores, hasta 3 veces en 23 horas. Las ejecuciones correctas no se guardan.

## Instalación local (pendiente de aprobación)

Opción recomendada: Docker Desktop con n8n **3.4.5** (estable). n8n 3.x no se publica en npm.
Licencia: Sustainable Use License, gratuita para uso propio, personal o no comercial.

Desde la raíz del repositorio, en PowerShell, con Docker Desktop abierto:

1. Generar el secreto (no se muestra):
   `powershell -ExecutionPolicy Bypass -File automation\local\automation-secret.ps1 -Action generate`
2. Aplicar migraciones si falta alguna y reiniciar el backend.
3. Descargar y arrancar n8n:
   `docker compose -f automation\local\docker-compose.yml up -d`
4. Abrir `http://localhost:5678` y crear la cuenta propietaria local.
5. Cargar la credencial:
   `powershell -ExecutionPolicy Bypass -File automation\local\automation-secret.ps1 -Action import`
6. Copiar e importar los workflows (quedan inactivos):
   `docker compose -f automation\local\docker-compose.yml cp automation\n8n-workflows n8n:/tmp/wf`
   `docker compose -f automation\local\docker-compose.yml exec n8n n8n import:workflow --separate --input=/tmp/wf`
7. En la interfaz, ejecutar cada workflow a mano, comprobar la respuesta 200 y solo entonces
   publicarlo.

Detener sin borrar datos: `docker compose -f automation\local\docker-compose.yml stop`.

Por verificar en la instalación real: que el contenedor alcance el backend por
`host.docker.internal:3001`, que n8n acepte la credencial importada y los parámetros de los nodos.

## Probar el contrato sin n8n

Con la misma clave en la variable `SEGURIA_AUTOMATION_SECRET`, desde `backend/`:
`node scripts/trigger-automation.js claim-deadlines`. Solo admite una API local.

## Traslado a la demostración

Cambiar `baseUrl` en el nodo «Preparar» por la URL HTTPS de la API, generar **otro** secreto,
configurar `N8N_ENCRYPTION_KEY` en el proveedor y no reutilizar el volumen local. Requiere
autorización de despliegue y el límite de peticiones de la API también aplica.
