# Auditoría técnica del desarrollo

## Propósito

Conservar evidencia reproducible de calidad, seguridad, dependencias, aislamiento
de bases de datos y revisiones técnicas del desarrollo de SegurIA.

## Organización y evidencia

- `dependencias/`: auditorías npm y cadenas de dependencias.
- `calidad/`: pruebas, cobertura y herramientas de calidad.
- `seguridad/`: criterios y limitaciones de seguridad documental.
- `base-de-datos/`: aislamiento y controles PostgreSQL.
- `revisiones-tecnicas/`: revisiones de arquitectura y código.

Los nombres usan `AAAA-MM-DD-descripcion.md`. Cada informe registra fecha,
alcance, procedencia, comandos, resultados, hallazgos, decisiones, mitigaciones,
riesgos residuales, limitaciones y referencias. No se almacenan secretos, `.env`,
tokens, datos personales, dumps ni reportes brutos de coverage.

La persona responsable mantiene la evidencia y su trazabilidad con ADR, plan de
implementación y registro de riesgos.
