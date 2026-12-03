# Tarea 1.4.2 — Fundamentos de seguridad e identidad

## Alcance ejecutado

Se instalaron únicamente `bcrypt@6.0.0`, `helmet@8.3.0`, `cors@2.8.6` y
`express-rate-limit@8.7.5`. No se instalaron JWT, Resend ni librerías CSRF.
Se incorporaron middleware HTTP, configuración Zod, servicio de contraseñas,
modelos Sequelize y migraciones reversibles de identidad y consentimiento.
No se implementaron endpoints, sesiones, JWT, correo ni frontend de registro.

## Validación

- Node.js: `v24.13.0`.
- npm: `11.6.2`.
- Backend: 16 suites y 144 pruebas aprobadas.
- Cobertura backend: 99.00 % statements, 96.93 % branches, 100 % functions y 99.60 % lines.
- ESLint: aprobado.
- Prettier: aprobado.
- Build frontend: aprobado.
- `git diff --check`: aprobado.
- Migraciones en `seguria_test`: aplicadas, revertidas completamente y reaplicadas.
- Migraciones en `seguria_dev`: no aplicadas; solo `organizations` permanece `up`.

## Auditoría de dependencias

`npm audit` con conectividad reportó 24 vulnerabilidades totales: 23 moderadas
y 1 crítica en el árbol completo. `npm audit --omit=dev` reportó 2 moderadas,
relacionadas con `sequelize` y `uuid`. No se ejecutó `npm audit fix`.

La vulnerabilidad crítica está en `cross-spawn` dentro del árbol de desarrollo;
no se atribuye automáticamente a las cuatro dependencias nuevas. Antes de
staging debe evaluarse una actualización controlada de Jest/CLI y Sequelize,
sin aplicar cambios automáticos.

## Limitaciones y riesgos

La restricción de no superposición temporal de versiones legales se protege
mediante índices, checks y validación transaccional pendiente de endpoint. No
se instaló `btree_gist` ni se modificaron extensiones PostgreSQL. La lógica de
consumo atómico de tokens y el proveedor de correo corresponden a 1.4.4.
Las cinco imágenes locales no rastreadas quedaron fuera de los cambios.

## Corrección de GHSA-ghv9-86vm-4v8m

La versión afectada confirmada fue `cross-spawn@7.0.6`. La consulta oficial de
npm mostró que no existen `7.0.7` ni `7.0.8`; la primera versión 7.x posterior
disponible es `7.1.2`, publicada bajo MIT, con Node `>=8` y procedencia del
repositorio `moxystudio/node-cross-spawn`. Su integridad publicada fue
`sha512-8BPK2r+sKWC8sDinRwLwrFMq2lXTBBwzYYEB9LiCznfMurOi4FOvQflq3XOLGG+HPdMSVpe+k/s96+AtDEOgPg==`.

En backend, `npm update cross-spawn` produjo únicamente el cambio transitivo
`7.0.6 → 7.1.2`; la auditoría pasó de 24 vulnerabilidades (23 moderadas, 1
crítica) a 23 moderadas y 0 críticas. Producción conserva 2 moderadas de
`sequelize`/`uuid`.

Frontend también contiene el árbol afectado, pero npm propuso 131 cambios
transitivos adicionales al actualizar el lockfile, además de un fallo `EPERM`
por un binario nativo en uso durante `npm ci`. Esos cambios fueron descartados
y `frontend/package-lock.json` quedó sin modificaciones. Frontend sigue
pendiente de una actualización acotada reproducible.

No se aplicaron migraciones nuevas en `seguria_dev` porque la solicitud exige
resolver la vulnerabilidad en ambos proyectos antes de tocar esa base.

## Corrección final de frontend y cierre técnico

Se añadió en `frontend/package.json` el override explícito de
`cross-spawn` a `7.1.2`. La regeneración acotada del lockfile actualizó el
paquete afectado y su integridad, sin actualización masiva de dependencias.
La instalación normal con `npm ci` finalizó correctamente en frontend y
backend.

La verificación final de frontend quedó en `cross-spawn@7.1.2`, con 8 suites
y 29 pruebas aprobadas, lint, Prettier, typecheck y build aprobados. La
auditoría no conserva vulnerabilidades críticas; la auditoría de producción
no reporta vulnerabilidades. Persisten advertencias moderadas de dependencias
transitivas de desarrollo y avisos de mantenimiento/deprecación durante la
instalación.

Tras las validaciones, las cinco migraciones de identidad y consentimiento se
aplicaron correctamente en `seguria_dev`; el estado de migraciones quedó
completamente `up`. No se modificaron las cinco imágenes locales no
rastreadas.
