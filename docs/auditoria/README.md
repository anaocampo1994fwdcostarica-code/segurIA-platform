# Auditoría técnica del desarrollo

## Propósito

Conservar evidencia reproducible de calidad, seguridad, dependencias, aislamiento
de bases de datos y revisiones técnicas del desarrollo de SegurIA.

La gobernanza de privacidad se consolida en `docs/legal/`, el ADR 0017 y el
registro de riesgos. Los documentos legales son borradores preliminares y no
constituyen validación jurídica. La evidencia de auditoría conserva sus
limitaciones y no cierra automáticamente los hallazgos AUD-001 a AUD-008.

## Cierre documental de la tarea 1.2

La tarea 1.2 queda documentada como completada dentro de su alcance con línea
base `4f1571d`. La responsable aportó aprobación visual y evidencia externa de
CI #17 y 17 ejecuciones exitosas; no se afirma inspección directa de logs o
artefactos. La tarea 1.3 permanece sin iniciar.

La evidencia de la tarea 1.3 se registra en
`calidad/2026-11-30-tarea-1-3-componentes-publicos.md`.

## Organización y evidencia

La validación de M02/M09 se registra en `calidad/2026-12-fase-2-m02-m09.md`; documenta las migraciones locales, pruebas dirigidas y limitaciones sin incluir archivos PDF ni secretos.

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

La evidencia específica de la tarea 0.8 se conserva en `calidad/`. La ejecución
local no se presenta como evidencia de una ejecución remota de GitHub Actions.
La primera ejecución remota exitosa fue informada mediante evidencia visual por
la responsable; no se afirma inspección directa de sus logs ni artefactos.

El cierre formal de la fase 0 se registra con línea base `691afbb`. Sus
pendientes residuales no constituyen autorización de producción ni inicio de la
fase 1.

El cierre documental de la tarea 1.1 se formaliza con línea base `c0cef37` y
la evidencia externa aportada de la ejecución CI #13. La tarea 1.2 permanece
sin iniciar.

El informe `calidad/2026-11-29-cierre-tipografico-tarea-1-1.md` registra la
incorporación local de Manrope e Inter, sus licencias, hashes, tamaños y las
limitaciones de verificación de navegador y conectividad remota.
\n+## ConsolidaciÃ³n de la interfaz pÃºblica
\n+La landing y `/soluciones-empresariales` quedaron consolidadas con evidencia local de 8 suites y 29 pruebas, cobertura de 84.8 % statements, 82.24 % branches, 85.71 % functions y 86.93 % lines. TypeScript, ESLint, Prettier, build y `git diff --check` fueron aprobados. No se declara validaciÃ³n visual integral ni certificaciÃ³n WCAG.
