# Fase 3 · Validación de Resend y cierre técnico (2026-12-07)

Entorno manual: backend en `127.0.0.1:3001`, base `seguria_manual` (23 migraciones), n8n 3.4.5 local.
Solo datos sintéticos. Código de partida: `04f711e`. No se modificó código.

## Autorización

La responsable autorizó: verificar la configuración sin exponer secretos, reiniciar el backend,
ejecutar WF-03 una única vez hacia `delivered+seguria@resend.dev`, leer la credencial sintética de
`admin.plataforma@example.test` y deshabilitar Resend al terminar. No autorizó tokens, aceptar
R43/R89, llamadas a DeepSeek ni reintentos.

## Configuración previa

El primer `preflight` rechazó el envío: `EMAIL_PROVIDER` seguía en `disabled`. La responsable
autorizó cambiar solo esa línea. El segundo `preflight` cumplió las 15 comprobaciones, incluida la
de que los correos con token siguen bloqueados (comprobada con la red bloqueada).

## Envío único

| Dato                                      | Resultado                              |
| ----------------------------------------- | -------------------------------------- |
| Disparo                                   | WF-03 manual en n8n, una sola vez      |
| Hora (Costa Rica)                         | 7 dic 2026, 22:29:16                   |
| Ejecución                                 | Exitosa, 958 ms, correlación `14`      |
| Seleccionados / avisos creados / duplic.  | 4 / 1 / 3                              |
| Correos aceptados / fallidos / omitidos   | 1 / 0 / 0                              |
| Intentos de envío                         | 1                                      |
| Estado del correo                         | `accepted` (no significa entregado)    |
| Identificador del proveedor               | `01a253e9-c107-78e9-995f-5ab4a68e6567` |
| Intentos de IA antes y después            | 35 y 35                                |
| Ejecuciones antes y después               | 12 y 13                                |
| Avisos antes y después (panel y correo)   | 8 y 10                                 |
| Correos pendientes o fallidos al terminar | 0                                      |

## Panel de administración

Navegador real (Chromium), con la credencial leída de Windows Credential Manager y usada en memoria;
no se mostró ni se guardó. La sesión se cerró al terminar.

- Resumen: «Aceptado por el proveedor» 1, «Entregado» 0, «Fallido» 0, «Deshabilitado» 1 (anterior).
- Ejecución: «Renovaciones de pólizas», exitosa, «Envío real mediante Resend», correlación `14`.
- Respuesta `200` con `no-store`; sin errores de consola.

**El panel no muestra el identificador del proveedor**, ni en pantalla ni en la API: por diseño solo
entrega cifras agregadas (ADR 0026). El identificador y el estado de ese aviso se comprobaron con una
consulta de solo lectura en `seguria_manual`. Mostrarlo en el panel sería un cambio nuevo.

## Cierre

- `npm run manual:resend -- close`: `EMAIL_PROVIDER=disabled`, `EMAIL_RESEND_VALIDATION=false`,
  `RESEND_API_KEY` y `EMAIL_TEST_RECIPIENT` vacías; sin archivos temporales ni cadenas con formato de
  clave en `.env.manual`.
- Backend reiniciado con esa configuración; `health` 200 y sin errores de arranque.
- Los tres workflows están importados e inactivos.
- `MANUAL_CAPTURE_ENABLED` queda en `false`.
- API Key: revocada después por la responsable en el panel de Resend (sección final).

## No comprobado

- Recepción de la entrega por el webhook de SegurIA: exige una URL HTTPS pública (R99). La entrega en el proveedor se confirmó después en el panel (sección final).
- Contenido tal como lo muestra Resend. La prueba inocua de texto plano de R90 no se repitió antes de
  esta activación: habría sido un segundo envío, no autorizado. El aviso no lleva token; su único
  enlace es el de inicio de sesión local. Conviene revisarlo en el panel de Resend.
- Correos de verificación y recuperación por Resend: bloqueados mientras no se aprueben R43/R89.

## Estado de la fase 3

**Cierre técnico en entorno local, con datos sintéticos.** No es una autorización de producción ni
de tratamiento de datos reales.

| Elemento                              | Estado                                             | Evidencia                                                                    |
| ------------------------------------- | -------------------------------------------------- | ---------------------------------------------------------------------------- |
| Proveedor de IA                       | DeepSeek ejercitado; validación jurídica pendiente | [`ia-real`](2026-12-07-ia-real-deepseek.md)                                  |
| PolicyReader, extracción y validación | Implementados y validados en la interfaz           | [`ia-real`](2026-12-07-ia-real-deepseek.md)                                  |
| Trazabilidad, límites y costos        | Registro de intentos y presupuesto (ADR 0024)      | [`ia-real`](2026-12-07-ia-real-deepseek.md)                                  |
| n8n                                   | Tres workflows ejecutados; sin publicar            | [`m16-n8n`](2026-12-07-m16-n8n.md), [`m16-cierre`](2026-12-07-m16-cierre.md) |
| Resend                                | Un aviso aceptado por el proveedor; deshabilitado  | Este documento                                                               |

Pendiente fuera de este cierre: validación jurídica y contractual de DeepSeek y Resend, entrega
confirmada por webhook, R43/R89, publicación definitiva de los workflows, respaldo de la clave de
cifrado de n8n y despliegue.

## Verificación posterior en el panel de Resend (2026-12-07)

La responsable revisó el envío en el panel de Resend y después **revocó la API Key
`SegurIA-Development`**. Datos observados en el panel:

| Dato                      | Valor                                                     |
| ------------------------- | --------------------------------------------------------- |
| Solicitud                 | `POST /emails`, respuesta HTTP 200                        |
| Permiso de la clave       | *Sending access*                                          |
| Identificador del correo  | `01a253e9-c107-78e9-995f-5ab4a68e6567` (coincide con la base) |
| Asunto                    | «Renovación próxima \| SegurIA»                           |
| Destinatario              | `delivered+seguria@resend.dev` (dirección sintética)      |
| Eventos                   | *Sent* y *Delivered*, 7 dic 2026, 22:29                   |
| Cuerpo                    | `html: null`; contenido en el campo `text`                |
| Enlace en el cuerpo       | `http://localhost:5173/iniciar-sesion`                    |
| Tokens / datos personales | Ningún token válido / ningún dato personal real           |

Alcance de esta evidencia:

- **Entrega sintética en el proveedor: confirmada** por los eventos del panel de Resend.
- **Recepción del evento por el webhook de SegurIA: pendiente.** La base mantiene `accepted`; el
  webhook no se ha probado con una URL HTTPS pública (R99).
- **Se verificó el cuerpo de la solicitud, no el mensaje final recibido.** No se afirma que el
  enlace del correo entregado se haya inspeccionado.
- El texto copiado del panel parece unir los saltos de línea; no se ha determinado si es un defecto
  real del mensaje o un efecto del copiado (R90).
- R43 y R89 siguen abiertos: el correo no llevaba token.
