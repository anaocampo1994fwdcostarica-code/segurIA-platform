# ADR 0006 · JavaScript CommonJS en backend, TypeScript en frontend

- Estado: Aceptado · Fecha: 2026-11-27 · Responsable: Ana María Ocampo Esquivel

## Contexto

El doc 01 define CommonJS en el backend por compatibilidad con `sequelize-cli` y los ejemplos del curso. El stack oficial de SegurIA incluye TypeScript.

## Decisión

- **Backend:** JavaScript con CommonJS (`require` / `module.exports`), siguiendo los docs 01 y 03. Los contratos de entrada y salida se garantizan con Zod.
- **Frontend:** React + **TypeScript** + Vite (`.tsx` / `.ts`).
- Pruebas del frontend: Jest con Babel (`@babel/preset-typescript`) y verificación de tipos independiente con `tsc --noEmit` en CI.
- El contrato de la API se mantiene con Zod (backend), OpenAPI por módulo y tipos en `frontend/src/types/`. No se crea `packages/contracts`.

## Alternativas descartadas

- TypeScript en el backend: fricción con Sequelize y `sequelize-cli`, configuración adicional y menos correspondencia con el curso.

## Consecuencias

+ Backend alineado con FWD; frontend con tipado estático.
− Los tipos del frontend se mantienen manualmente en sincronía con los esquemas del backend.
