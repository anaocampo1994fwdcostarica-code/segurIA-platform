# ADR 0008 · Clasificación documental y aislamiento institucional

- Estado: Aceptado · Fecha: 2026-11-27 · Responsable: Ana María Ocampo Esquivel

## Contexto

El gestor de aseguradora no debe acceder a pólizas individuales, documentos médicos o financieros, cláusulas privadas ni conversaciones de los asegurados. El administrador técnico tampoco tendrá acceso ordinario al contenido privado.

## Decisión

Tres clasificaciones, garantizadas con un CHECK en la base de datos:

| Clasificación | Dueño | Administra |
|---|---|---|
| `institutional_document` | `organization_id` | Gestor de esa organización |
| `individual_policy` | `owner_user_id` | Solo el asegurado |
| `personal_private` | `owner_user_id` | Solo el asegurado |

Las restricciones se aplican en seis puntos: consulta, service (`AccessContext` obligatorio), endpoint (`404` para lo ajeno), descarga, almacenamiento (prefijos separados) y selección de contexto para la IA.

- Una póliza individual tiene un único dueño (`owner_user_id NOT NULL`) y no existe un mecanismo para compartirla.
- Las estadísticas Business solo devuelven agregados con un umbral mínimo de 5 asegurados y filtros de baja granularidad.
- No existe endpoint de acceso administrativo a contenido privado.

## Consecuencias

+ Privacidad verificable mediante pruebas de integración (Supertest).
− Cada service debe recibir y respetar el `AccessContext`.

Implementación (tarea 1.7): `backend/src/shared/access/access-context.js` (arquitectura §11.4).
