# ADR 0028 · Tablas de roles y asignación

- Estado: Aceptado (aprobado por la responsable) · Fecha: 2026-12-08
- Cubre la brecha C03 (enunciado FWD, sección 4; anteproyecto, modelo relacional)

## Contexto

El rol era una columna `users.role` con una restricción CHECK. El enunciado pide usuarios, roles y la
tabla que los relaciona.

## Decisión

- `roles` es un catálogo cerrado de solo lectura; `user_roles` es la **fuente de verdad**, con un
  único rol efectivo por usuario (`UNIQUE (user_id)`; la clave primaria conserva la forma N:M).
- `users.role` se **conserva como copia derivada protegida**. Una FK compuesta diferida impide que
  diverja o que falte la asignación; escribirla directamente falla (`SG002`). Al crear una cuenta
  actúa como semilla de la asignación.
- Las lecturas de autorización (middleware, JWT, servicios) y los contratos HTTP no cambian: leen una
  copia que la base mantiene idéntica. La única escritura de la API (`assignAccess`) actualiza
  `user_roles` y sigue revocando las sesiones.
- La base rechaza el ascenso directo de una cuenta existente a `platform_admin` (`SG002`) y que un
  usuario que no sea gestor tenga organización (`SG003`). Las funciones de los disparadores fijan su
  `search_path`.

No se elimina la columna: obligaría a reescribir consultas, pruebas y scripts sin beneficio funcional
inmediato.

## Reversión

Las dos migraciones son reversibles sin pérdida: la columna ya contiene la asignación vigente
(comprobado en `seguria_test` con los tres roles).

## Riesgo residual (estado anterior a la enmienda)

La protección no es completa frente a SQL arbitrario con el rol de base de la aplicación: puede
**insertar** una cuenta `platform_admin` nueva, incluso recreando una existente tras borrar sus filas,
y degradar un administrador. La API no ofrece ninguna de esas operaciones. Cerrarlo en base exigiría
crear los administradores solo con el migrador (R107).

## Enmienda 2026-12-08 · Mínimo privilegio para `platform_admin` (R107)

Autorizada por la responsable en el encargo de cierre. Migración `20261212000001`.

- Solo el dueño de las tablas (migrador u operación) puede **conceder o retirar** `platform_admin`:
  alta, ascenso, upsert, borrado de la asignación y degradación fallan con `SG002` para la
  aplicación.
- `users.id` es inmutable para la aplicación (permutarlo permitía heredar la asignación de otra
  cuenta), un administrador anonimizado no puede reutilizarse y su correo solo cambia al
  anonimizarlo.
- `reject_closed_account` fija su `search_path`, como las demás guardas.
- `user_roles` sigue siendo la única fuente de autorización; no se añadió ningún superusuario ni
  función `SECURITY DEFINER`.
- **Alta controlada:** la cuenta nace como `insured` y la asciende el migrador
  (`UPDATE user_roles`). Los fixtures manuales ya usan el migrador.

Pruebas con el rol real de la aplicación en `tests/integration/user-roles.test.js`.

**Riesgo residual (R110):** la aplicación necesita escribir contraseñas, sesiones y tokens de
recuperación de cualquier cuenta, así que con SQL arbitrario aún podría **suplantar** a un
administrador existente, o inutilizarlo (suspenderlo o borrarlo). Cerrarlo exigiría separar la
autenticación administrativa de la aplicación.

## Enmienda 2026-12-08: R110 (migración `20261213000002`)

El rol de la aplicación ya no puede borrar una cuenta `platform_admin` ni cambiar su estado fuera de
`pending_email_verification → active → pending_deletion → deleted`, y la base impone la fecha de
`audit_logs`. Sin `SECURITY DEFINER`; el dueño de las tablas conserva la operación.

**Residual (R110 reducido, no cerrado):** con SQL arbitrario aún se puede cambiar su contraseña,
crear sesiones o tokens de recuperación y encadenar la baja, porque esos mismos flujos son legítimos
para la aplicación. Cerrarlo requeriría separar identidades de base por operación (rediseño).
