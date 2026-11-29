# 13 · Evaluación de Swagger/OpenAPI

## Estado

Evaluación preliminar. No se instaló ninguna dependencia y Swagger/OpenAPI no
está implementado.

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

La recomendación preliminar es comenzar con un contrato OpenAPI manual y
versionado para los endpoints existentes, incorporando Swagger UI solo si una
necesidad académica o de revisión lo justifica. No se autoriza aún ninguna
instalación.

## Solicitud pendiente de autorización

Si se decide incorporar UI, la solicitud consolidada deberá confirmar paquete,
versión exacta, licencia, mantenimiento, dependencias transitivas, riesgos,
impacto y comando. Cualquier propuesta de dependencia queda pendiente de
autorización expresa antes de modificar `package.json` o lockfiles.

## Seguridad

La documentación deberá estar habilitada en desarrollo, controlada en staging
y protegida o deshabilitada en producción. No incluirá credenciales, datos
privados ni endpoints internos innecesarios. Cualquier futura ruta de
documentación deberá respetar Helmet, CSP y las políticas de autorización.
