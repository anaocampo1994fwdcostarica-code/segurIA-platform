# ADR 0016 · Calidad de código y pruebas automatizadas

- **Estado:** Aceptado
- **Fecha:** 2026-11-28

## Contexto

SegurIA necesita validar el backend CommonJS y el frontend TypeScript sin depender
de servicios reales en las pruebas unitarias. Las pruebas de integración requieren
una base PostgreSQL exclusiva (`seguria_test`) y no pueden tocar `seguria_dev`.

## Decisión

- Usar Jest 30.5.2 como ejecutor único de pruebas.
- Usar Supertest 7.3.2 para HTTP del backend.
- Usar React Testing Library 16.3.3 y `user-event` para el frontend.
- Usar Babel 7 para transformar TypeScript/JSX en Jest, sin `ts-jest`.
- Usar ESLint 9.39.5, Prettier 3.10.1 y la regla `module-boundaries`.
- Separar proyectos unitarios e integración en Jest backend.
- Ejecutar integración en serie y exclusivamente contra `seguria_test`.
- Exigir cobertura mínima de 80% en statements, branches, functions y lines.

## Alternativas descartadas

Se descartan Vitest, `ts-jest`, migrar el backend a TypeScript/ESM y pruebas que
dependan de PostgreSQL o credenciales privadas para validar lógica unitaria.

## Consecuencias y mantenimiento

La configuración exige mantener lockfiles, mocks HTTP controlados y barreras de
identidad de base de datos. Los umbrales evitan que la cobertura global oculte
regresiones. La regla de límites conserva la comunicación entre módulos mediante
servicios públicos. Babel 7 y ESLint 9 deben revisarse al actualizar React,
TypeScript o Jest.

## Limitaciones

La auditoría npm necesita acceso al endpoint de advisories de npm. Las pruebas de
integración requieren que PostgreSQL local y `seguria_test` estén disponibles.
