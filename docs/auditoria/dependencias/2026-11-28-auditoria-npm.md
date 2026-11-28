# Auditoría npm — 2026-11-28

## Procedencia

Ejecución manual por la propietaria desde PowerShell de Windows. Codex no ejecutó
estas cuatro auditorías y no se modificaron dependencias después de la evidencia.

## Resultados

| Proyecto | `npm audit` | `npm audit --omit=dev` |
|---|---:|---:|
| Backend | 23 moderadas; 0 bajas/altas/críticas | 2 moderadas; 0 bajas/altas/críticas |
| Frontend | 18 moderadas; 0 bajas/altas/críticas | 0 vulnerabilidades |

## Hallazgos y exposición

Se reportaron `glob` (GHSA-3g3m-2fjr-6pw4), `minimatch` (GHSA-g3hv-75wg-m249)
y `uuid` (GHSA-w5hq-g745-h8pq). En backend, `uuid@8.3.2` llega transitivamente
por `sequelize@6.37.8` y es de producción. La revisión local no encontró uso
directo de `uuid` en SegurIA ni llamadas a v3, v5 o v6 con `buf`; PostgreSQL genera
los UUID de la migración existente. Esto reduce la exposición observada, pero no
demuestra imposibilidad de explotación futura.

`glob` y `minimatch` aparecen en cadenas de Jest, ESLint, Istanbul, test-exclude y
sequelize-cli; son dependencias de desarrollo y no se despliegan con la aplicación.
No se investigó explotación y no se usaron patrones controlados por usuarios.

No se aplicaron `npm audit fix`, `--force`, `npm update` ni overrides. Las versiones
aprobadas se conservan. Mitigación: seguimiento de versiones compatibles y revisión
antes de producción. Riesgo residual: vulnerabilidades moderadas transitivas.

## Referencias

ADR 0014, ADR 0016 y `docs/gobernanza/registro-de-riesgos.md`.
