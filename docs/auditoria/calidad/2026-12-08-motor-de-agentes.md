# Evidencia · Motor de agentes y memoria (ADR 0032) · 2026-12-08

Proveedor **simulado** en todo. No se consultó DeepSeek ni Resend. Solo datos sintéticos.

## Verificaciones

| Verificación | Resultado |
|---|---|
| Backend | 1048 unitarias y 166 de integración en `seguria_test` |
| Cobertura backend (unitarias + integración, antes de las últimas pruebas) | sentencias 94,61 %, ramas 86,9 %, funciones 95 %, líneas 95,94 % |
| Frontend | 433 pruebas; cobertura de sentencias 91,58 %; typecheck, lint, formato y build |
| Aviso | el paquete JS del frontend supera 500 kB |
| Migración `20261214000001` | aplicada, revertida y reaplicada en `seguria_test`; aplicada en desarrollo y manual (31/31) |
| Respaldos cifrados previos | `20261208171325-protegido` (manual) y `20261208171334-dev-protegido`. No se ensayó su restauración |
| Entorno manual | `health` y `ready` en 200 en 3000 y 3001; ruta nueva responde 401 sin sesión; IA simulada, correo deshabilitado |

## Navegador (automatizado, Chrome, pila aislada sobre `seguria_test`)

11 de 11: delegación a CoverageAI y ExclusionAI, cálculo determinista, continuidad por memoria, recuperación tras nueva sesión, panel de memoria, sin desborde a 390 px, aislamiento frente a otra cuenta y sin errores de página.

**No es una validación manual de la responsable** ni usa las cuentas del entorno manual.

Una ejecución de integración con la pila de demostración activa sobre la misma base falló en 21 pruebas; con la base limpia pasaron las 166.

## CI

La CI #98 falló: la cobertura de ramas **solo con unitarias** (73,77 %) quedó bajo el mínimo de 75 %. Se había medido junto con la integración. Se añadieron pruebas unitarias (ramas 78,93 %) sin cambiar umbrales.

En este equipo una repetición falló por tiempos agotados con la CPU saturada, incluida una prueba de seguridad HTTP anterior a este cambio; las otras tres ejecuciones pasaron.

## Revisiones

- Diseño (subagente arquitecto) antes de programar.
- Código (subagente revisor): 14 hallazgos corregidos o, el de borrado concurrente de memoria, mitigado y declarado.

## No validado

- Decisiones, calidad, costo y latencia con DeepSeek real.
- Conjunto de evaluación de agentes con métricas.
- Interfaz revisada por la responsable.
