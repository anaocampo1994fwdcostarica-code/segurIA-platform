# Resultados de pruebas — 2026-11-28

## Procedencia

Verificaciones locales ejecutadas por Codex en la rama `Ana`.

## Resultados

- Backend: 12 suites y 127 pruebas aprobadas; 121 unitarias y 6 integración.
- Backend: 99.58% statements, 98.23% branches, 100% functions y 100% lines.
- Frontend: 4 suites y 19 pruebas aprobadas.
- Frontend: 85.21% statements, 84.95% branches, 92% functions y 87.61% lines.
- Jest exige 80% en las cuatro métricas frontend.
- ESLint y Prettier pasan en ambos proyectos.
- TypeScript y build frontend pasan.

Las pruebas frontend usan mocks controlados de `fetch`; no dependen de PostgreSQL
ni de servicios externos. La integración backend usa exclusivamente `seguria_test`.

## Referencias

ADR 0016, configuración Jest y plan de implementación 10.
