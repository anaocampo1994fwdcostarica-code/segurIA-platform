# ADR 0025 · Correo en texto plano, validación controlada de Resend y notificaciones (M12)

- Estado: Aceptado para implementación; el envío real permanece **sin activar**
- Fecha: 2026-12-07 · Responsable: Ana María Ocampo Esquivel
- Complementa los ADR 0011 y 0019 · Relacionado con R43
- Actualizado por el ADR 0026: n8n ejecutado en local, horarios diarios de WF-02 y WF-03, y brechas RF-27/HU-28 cubiertas

## Contexto

Prueba controlada del 7 de diciembre de 2026, con token **falso**, remitente `onboarding@resend.dev`
y destinatario propio de la cuenta. Ambos mensajes fueron aceptados, recibidos y aprobaron SPF,
DKIM y DMARC, con TLS 1.3 en la entrega. No se conservan encabezados, direcciones, identificadores
de seguimiento ni credenciales.

| Observación             | A: HTML + texto (`multipart/alternative`) | B: solo texto (`text/plain`) |
| ----------------------- | ----------------------------------------- | ---------------------------- |
| Enlace en texto         | Original                                  | Original, con fragmento      |
| Enlace en HTML          | Reescrito por `resend-clicks.com`         | No hay parte HTML            |
| Token en URL de rastreo | Sí                                        | No observado                 |
| Píxel de apertura       | Sí                                        | No observado                 |

**Evidencia experimental, no garantía del proveedor.** La documentación oficial indica que el
seguimiento se configura por dominio y viene desactivado, no documenta el comportamiento de
`resend.dev` ni ofrece desactivarlo por mensaje, y no promete que el texto plano quede intacto.
El comportamiento puede cambiar sin aviso. El contenido enviado, token incluido, se almacena y es
visible en el panel de Resend durante 30 días.

### Prueba de destinatario sintético (7 de diciembre de 2026)

Con el mismo token falso, Resend **aceptó** los dos formatos (HTML y solo texto) desde
`onboarding@resend.dev` hacia `delivered+seguria@resend.dev`. Acredita aceptación por la API y que
la clave existente sigue operativa; no prueba el contenido almacenado ni la entrega a un buzón.

## Decisión

### Correo

- Verificación, reenvío, recuperación y avisos se envían **solo en texto**; nunca con HTML.
- Se conservan token aleatorio, hash en base de datos, vencimiento, uso único y límites.
- Con un remitente `@resend.dev` los correos con token quedan **bloqueados** salvo
  `EMAIL_AUTH_RESEND_DEV_APPROVED=true`, que solo se admite en `APP_ENV=manual`.

### Validación real en el entorno manual

`APP_ENV=manual` sigue exigiendo `EMAIL_PROVIDER=disabled`, con una única excepción que requiere a
la vez: `EMAIL_RESEND_VALIDATION=true`, `EMAIL_PROVIDER=resend`, `NODE_ENV=development`,
`HOST=127.0.0.1`, `APP_PUBLIC_URL` local, captura manual apagada, arranque oficial y
`EMAIL_TEST_RECIPIENT` igual a una dirección de la lista exacta: `delivered@resend.dev` o
`delivered+seguria@resend.dev`. No se admite ninguna otra etiqueta ni el dominio completo.

### Notificaciones (M12)

- Tres tipos: lectura de póliza terminada, plazo de trámite (7 días) y renovación (30 días).
- Aviso dentro de la aplicación siempre; correo solo si el titular lo activa (apagado por defecto).
- Textos constantes y genéricos; `dedupe_key` única; hasta 3 intentos en 23 horas.
- Solo asegurados activos con correo verificado.
- n8n llama a `/api/internal/notifications/*` con firma HMAC-SHA256 y sin cuerpo. Sin
  `AUTOMATION_HMAC_SECRET` esos endpoints responden 404.

### Inicio de PolicyReader (aprobado por la responsable el 7 de diciembre de 2026)

El backend inicia la lectura tras verificar titularidad, consentimiento y presupuesto. n8n actúa
después del procesamiento, sin acceder a documentos privados ni provocar llamadas a DeepSeek.

#### Contraste con los documentos oficiales

El proyecto final de FWD pide tres workflows de n8n que repliquen procesos del sistema, de elección
libre, exportados al repositorio con disparador, pasos y problema que resuelven: se cumple con los
JSON y su README, pendiente de ejecutarlos en n8n. El plan de producción pide que los tres se
ejecuten correctamente: **pendiente**.

| Anteproyecto de SegurIA                                          | Implementación                                  | Estado               |
| ---------------------------------------------------------------- | ----------------------------------------------- | -------------------- |
| WF-01: carga de PDF → webhook firmado → extracción y análisis    | Disparo periódico posterior a la lectura        | Desviación aprobada  |
| WF-01 a 03: el flujo termina en Resend                           | El backend envía; Resend sin activar            | Pendiente            |
| WF-02 y 03: horario diario                                       | Cada hora, para reintentar dentro de 23 h       | Desviación           |
| Variables `N8N_WEBHOOK_URL` y `N8N_WEBHOOK_SECRET`               | `AUTOMATION_HMAC_SECRET`; no hay webhook de n8n | Desviación           |
| RF-27 / HU-27: el administrador consulta ejecuciones             | No existe registro consultable en SegurIA       | **Brecha pendiente** |
| HU-28: registrar identificador y estado de entrega del proveedor | Solo fecha de envío e intentos                  | **Brecha pendiente** |

### Ejecución local de n8n (preparada, no instalada)

Docker Desktop con la imagen fijada `3.4.5`, solo en `127.0.0.1`, volumen fuera de OneDrive y firma
con el nodo Crypto sobre una credencial cifrada, sin nodos de código ni acceso al entorno. Se
descartó npm porque n8n 3.x no se publica allí y la línea 2.x deja de ser la estable.

## Prueba integral evaluada (no ejecutada)

Es viable sin información privada: una cuenta nueva con correo `delivered+seguria@resend.dev`,
contraseña y datos inventados, en `seguria_manual`. El mensaje se lee en el panel de Resend, sin
buzón personal. La aceptación de esa dirección quedó comprobada. `EMAIL_TEST_RECIPIENT` admite una
sola dirección por ejecución. La prueba sigue condicionada a aceptar R43 y R89.

## Consecuencias

- El enlace de autenticación deja de viajar en HTML rastreable.
- Un cambio de configuración no basta para enviar tokens: hace falta una aprobación separada.
  − Correos sin formato visual.
  − Riesgo residual: el proveedor ve y almacena el token; podría empezar a reescribir texto plano.
  − n8n no está instalado: los workflows se prueban como contrato, no en ejecución, y los parámetros
  de sus nodos se tomaron del código fuente de n8n.
  − Los avisos solo existen para asegurados.

## Validación de un aviso por Resend (2026-12-07)

Un aviso de renovación, genérico y sin token, disparado una vez desde WF-03 hacia
`delivered+seguria@resend.dev`, fue aceptado por el proveedor. No cambia la decisión: Resend queda
deshabilitado, R43/R89 siguen sin aceptar y los correos con token continúan bloqueados.
Evidencia: `docs/auditoria/calidad/2026-12-07-fase-3-cierre.md`.
