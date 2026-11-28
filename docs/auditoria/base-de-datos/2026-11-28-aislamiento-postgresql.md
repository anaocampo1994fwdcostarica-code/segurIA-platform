# Aislamiento PostgreSQL — 2026-11-28

La suite de integración comprobó la identidad efectiva de `seguria_test`, el
marcador `seguria:test`, el seeder sintético y la inaccesibilidad de `seguria_meta`
para la aplicación. `db:test:migrate:status` funcionó con el migrador de pruebas.

No se ejecutaron scripts administrativos ni operaciones destructivas. No se
modificó `seguria_dev` ni se investigaron otras bases de la instancia compartida.
La verificación de privilegios `PUBLIC` de otras bases queda como riesgo R21.

Referencias: ADR 0014, scripts `setup-test*.sql`, pruebas de integración y R19–R21.
