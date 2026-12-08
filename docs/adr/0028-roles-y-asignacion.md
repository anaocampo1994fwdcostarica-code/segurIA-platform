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

## Riesgo residual

La protección no es completa frente a SQL arbitrario con el rol de base de la aplicación: puede
**insertar** una cuenta `platform_admin` nueva, incluso recreando una existente tras borrar sus filas,
y degradar un administrador. La API no ofrece ninguna de esas operaciones. Cerrarlo en base exigiría
crear los administradores solo con el migrador (R107).
