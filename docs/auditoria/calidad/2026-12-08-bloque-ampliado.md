# Bloque ampliado · evidencia del 2026-12-08

Solo datos sintéticos. IA simulada y correo deshabilitado. Sin despliegue ni cambios en Supabase.

## Ronda consolidada final

| Verificación | Backend | Frontend |
| ------------ | ------- | -------- |
| Suites / pruebas | 100 / 1170 correctas | 42 / 427 correctas |
| Cobertura (sentencias · ramas · funciones · líneas) | 94.8 · 87.95 · 95.02 · 96.05 % | 91.49 · 83.54 · 90.92 · 93.03 % |
| Lint y formato | Correctos | Correctos |
| Typecheck y build | — | Correctos (aviso de Vite: un bloque mayor de 500 kB) |

## Migraciones `20261213000001` y `20261213000002`

- `seguria_test`: aplicadas, revertidas y reaplicadas.
- `seguria_dev` y `seguria_manual`: 28 → 30, después de crear respaldos cifrados
  (`20261208155826-dev-protegido` y `20261208155825-protegido`).
- Huella de las cuentas existentes (rol, estado, correo y contraseña) idéntica antes y después.
- Simulacro de restauración del respaldo manual nuevo: aprobado, con las migraciones nuevas
  aplicadas sobre la copia.

## Recorrido en navegador (`http://localhost:5173`): 42 de 42

Chrome automatizado, con un lanzador temporal fuera del repositorio (captura activa, sin claves de
proveedores y salidas externas bloqueadas); no se modificó ningún `.env`. Cuatro cuentas desechables,
eliminadas al terminar; quedan sus eventos en `audit_logs` e `integration_logs`, que son de solo
inserción. Gestor y administrador desechables se asignaron con el rol migrador.

- Registro, consentimientos, captura, verificación, inicio de sesión y panel.
- Rechazo de enlaces reutilizados, inválidos y vencidos; captura de un solo uso.
- Estado de entrega diferenciado (con filas sintéticas), perfil de los tres roles, panel de
  integraciones sin «operativo» y rechazo de acceso entre roles.
- Sin desbordamiento horizontal a 320, 390 y 1280 px en las pantallas recorridas.
- 0 intentos contra DeepSeek, 0 salidas bloqueadas y ningún token en el registro del servidor.

No sustituye una validación manual de la responsable ni una auditoría de accesibilidad.

## Rendimiento (RNF-05)

`node scripts/performance-check.js 30`: 10 usuarios concurrentes, 9 operaciones (lecturas, cambio de
nombre y alta de gasto), 2700 peticiones en 16 s. **p50 53 ms · p95 104 ms · máx 347 ms.** Pool de 5
conexiones, Node 24.13.0, 12 CPU lógicas. Excluye inicio de sesión e IA. Local; no extrapolable.

## Revisión de código

Revisión de arquitectura previa y revisión posterior del backend. Seis hallazgos corregidos: baja que
podía completarse sin borrar objetos remotos, clave de cifrado de longitud no válida, objeto huérfano
tras una subida fallida, estado «operativo» por eventos irrelevantes de Resend, caídas presentadas
como 404 e independencia incompleta de la clave documental.

## No verificado

Supabase Storage real, IA en demo desplegada, webhook de Resend, workflows publicados, HTTPS, copia
externa de claves y lector de pantalla.
