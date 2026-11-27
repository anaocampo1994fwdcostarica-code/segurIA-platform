# ADR 0004 · Monolito modular híbrido

- Estado: Aceptado · Fecha: 2026-11-27 · Responsable: Ana María Ocampo Esquivel

## Contexto

Los documentos de FWD (01, 03) exigen capas route → controller → service → model. SegurIA tiene 16 módulos funcionales que conviene separar por dominio. Las fechas de entrega exigen evitar complejidad innecesaria.

## Decisión

- **Monolito modular**: una sola aplicación backend.
- **Carpetas por dominio** (11 bounded contexts + Dashboard transversal) en `backend/src/modules/`.
- **Dentro de cada módulo**, las capas del curso: routes, middlewares, controllers, services, models, schemas.
- Un módulo solo consume el `*.service.js` público de otro módulo (verificado con ESLint `no-restricted-imports`).
- Reglas de negocio críticas como funciones puras.
- Código compartido en `shared/<responsabilidad>/` (p. ej. `shared/errors/AppError.js`), nunca en carpetas genéricas tipo `utils/`.
- Registro central de modelos y asociaciones en `database/models.js`.

## Alternativas descartadas

- Clean Architecture completa (domain/application/infrastructure, repositorios por interfaz): más archivos y conceptos sin valor proporcional al alcance.
- Microservicios, event bus, eventos de dominio, clase base AggregateRoot: sobreingeniería para este proyecto.
- Estructura plana por capa técnica: mezcla los 16 módulos y dificulta el aislamiento.

## Consecuencias

+ Cumple las capas exigidas por FWD y mantiene la separación por dominio.
+ Fácil de explicar en la defensa académica.
− Requiere disciplina para respetar la regla entre módulos.
