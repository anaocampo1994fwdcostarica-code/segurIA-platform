# ADR 0005 · PostgreSQL + Sequelize

- Estado: Aceptado · Fecha: 2026-11-27 · Responsable: Ana María Ocampo Esquivel

## Contexto

El doc 01/02 de FWD usa MySQL + Sequelize. FWD permite distintos motores de base de datos, y el stack oficial de SegurIA define PostgreSQL.

## Decisión

- **PostgreSQL** como único motor (no usar MySQL simultáneamente).
- **Sequelize** como ORM con el driver `pg` (y `pg-hstore`, requerido por Sequelize para el dialecto postgres).
- Se mantienen las reglas del doc 02: migraciones reversibles, seeders (sintéticos), asociaciones en ambos lados, restricciones reales, 3FN, transacciones, `DECIMAL` para dinero, cero SQL concatenado.
- Se aprovechan capacidades nativas sin dependencias adicionales: `gen_random_uuid()`, JSONB (`platform_settings`), búsqueda de texto completo en español.
- Supabase puede evaluarse como **alojamiento** de PostgreSQL, sin sustituir el backend, la autenticación ni la lógica de negocio.

## Consecuencias

+ Mismo patrón de trabajo del curso con un motor más completo.
− Algunos ejemplos del doc 02 (MySQL) requieren adaptación menor de tipos y comandos.
