# Cierre técnico de la fase 0 · evidencia adicional

## Estado de Git

La revisión inició en `Ana`, commit `74e40be`, con árbol limpio. `git fetch
origin` no pudo ejecutarse por la restricción de red hacia GitHub; por tanto no
se afirma frescura del puntero remoto desde Codex.

## Evidencia remota proporcionada

La responsable informó que la ejecución 2 de `CI SegurIA`, commit `74e40be`,
rama `Ana`, finalizó correctamente en 33 segundos con los tres trabajos
aprobados. También informó que examinó externamente los artefactos:
`cobertura-backend-unit.zip` con 26 archivos y `cobertura-frontend.zip` con 31
archivos. Los porcentajes reportados coinciden con la evidencia local:

- Backend: 99,58 % statements, 98,23 % branches, 100 % functions y 100 % lines.
- Frontend: 85,21 % statements, 84,95 % branches, 92 % functions y 87,61 % lines.

Estos datos se registran como evidencia proporcionada y revisión externa de la
responsable. Codex no recibió ni inspeccionó los ZIP ni sus HTML.

## Cierre y pendientes

AUD-002 permanece cerrado con la evidencia remota comunicada. R30 queda
mitigado: la fijación SHA, la ejecución remota y la ausencia de advertencias
anteriores fueron informadas por la responsable. Swagger/OpenAPI manual y
Swagger UI están implementados y probados. La auditoría npm se conserva como
evidencia manual y local posterior a la instalación.

La fase 0 queda formalmente COMPLETADA con línea base técnica `691afbb`, sin
constituir certificación de seguridad ni autorización para producción.

## Validación local del contrato

La suite unitaria del backend pasó con 12 suites y 124 pruebas. La integración
pasó con 1 suite y 6 pruebas contra `seguria_test`. ESLint y Prettier pasaron.
La cobertura backend fue 99,58 % statements, 98,23 % branches, 100 % functions
y 100 % lines. Estas comprobaciones no sustituyen una validación completa de
OpenAPI con un validador especializado.

Swagger UI se probó con Supertest: contrato JSON, redirección de `/api/docs`,
HTML, recurso CSS local y deshabilitación completa en producción. No se realizó
validación visual con navegador en este entorno.
