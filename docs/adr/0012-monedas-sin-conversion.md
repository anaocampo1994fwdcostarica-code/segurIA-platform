# ADR 0012 · CRC y USD sin conversión automática

- Estado: Aceptado · Fecha: 2026-11-27 · Responsable: Ana María Ocampo Esquivel

## Contexto

Las pólizas en Costa Rica pueden estar en colones o dólares. Convertir requiere un tipo de cambio externo, y no hay una integración aprobada para obtenerlo.

## Decisión

- Todo monto se guarda como `DECIMAL(12,2)` junto con `currency` (`CRC` | `USD`).
- Finance calcula y muestra totales **por moneda**, sin conversión automática.
- Los cálculos son deterministas y se prueban con Jest.

## Consecuencias

+ Sin dependencia de servicios externos ni errores de tipo de cambio.
− El usuario ve dos totales cuando tiene montos en ambas monedas.
