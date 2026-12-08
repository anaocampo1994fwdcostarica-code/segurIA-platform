# Validación consolidada del segundo avance · 2026-12-08

Ejecutada en el equipo de desarrollo contra `seguria_test` (identidad y marcador verificados), con
`LLM_PROVIDER=simulated` y sin claves de DeepSeek ni de Resend. Umbrales sin cambios.

| Comprobación | Resultado |
| ------------ | --------- |
| Backend: lint y formato | Correcto |
| Backend: `npm run test:coverage` | 93 suites, **1089/1089** pruebas |
| Backend: cobertura (sentencias · ramas · funciones · líneas) | 92,24 · 86,81 · 92,90 · 93,38 % |
| Frontend: lint, formato, tipos y build | Correcto (aviso de tamaño de fragmento en el build) |
| Frontend: `npm run test:coverage` | 38 suites, **392/392** pruebas |
| Frontend: cobertura (sentencias · ramas · funciones · líneas) | 91,01 · 83,34 · 90,30 · 92,54 % |
| Migración `20261212000001`: revertir y aplicar | Correcto |
| Consulta posterior a migraciones de Supabase, adaptada a `seguria_test` | 13/13 `ok` |
| Simulacro de restauración | Aprobado ([resultados](../../despliegue/respaldo-y-restauracion.md)) |

## Incidencias durante la preparación

La suspensión del equipo (Modern Standby) interrumpió varias ejecuciones y provocó fallos por tiempo
límite. Repetidas con el equipo activo, pasaron todas.

## Revisión de código

Una pasada sobre R107, R108, R109 y el simulacro: sin vías de escalamiento, redirecciones abiertas ni
guardas perdidas. Corregidos: el simulacro podía aprobar con archivos ausentes, limpieza ante un
arranque fallido, herencia de variables `PG*`, sonda de ascenso ambigua y condición de la
verificación de Supabase; añadida la protección del correo de un administrador. Queda aceptado como
riesgo residual (R110) que la aplicación puede borrar una cuenta administradora.

## No realizado

Sin ensayo del guion en navegador, sin ejecución contra Supabase, sin verificación de descifrado y
sin aplicar la migración nueva en `seguria_dev` ni `seguria_manual`. La prueba de R108 reconstruye el
árbol de rutas en lugar de montar `Routing.tsx`.
