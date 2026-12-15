# Workflows de n8n

Los tres workflows solo **disparan** un endpoint firmado del backend (ADR 0011 y 0025). No
contienen reglas de negocio, no acceden a documentos ni a la base de datos, no llaman a DeepSeek y
no envían correos.

| Archivo                            | Disparador (America/Costa_Rica) | Pasos                                          | Problema que resuelve                                             |
| ---------------------------------- | ------------------------------- | ---------------------------------------------- | ----------------------------------------------------------------- |
| `01-procesamiento-polizas.json`    | Cada 15 minutos o manual        | Preparar → firmar → `POST …/policy-processing` | El titular se entera de que una lectura de póliza terminó o falló |
| `02-recordatorios-tramites.json`   | Diario 08:00 o manual           | Preparar → firmar → `POST …/claim-deadlines`   | Recordar plazos de reembolsos e indemnizaciones (7 días)          |
| `03-recordatorios-renovacion.json` | Diario 08:15 o manual           | Preparar → firmar → `POST …/policy-renewals`   | Recordar vencimientos y renovaciones (30 días)                    |

Descripción nodo por nodo, seguridad y pruebas: [docs/automatizaciones/workflows-n8n.md](../../docs/automatizaciones/workflows-n8n.md).

La lectura de la póliza la inicia el titular desde SegurIA; el backend verifica titularidad,
consentimiento y presupuesto. n8n actúa solo después.

## Contrato y seguridad

- Sin cuerpo. Cabeceras `X-SegurIA-Timestamp` (segundos Unix) y `X-SegurIA-Signature`
  (`sha256=<hex>` de HMAC-SHA256 sobre `<timestamp>.POST.<ruta>`).
- La clave está en la credencial cifrada `SegurIA HMAC` de n8n; los JSON no contienen secretos ni
  nodos de código, y n8n mantiene bloqueado el acceso al entorno.
- Cabecera opcional `X-SegurIA-Execution-Id` (identificador de ejecución de n8n) para correlación.
- Repetición: se rechaza fuera de ±300 s (`401`) y también la misma firma dos veces (`409`), salvo
  que el intento anterior fallara.
- Respuesta: `{ runId, selected, created, duplicates, emails, emailMode }`, sin datos personales.
- Errores: 3 intentos con 5 s de espera. Los correos fallidos los reintenta WF-01, hasta 3 veces en
  23 horas.
- Cada ejecución que llega al backend queda en el panel de administración (ADR 0026).

## Instalación local (Docker Desktop)

n8n **3.4.5**, imagen oficial fijada por digest. Licencia: Sustainable Use License (uso propio,
personal o no comercial). Desde la raíz del repositorio, en PowerShell, con Docker Desktop abierto:

1. Crear la clave de cifrado de n8n (una sola vez, en `%LOCALAPPDATA%\SegurIA\n8n`):
   `powershell -ExecutionPolicy Bypass -File automation\local\automation-secret.ps1 -Action encryption-key`
2. Generar el secreto de firma en `backend\.env.manual` (no se muestra):
   `powershell -ExecutionPolicy Bypass -File automation\local\automation-secret.ps1 -Action generate`
3. Aplicar migraciones (`npm run db:manual:migrate` en `backend`) y reiniciar el backend.
4. Arrancar n8n: `docker compose -f automation\local\docker-compose.yml up -d`
5. Cargar la credencial cifrada:
   `powershell -ExecutionPolicy Bypass -File automation\local\automation-secret.ps1 -Action import`
6. Importar los workflows (quedan sin publicar):
   `docker compose -f automation\local\docker-compose.yml cp automation\n8n-workflows/. n8n:/tmp/wf`
   `docker compose -f automation\local\docker-compose.yml exec n8n n8n import:workflow --separate --input=/tmp/wf`
7. Ejecutar uno desde la terminal:
   `docker compose -f automation\local\docker-compose.yml exec -e N8N_RUNNERS_BROKER_PORT=5690 n8n n8n execute --id=seguria-claim-deadlines`
8. Para usar la interfaz, abrir `http://localhost:5678` y crear la cuenta propietaria local (la
   contraseña la elige y guarda la responsable). **Publicar** cada workflow activa su horario.

Detener sin borrar datos: `docker compose -f automation\local\docker-compose.yml stop`. No usar
`down -v`: borra el volumen. n8n no arranca solo (`restart: 'no'`).

Evidencia: `docs/auditoria/calidad/2026-12-07-m16-n8n.md`.

## Probar el disparo automático sin publicar de forma permanente

Requiere autorización de la responsable. Condiciones: `EMAIL_PROVIDER=disabled`, backend en
`127.0.0.1:3001` y n8n arrancado. WF-01 no llama a DeepSeek ni envía correos.

```powershell
$n8n = 'seguria-n8n-n8n-1'
docker exec $n8n n8n publish:workflow --id=seguria-policy-processing
docker restart $n8n        # garantiza que la publicación quede aplicada
# Esperar al siguiente cuarto de hora (:00, :15, :30, :45) y revisar el panel de administración.
docker exec $n8n n8n unpublish:workflow --id=seguria-policy-processing
docker restart $n8n
docker exec $n8n n8n list:workflow --active=true   # no debe listar nada
```

Si la prueba se interrumpe, ejecutar igualmente las tres últimas líneas. WF-02 y WF-03 usan el mismo
programador con horario diario; su hora se revisa en el nodo «Programacion».

Al publicar de forma definitiva, publicar los tres: los correos fallidos de WF-02 y WF-03 solo se
reintentan mediante WF-01.

## Respaldar la clave de cifrado de n8n

La clave está en `%LOCALAPPDATA%\SegurIA\n8n\encryption-key`, fuera de OneDrive y del repositorio.
El respaldo lo hace solo la responsable, en una ventana propia de PowerShell (sin asistentes,
grabación ni pantalla compartida).

Guardar la copia en un **gestor de contraseñas**, como nota segura. No guardarla en OneDrive ni en
otra carpeta sincronizada, el repositorio, correo, chat, capturas o archivos sueltos. Comprobar que
Escritorio y Documentos no se usen como destino: OneDrive puede sincronizarlos.

1. Desactivar el historial y la sincronización del portapapeles de Windows
   (Configuración → Sistema → Portapapeles).
2. Copiar la clave sin mostrarla:
   `$f = "$env:LOCALAPPDATA\SegurIA\n8n\encryption-key"; Set-Clipboard -Value (Get-Content -Raw $f)`
3. Pegarla en la nota segura y guardar.
4. Comprobar la copia: copiarla desde el gestor y ejecutar
   `(Get-Clipboard -Raw).Trim() -ceq (Get-Content -Raw $f).Trim()`, que debe responder `True`.
5. Limpiar el portapapeles: `Set-Clipboard -Value ' '`

Restaurar: solo si el archivo no existe, con n8n detenido y la clave copiada desde el gestor.

```powershell
$d = "$env:LOCALAPPDATA\SegurIA\n8n"; $f = "$d\encryption-key"
if (Test-Path $f) { 'Ya existe: no se reemplaza.' } else {
  New-Item -ItemType Directory -Force $d | Out-Null
  [IO.File]::WriteAllText($f, (Get-Clipboard -Raw).Trim())
}
Set-Clipboard -Value ' '
```

La clave no respalda los datos de n8n, que viven en un volumen de Docker. Los workflows están
versionados aquí y la credencial se reimporta con `-Action import`. La contraseña de la cuenta
propietaria conviene guardarla en el mismo gestor.

## Probar el contrato sin n8n

Con la misma clave en la variable `SEGURIA_AUTOMATION_SECRET`, desde `backend/`:
`node scripts/trigger-automation.js claim-deadlines`. Solo admite una API local.

## Traslado a la demostración

Cambiar `baseUrl` en el nodo «Preparar» por la URL HTTPS de la API, generar **otro** secreto,
configurar `N8N_ENCRYPTION_KEY` en el proveedor y no reutilizar el volumen local. Requiere
autorización de despliegue y el límite de peticiones de la API también aplica.
