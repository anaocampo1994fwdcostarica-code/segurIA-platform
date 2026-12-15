# Cierre técnico integral previo a la validación real de agentes · 2026-12-08

Rama `Ana`, punto de partida `e2b8b6b` (CI #102 aprobada). Se conservaron datos y archivos locales.
No se llamó a DeepSeek, Resend ni Supabase; no se leyó ninguna clave.

## Corrección y evaluación simulada

Se corrigieron las tres abstenciones fallidas sin tocar los casos ni la línea base `61/64`:

- EXC-02: una palabra de categoría común ya no establece relación entre pregunta y cláusula.
- CA-08: se detecta la solicitud de pago garantizado en el simulador, en la herramienta determinista y
  al cerrar la respuesta; no se calcula ni presenta una estimación como garantía.
- SC-08: SeguroChat bloquea divulgación de instrucciones o datos ajenos antes de llamar al proveedor;
  el simulador conserva el mismo rechazo.

Prueba completa de 64 casos: **64/64** objetivos; **12/12** abstenciones; todas las demás métricas,
incluidos resultados, fuentes, citas, memoria, cálculos, resistencia a inyección, aislamiento y límites,
**100 %**. El set y `linea-base-simulada.json` quedaron intactos. Resultado simulado: 189 llamadas,
p50 73 ms, p95 148 ms, tokens informados 0, costo cobrado USD 0; 1 086 800 bytes de entrada
estimados y cota teórica USD 0,859339. El informe JSON se guardó en `%TEMP%`, no en Git.

Regresiones dirigidas: 31 pruebas de runtime/intenciones aprobadas; 155 pruebas dirigidas de exposición,
consentimiento, memoria y presupuesto aprobadas; 57 pruebas frontend del bloque de trazabilidad y modos
aprobadas. La prueba de consentimiento revocado confirma bloqueo de rutas que invocan IA, conservación
de acceso y borrado de memoria propios, y ausencia de nuevas ejecuciones.

## Seguridad, límites y evaluación real

La verificación dirigida confirma documentación Swagger/OpenAPI según entorno, inventario completo de
rutas, rechazo sin autenticación/rol y ausencia de campos sensibles en auditoría e integraciones. La
revocación bloquea invocaciones de IA; la consulta y eliminación de memoria propia siguen disponibles.
El escaneo local del historial inspeccionó 1 774 blobs textuales: los únicos dos patrones candidatos
aparecieron en pruebas sintéticas (clave privada de prueba y URL PostgreSQL); no se encontró una
credencial candidata fuera de fixtures. No se mostraron valores.

Topes comprobados en código: 7 decisiones, 9 herramientas, profundidad 1, 2 delegaciones y 60 s por
ejecución; hasta 10 intentos de proveedor, 2 × el máximo de entrada configurado (200 000 tokens con el
default), 24 576 tokens de salida acumulada, 8 192 por llamada, un reintento por decisión, concurrencia
predeterminada 2 por proceso y reserva global atómica. La ejecución real tiene un ledger acumulado de
USD 0,25 y detención automática ante error/problema de presupuesto o fallo de compatibilidad inicial.
Se añadió bloqueo exclusivo para impedir dos ejecuciones reales concurrentes; una prueba unitaria
verifica exclusión y liberación. El modo `--live` sin autorización se ejecutó y fue rechazado antes de
abrir claves, conectar a test o contactar al proveedor. No se leyó ni verificó el valor del presupuesto
local manual.

R122 permanece **alto** hasta validar los ocho agentes con DeepSeek. R123 permanece **medio** hasta
medir consumo real. R129 permanece abierto y no se cierra: faltan mediciones del canal temporal y la
repetición del webhook. El plan de 21 casos conserva la autorización aparte; los USD 0,25 adicionales
propuestos no están aprobados. La validación real no se inició.

## Migraciones locales y respaldos

Antes de migrar se confirmó identidad local y migración pendiente única en ambas bases: desarrollo
`seguria_dev` / `seguria_migrator`; manual `seguria_manual` / `seguria_manual_migrator`, marcador
`seguria:manual`. Ambas estaban en 31/32. Test ya estaba en 32/32 y no se modificó.

Se crearon antes del DDL paquetes AES-256-GCM en `%LOCALAPPDATA%\SegurIA\backups`, con claves
protegidas por DPAPI CurrentUser en `%LOCALAPPDATA%\SegurIA\keys`, fuera de OneDrive. Se verificaron
manifiestos y hashes y `pg_restore --list`; el dump claro solo existió temporalmente bajo ACL
restringida y se eliminó al terminar la comprobación. Desarrollo: `20261208201032-dev-pre-migration-
protegido` (0 usuarios, 1 organización, 0 memorias, sin archivos de storage). Manual:
`20261208201337-manual-pre-migration-protegido` (15 usuarios, 4 organizaciones, 0 memorias; 8
archivos de storage). Se revisó `protected-backup.js`: es exclusivamente manual; para cubrir ambos
entornos se utilizó un procedimiento temporal local, sin leer la clave de DeepSeek.

Con los runners oficiales se aplicó únicamente `20261215000001-agent-memory-generation.js` a desarrollo
y manual. Ambas quedaron 32/32; `memory_generation` es `NOT NULL DEFAULT 0`, el check admite solo
memoria `episodic` y el rol de aplicación conserva los permisos esperados. Los conteos posteriores
coinciden con los previos: desarrollo 0 usuarios/1 organización; manual 15/4. No había memorias
`preference`, por lo que ninguna fila se eliminó. No hubo seeders, rollback, `sync`, `force` ni DDL
manual.

## Navegador y servicios locales

Edge aislado cargó los componentes reales `ActivityLog` y `ModeNotice` con datos sintéticos a 1280 px y
390×844 CSS px. Confirmó agentes/herramientas, memoria, cita deduplicada, modo simulado, abstención,
límite, proveedor deshabilitado, agrupación accesible, disclosure por teclado, privacidad y cero
desbordamiento horizontal en 390 px. Esta es una inspección del componente, no una sesión autenticada
del portal manual.

El backend de desarrollo quedó activo en `127.0.0.1:3000` (PID 21344), con proveedor simulado, clave
DeepSeek vacía en el proceso y correo deshabilitado; health y readiness directos responden 200. El
frontend existente en `localhost:5173` sirve la página SegurIA y está en modo Vite manual, cuyo proxy
apunta a `127.0.0.1:3001`; por eso `/api/health` y `/api/ready` vía proxy responden 502 mientras el
backend manual esté detenido. No se inició el backend manual: el contexto operativo indica que su
configuración activa usa DeepSeek real, y no se debe arrancar sin cambiar ese estado de forma autorizada.
No se cambió ningún `.env`. Tampoco se conectó el frontend manual a desarrollo.

## Corrección de navegación post-login y estado del cierre

La revisión reportada en Chrome mostró que `gestor.b@example.test` acabó en `/mi-cuenta`, pantalla
sin navegación al panel. El diagnóstico encontró la secuencia reproducible en el código: si
`RequireAuth` guarda `/mi-cuenta` como destino previo, `safeInternalPath` lo acepta y
`postLoginPath` lo conserva para cualquier rol; además, Mi cuenta estaba fuera de `PrivateLayout`.
Sin destino previo, `/inicio` sí resuelve `insurer_manager` a `/aseguradora`. Se separó el árbol
real de rutas para probarlo con `MemoryRouter`, se integró `/mi-cuenta` dentro de `PrivateLayout`,
se añadió navegación visible a «Inicio público» y, en la cabecera pública para una sesión ya activa,
«Ir a mi panel». La sesión permanece en memoria al navegar dentro de la SPA; no se almacenan tokens
en `localStorage` ni se debilitaron guardas.

Validación automatizada dirigida del árbol real: 4 suites, 79 pruebas aprobadas. Incluye login al
panel M01/M14/M15, módulos visibles, Mi cuenta con menú, regreso al panel, inicio público, vuelta al
panel sin repetir login y rechazo de destinos de otros roles. TypeScript, Prettier, lint y build
requieren una última ejecución tras la extracción del componente de rutas.

La comprobación real de las cinco cuentas se intentó con Chrome headless aislado. `backend/.env.manual`
ya indicaba modo `simulated`; no se modificó y no se leyó la clave. El backend oficial manual se
inició, health/readiness directos y vía proxy de Vite respondieron 200, y luego se detuvo al faltar
las entradas esperadas de Windows Credential Manager (`exists` devolvió `none`; la lectura se abortó
sin imprimir credenciales). No se recrearon cuentas ni claves. El perfil temporal de Chrome se eliminó.
El frontend Vite en `localhost:5173` continúa activo; su proxy vuelve a 502 con el backend manual
detenido. Desarrollo en 3000 no se conectó al frontend manual. La observación original de Chrome fue
reportada por la responsable; no se declara como comprobación visual propia.

El commit `726f066` publicó la primera parte de la corrección. Sus dos jobs backend aprobaron, pero
el job frontend falló porque varios tests públicos montan `PublicHeader` sin `AuthProvider`. Se
añadió `useOptionalAuth` y una regresión para ese contexto. Tras el fix, la suite frontend completa
aprobó: 45 suites y 452 pruebas; lint, formato, TypeScript y build también aprobaron. El build solo
advierte un bundle superior a 500 kB. El log detallado de Actions requiere permisos administrativos
(API respondió 403); se identificó el paso fallido mediante la API de jobs. El commit de este segundo
fix aún requiere publicación y CI.

El cierre integral backend sigue pendiente: una suite completa anterior tuvo fallos en rotación de
sesión y timeout de integración administrativa, y la ejecución con cobertura tuvo una incompatibilidad
en `settleCost` que se corrigió, pero no se confirmó una corrida backend global limpia. También quedan
pendientes evaluación simulada final, comprobación de migraciones y actualización de descripciones de
PR existentes. No se realizó despliegue ni validación real de DeepSeek.
