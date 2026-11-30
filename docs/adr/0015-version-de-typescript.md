# ADR 0015 · Versión de TypeScript del frontend

- Estado: Aceptado · Fecha: 2026-11-27 · Responsable: Ana María Ocampo Esquivel
- Complementa: ADR 0006 (JavaScript en backend, TypeScript en frontend)

## Contexto

El template oficial de Vite (`create-vite` 9.4.0, plantilla `react-ts`) instala TypeScript `~7.0.2`, la versión `latest` de npm. SegurIA usará en la tarea 0.7 ESLint con `typescript-eslint`, Jest con Babel y React Testing Library.

Verificación realizada con `npm view` (27-11-2026):

| Herramienta | Requisito sobre TypeScript |
|---|---|
| `typescript-eslint` 8.74.0 | `>=4.8.4 <6.1.0` → **excluye TypeScript 7** |
| `ts-jest` (referencia) | `>=4.3 <7` → excluye TypeScript 7 |
| `@babel/preset-typescript` | No depende de la versión de TypeScript (solo elimina tipos) |
| `@testing-library/react` | No depende de TypeScript |

## Decisión

- Se usa **TypeScript 6.0.3**, la última versión estable dentro del rango soportado por `typescript-eslint`.
- Se fija con `~6.0.3` en `package.json`: solo acepta parches 6.0.x, nunca 6.1 ni 7.
- Modo estricto (`strict`, `noUncheckedIndexedAccess`, `noImplicitOverride`) sin relajar validaciones.
- Se excluye `oxlint`, que trae el template, porque el linter aprobado es ESLint.

## Alternativas descartadas

- TypeScript 7.0.2: incompatible con `typescript-eslint`.
- Versiones beta, RC o canary: no permitidas.

## Consecuencias

+ Compatibilidad verificada con la cadena de calidad prevista para la tarea 0.7.
− Habrá que reevaluar la actualización a TypeScript 7 cuando `typescript-eslint` la soporte (nuevo ADR).
