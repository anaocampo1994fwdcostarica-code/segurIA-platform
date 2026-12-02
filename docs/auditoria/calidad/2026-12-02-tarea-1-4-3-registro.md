# Evidencia de calidad — tarea 1.4.3

## Alcance

Se implementaron exclusivamente el listado público de documentos legales
sintéticos aplicables al registro y el registro transaccional de asegurados.
No se implementaron verificación de correo, tokens, mensajes, JWT, sesiones,
recuperación de contraseña ni interfaz frontend.

## Validación local

- Backend: ESLint y Prettier aprobados.
- Backend: 18 suites y 154 pruebas aprobadas.
- Cobertura backend: 97.58 % statements, 92.65 % branches, 97.56 % functions y
  98.50 % lines.
- Pruebas de integración ejecutadas exclusivamente contra `seguria_test`.
- `git diff --check` aprobado.

Las pruebas cubren registro válido, normalización de correo, límites de
contraseña, mass assignment, decisiones legales obligatorias, documentos
inexistentes, duplicados sin enumeración, persistencia de evidencias y límite de
registro. Los fixtures legales son sintéticos y se eliminan al finalizar.

## Evidencia aportada por la responsable

La responsable informó que CI SegurIA #24 evaluó el commit `9957753` y concluyó
correctamente; también informó que ambas aplicaciones quedaron sin hallazgos npm
altos o críticos, aunque permanecen vulnerabilidades moderadas ya registradas.
Esta evidencia no se presenta como una ejecución remota realizada en esta tarea.

## Corrección de cobertura unitaria de CI

La responsable informó que GitHub Actions evaluó `caba1d2` y que el trabajo
backend-unit falló en `npm run test:unit -- --coverage`: las 16 suites y 142
pruebas aprobaron, pero los umbrales efectivos del proyecto unitario fueron
78.13 % statements, 67.92 % branches, 64.81 % functions y 79.56 % lines.

La causa comprobada fue la separación de proyectos Jest. La tabla de cobertura
mostraba valores agregados, pero `coverageThreshold` se aplica al proyecto
unitario aislado. Las pruebas de integración de `seguria_test` elevaban la
cobertura combinada local, pero no participan en backend-unit. Los archivos
insuficientes eran los servicios legal y de registro, el controlador y las rutas.

Se añadieron pruebas unitarias con mocks para vigencia e integridad legal,
decisiones, creación transaccional, conflicto único, fallos de persistencia,
controladores y rate limit. No se redujeron umbrales, no se excluyeron archivos
y no se desactivaron pruebas. El comando exacto ya pasa: 20 suites, 162 pruebas,
97.80 % statements, 94.69 % branches, 97.56 % functions y 98.75 % lines.
La ejecución combinada se verificó por separado: 22 suites, 175 pruebas,
98.02 % statements, 95.10 % branches, 97.56 % functions y 99.00 % lines.
La tarea permanece pendiente de validación remota del nuevo commit.

## Riesgos y límites

La respuesta para solicitudes válidas es equivalente en código y cuerpo, pero no
se afirma protección absoluta contra canales laterales temporales. Los documentos
legales continúan como borradores sintéticos y requieren validación jurídica antes
de cualquier uso con datos reales. La activación de cuentas depende de 1.4.4.
