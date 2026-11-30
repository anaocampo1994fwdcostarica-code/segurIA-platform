# 13 · Evaluación de Swagger/OpenAPI

## Estado

Contrato OpenAPI manual implementado y Swagger UI incorporado con
`swagger-ui-express@5.0.1`. La disponibilidad está restringida a desarrollo y
pruebas; no se habilita en producción.

El contrato manual implementado se encuentra en
`backend/openapi/seguria.openapi.json` y utiliza OpenAPI 3.1. Las pruebas
asociadas están en `backend/tests/unit/openapi.test.js`.

Swagger UI se sirve únicamente en desarrollo y pruebas mediante
`backend/src/routes/docs.js`, en `/api/docs` y `/api/docs/openapi.json`.

## Superficie actual

Los únicos endpoints existentes y verificables son:

- `GET /api/health`: respuesta de salud del proceso.
- `GET /api/ready`: respuesta `ready` o `503 not_ready` según PostgreSQL.
- Respuesta de recurso no encontrado y middleware de errores existente.

No se documentan rutas futuras ni funcionalidades no implementadas.

## Alternativas

| Alternativa | Evaluación |
|---|---|
| OpenAPI YAML/JSON manual | Menor complejidad y sin dependencia; requiere disciplina de actualización |
| `swagger-ui-express` | UI conocida para Express; añade dependencia de producción y superficie de seguridad |
| `swagger-jsdoc` | Integra comentarios JSDoc; añade dependencia y acopla documentación al código |
| Generación desde Zod | Mantiene esquemas cercanos a validación; requiere resolver compatibilidad y añadir dependencias |

La recomendación preliminar es comenzar con el contrato OpenAPI manual ya
versionado para los endpoints existentes, incorporando Swagger UI solo si una
necesidad académica o de revisión lo justifica.

## Solicitud pendiente de autorización

Si se decide incorporar UI, la solicitud consolidada deberá confirmar paquete,
versión exacta, licencia, mantenimiento, dependencias transitivas, riesgos,
impacto y comando. La versión exacta no pudo obtenerse con `npm view
swagger-ui-express version license engines dependencies --json` por la
restricción de red; queda pendiente de consulta en PowerShell. Cualquier
propuesta de dependencia queda pendiente de autorización expresa antes de
modificar `package.json` o lockfiles.

Propuesta no autorizada: `swagger-ui-express` como dependencia de producción,
con una versión exacta que deberá resolver la responsable desde npm antes de
instalar. Su licencia, mantenimiento y dependencias transitivas también deben
confirmarse con `npm view` y el aviso de licencia del paquete. No se propone
`swagger-jsdoc`, porque el contrato manual satisface el alcance actual.

## Seguridad

La documentación deberá estar habilitada en desarrollo, controlada en staging
y protegida o deshabilitada en producción. No incluirá credenciales, datos
privados ni endpoints internos innecesarios. Cualquier futura ruta de
documentación deberá respetar Helmet, CSP y las políticas de autorización.

Actualmente Helmet y CSP no están implementados globalmente en el backend; no
se afirmó su existencia ni se modificaron para Swagger UI. Tampoco se amplió
CORS. La interfaz usa recursos locales y `validatorUrl: null`.
