# Supabase demo · cierre técnico de la tarea 2.0.2 (2026-12-04)

Rama `Ana`. Revisión independiente (Codex): **APTO CON OBSERVACIONES**. Sin secretos; sin nuevas operaciones remotas
(no se repitieron migraciones, ni asignaciones SCRAM, ni undo).

## Observaciones resueltas

| Obs.                           | Corrección                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                              |
| ------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| A. Preload sin lista blanca    | `ALLOWED_SCHEMAS = ['seguria_meta']`; otro valor (`public`, `seguria`, arbitrarios, no cadenas) se rechaza **antes** de consultar la base. Mantiene existencia + `USAGE`/`CREATE` en solo lectura. Pruebas positivas/negativas en `demo-migration.test.js`.                                                                                                                                                                                                                                                                                             |
| B. Contrato con Sequelize      | Versiones instaladas: Sequelize **6.37.8**, sequelize-cli **6.6.5**, Umzug **2.3.0** (transitiva), pg 8.23.1. `package.json` y `package-lock.json` fijan `sequelize` y `sequelize-cli` exactas (sin `^`, sin cambios transitivos). `demo-migration-contract.test.js` ejecuta el sequelize-cli real con un `pg` simulado (`tests/support/demo-migrator/`): con precarga no se emite `CREATE SCHEMA` en `db:migrate:status`, `db:migrate` ni `db:migrate:undo`; sin precarga sí (control negativo); esquema ausente o no autorizado falla sin crear nada. |
| C. Scripts SCRAM reproducibles | `backend/scripts/demo-supabase/`: `scram.js`, `generar-sql-contrasenas.js`, `crear-env-demo.js`, `verificar-roles.js`, `Set-DemoRolePasswords.ps1`. Parametrizados, sin rutas personales ni identificadores. Prueba con el vector público RFC 7677 (ClientProof y ServerSignature). PowerShell 5.1: sintaxis verificada con el parser y prueba aislada con `psql` falso: ante fallo, la carpeta temporal se elimina y no quedan variables `PG*`.                                                                                                        |
| D. Documentación               | ADR 0020, guía de despliegue, riesgos R61/R63 (actualizados) y R66–R69 (nuevos), plan de implementación (tarea 2.0.2).                                                                                                                                                                                                                                                                                                                                                                                                                                  |

## Protecciones conservadas

`status`/`migrate`/`undo` siguen pasando por la lista blanca del runner, la validación de identidad y TLS `verify-full`;
`migrate:undo` exige `--confirm=<ref>`. Las nueve migraciones históricas no se modificaron.

## Riesgos residuales documentados

Dependencia controlada del preload (R66); retraso de autenticación del pooler como hipótesis (R67); `USAGE` residual sobre
`public` aceptado (R68); `migrate:undo` remoto no ejecutado (R69); `TRUST_PROXY` y rewrites Vercel → Render pendientes;
solo datos sintéticos.
