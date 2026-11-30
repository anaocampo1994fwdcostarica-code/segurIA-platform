# ADR 0007 · Identificadores UUID

- Estado: Aceptado · Fecha: 2026-11-27 · Responsable: Ana María Ocampo Esquivel

## Contexto

El doc 02 usa `INT AUTO_INCREMENT`. SegurIA aísla datos entre asegurados y organizaciones; los IDs secuenciales son fáciles de adivinar y revelan volumen de datos.

## Decisión

- Claves primarias **UUID** generadas con `gen_random_uuid()` (nativo de PostgreSQL 13+).
- Los UUID **no sustituyen la autorización**: toda consulta sigue filtrando por dueño u organización y responde `404` ante recursos ajenos.

## Alternativas descartadas

- INTEGER autoincremental: enumerable.

## Consecuencias

+ Menor exposición a enumeración.
− Índices algo más grandes; URLs más largas.
