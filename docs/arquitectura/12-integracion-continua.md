# 12 · Integración continua

La CI de SegurIA valida backend y frontend en trabajos independientes mediante
GitHub Actions. No implementa despliegue continuo ni modifica `main`.

## Eventos y controles

- Push a `main`, `develop`, `Ana`, `feature/**` y `fix/**`; pull requests hacia `main`, `develop` y `Ana`; ejecución manual (C05, `docs/gobernanza/flujo-git.md`).
- `contents: read`, cancelación de ejecuciones obsoletas y límites de tiempo.
- Node.js 24.x, `npm ci` y los lockfiles existentes.
- Checkout sin persistencia de credenciales.
- `SCARF_ANALYTICS=false` durante instalaciones de npm; el proyecto también
  conserva `scarfSettings.enabled=false` en el backend.

Las acciones están fijadas a commits completos proporcionados y verificados
externamente por la responsable: `checkout` v5.1.0,
`setup-node` v6.5.0 y `upload-artifact` v6.0.0. La ejecución remota actualizada
debe confirmar compatibilidad y ausencia de advertencias antes del cierre
definitivo.

## Trabajos

`backend-unit` ejecuta ESLint, Prettier, pruebas unitarias y cobertura.
`backend-integration` crea PostgreSQL 17 efímero, prepara los usuarios mínimos,
valida el marcador `seguria:test`, ejecuta migraciones, seeders sintéticos y
pruebas de integración. `frontend` ejecuta ESLint, Prettier, TypeScript,
cobertura y build.

## PostgreSQL y privacidad

El script `backend/scripts/ci-prepare-test-db.sh` solo opera contra el servicio
efímero del job. Usa credenciales temporales del job, crea `seguria_test` y los
roles `seguria_test_migrator` y `seguria_test_app`, sin superusuario para ellos.
No lee `.env` locales, no conecta a `seguria_dev`, no usa proveedores externos
y no contiene datos reales.

## Evidencias y límites

La CI publica únicamente directorios de cobertura con retención de siete días.
No publica el repositorio, variables de entorno, bases de datos, documentos
privados ni referencias locales. La ejecución remota y la fijación SHA deben
verificarse en GitHub antes de declarar la tarea completada.

La primera ejecución remota fue informada como exitosa por la responsable
(ejecución 1, commit `d34de81`, rama `Ana`, tres trabajos aprobados y dos
artefactos). No se inspeccionaron directamente sus logs ni sus artefactos desde
este entorno.

También se informó una segunda ejecución exitosa para el commit `74e40be`, en
33 segundos, con los tres trabajos aprobados. Esa evidencia corresponde a las
referencias anteriores; la ejecución posterior a la fijación SHA queda
pendiente.

La ejecución #8, correspondiente al commit `691afbb`, fue informada como
exitosa en `main` y `Ana`: backend unitario (21 s), backend PostgreSQL/integración
(42 s), frontend (29 s), dos artefactos y ausencia de las advertencias previas
de Node.js 20 en las capturas del resumen. Esta evidencia fue proporcionada y
revisada externamente por la responsable; no se inspeccionaron directamente
logs, artefactos ni hashes desde este entorno.
