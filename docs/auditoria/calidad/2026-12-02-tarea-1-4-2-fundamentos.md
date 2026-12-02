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
