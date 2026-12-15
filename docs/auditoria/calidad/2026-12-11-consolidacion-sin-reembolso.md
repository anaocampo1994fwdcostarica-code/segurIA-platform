# Mis documentos: unificar y descargar sin reembolso (2026-12-11)

## Diagnóstico

El motor, la API y la tabla de la biblioteca **no exigían reembolso**: `claim_tracking_id` solo es
obligatorio en el expediente propio de un reembolso (`claim_expedient_versions`), que no cambia. La
dependencia estaba en la pantalla: el resultado solo ofrecía descargar y asociar, sin
previsualización ni correo, y las acciones competían en una barra inferior.

## Cambios

- Panel «Preparar mi documentación»: orden, nombre del PDF, unificar y, después, previsualizar,
  descargar, preparar correo (`mailto`) y asociar (opcional).
- Grupo «Expedientes consolidados» y tarjeta de cinco pasos.
- Versiones (`series_id`, `version_number`), auditoría `document.consolidated`.
- Al asociar un consolidado, las páginas se comparan con las que ya están en el reembolso: si están
  todas, no se repiten; si solo algunas, entra completo y se avisa. Nunca se pierden páginas.
- `mailto` recorta por caracteres completos (un emoji partido rompía el diálogo).

## Evidencia

Chrome automatizado contra `seguria_test` (API 3101, web 5273, IA desactivada), asegurado sin
reembolsos y archivos sintéticos (PNG + PDF de 2 páginas):

- Reordenar, girar, nombrar `Reembolso_psicologia.pdf`, unificar, previsualizar y descargar.
- Archivo descargado: `%PDF-1.7`, 3 páginas: imagen A4, página 1 y página 2 girada 90°.
- Enlace `mailto` con destinatario, asunto y mensaje.
- Tras recargar aparece en «Expedientes consolidados»; después se asoció a un reembolso.
- Otro asegurado: 404. Huellas SHA-256 de los originales sin cambios.
- Sin errores de consola ni respuestas 4xx/5xx. Sin desborde horizontal a 390 px.

## Pruebas

| Comprobación | Resultado |
| --- | --- |
| Backend lint | sin errores |
| Integración (document-library, privacy, account-deletion, audit, claim) | 57/57 |
| Unitarias backend | 1672/1687; los 15 fallos ocurren igual en `7ade39a` (api-exposure, business-routes, intelligence-flow) |
| Frontend lint, typecheck, build | sin errores |
| Frontend pruebas | 746/747; falla `phase-7-8-dashboards` (archivo no modificado) |
| Migración en `seguria_test` | aplicar, revertir y volver a aplicar correctos |

## Aplicar en el entorno manual (lo ejecuta la responsable)

Con el backend 3001 detenido (`Ctrl+C`). Detenerse si algún paso falla.

```powershell
cd c:\Users\HP8D3\OneDrive\Desktop\segurIA\segurIA-platform\backend
node scripts/protected-backup.js
# Sustituir por la carpeta y el archivo que imprime el paso anterior:
node scripts/recovery-drill.js --package <carpeta -protegido> --keys <archivo .dpapi> --app-check
npm run db:manual:migrate:status   # solo debe faltar 20261225000001 (o las que reconozca)
npm run db:manual:migrate
npm run db:manual:migrate:status
npm run manual
```

El backend nuevo necesita la migración: sin ella, la biblioteca responde `MIGRATION_PENDING`.

## Limitaciones

- No se comprobó que se abra el programa de correo de Windows: solo el enlace `mailto`.
- El navegador de prueba fue automatizado; falta la revisión visual de la responsable.
- El diccionario de datos (`22-modelo-de-datos.md`) no se regeneró: el script se detiene porque
  `benefit_usages` (trabajo anterior) no está anotada.
- Cambiar el nombre en el formulario de correo cambia solo el nombre de descarga.
- Las páginas adjuntadas desde la pantalla del reembolso no pasan por la comparación de solapamiento.
