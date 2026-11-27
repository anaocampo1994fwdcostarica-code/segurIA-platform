# ADR 0011 · n8n solo orquesta

- Estado: Aceptado · Fecha: 2026-11-27 · Responsable: Ana María Ocampo Esquivel

## Contexto

SegurIA tiene tres workflows oficiales de n8n: procesamiento de pólizas con notificación, recordatorios de trámites y recordatorios de renovación. Si n8n contiene reglas de negocio o envía correos por su cuenta, la lógica queda duplicada, sin pruebas y con riesgo de correos repetidos.

## Decisión

- n8n **solo dispara** endpoints del backend protegidos con secreto compartido o firma HMAC.
- n8n **no** accede a la base de datos ni contiene reglas de negocio.
- **El backend (`notifications.service`) es el único emisor de correos con Resend.** n8n nunca llama a Resend.
- `notifications.dedupe_key` (único) impide enviar dos veces el mismo recordatorio.
- Los workflows se versionan como JSON en `automation/n8n-workflows/`, sin credenciales.

## Consecuencias

+ Reglas en un solo lugar, probadas con Jest.
+ Sin correos duplicados entre Express y n8n.
− El backend debe exponer endpoints internos seguros para n8n.
