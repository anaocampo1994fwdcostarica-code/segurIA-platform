# «No pudimos guardar el documento» en Analizar mi póliza: causa raíz

Fecha: 2026-12-10 · Rama local `Ana`, sin push · Autor: Claude Code

## Resultado

La carga falla porque **el backend que atiende el navegador (puerto 3001) ejecuta código anterior al de la pantalla**. No es el tamaño, el tiempo de espera ni el PDF.

La responsable autorizó actualizar el entorno manual y se hizo (ver «Entorno manual actualizado»). Falta confirmar la carga desde su navegador.

## Endpoint real

`/asegurado/polizas` → `AppRoutes.tsx` → `PoliciesPage.tsx` → `insuranceService.createPolicy` → `apiUpload` → **`POST /api/policies`** (proxy de Vite → `127.0.0.1:3001`).

`DocumentsPage.tsx` contiene un texto parecido, pero no interviene en esta pantalla.

## Evidencia

Reproducción en Chrome, por el proxy de Vite, contra `seguria_test`, con una cuenta sintética y un PDF válido de 39 páginas, 14 279 852 bytes (13,62 MiB). Campos enviados: `policyType=medical` y `file`. `Content-Length` 14 280 147, con `Authorization: Bearer` y sin cabecera CSRF (la ruta no la usa).

| Escenario | Respuesta | Duración | Mensaje en pantalla |
|---|---|---|---|
| Código de las 13:25 (`0ffb981`) | 400 `INVALID_POLICY` | 193–270 ms | **El reportado**, idéntico |
| Código actual, base sin la migración `20261222000001` | 500 `INTERNAL_ERROR` (PostgreSQL `23502`) | 1,0 s | Problema del servidor |
| Código actual, base migrada | **201** | 0,2–0,7 s | Pasa al análisis |

## Causa raíz

1. El proceso del 3001 arrancó el 10/12 a las 13:25:42 con `node src/config/start-manual.js`, sin `--watch`.
2. A las 15:47 el commit `ec532ba` hizo opcional `policyNumber` y la pantalla dejó de enviarlo.
3. El proceso antiguo aún lo exige: responde 400 `INVALID_POLICY`, sin errores por campo, y la pantalla mostraba el texto genérico.

Segundo obstáculo, que aparecería al reiniciar: `ec532ba` incluye la migración `20261222000001`. Sin ella, la carga responde 500.

**Alcance de la prueba:** la petición fallida del propio proceso 3001 no se capturó (habría requerido iniciar sesión contra `seguria_manual`). La atribución se apoya en la hora de arranque, la fecha de los archivos y la reproducción exacta con ese código. No se comprobó qué migraciones tiene `seguria_manual`.

### Eslabones descartados

Con la misma petición y el código actual se obtuvo 201: proxy de Vite (tamaño y tiempo), CORS/origen, autenticación, `multer` (`fileSize`, `fields`, `parts`), `express.json` (no interviene en multipart), `preparePdf` con 39 páginas y almacenamiento en disco local. No se probó Supabase (el 3001 manual no es el entorno de demo).

## Cambios

- Mensajes por código de error; el genérico queda para errores desconocidos. `INVALID_POLICY` aclara que el PDF no es la causa.
- Análisis: bloque «Datos clave de su póliza» (beneficios, coaseguro, copago si existe, deducible, límites, exclusiones), cada dato con su página. Sin dato: «No encontrado en el documento», o «en las páginas leídas» si la lectura no fue completa. No se muestra un saldo disponible: el documento solo da topes.
- Lector: reconoce el coaseguro (prompt `policy-reader.v6`). No guarda como monto el tope de un coaseguro y el estimador automático no calcula si hay coaseguro: pide el dato.
- Pruebas: PDF únicos para evitar el 409, textos actualizados y regresión de PDF grande repetido (`POST /api/policies`: 201 y después 409 con la póliza a abrir).
- Diccionario de datos regenerado y conteo de páginas sin uso retirado del selector de PDF.

## Verificación

| Comprobación | Resultado |
|---|---|
| Navegador: subida, 39 de 39 páginas, datos con página | Correcto |
| Navegador: PDF repetido / PDF dañado | Abre el análisis existente / mensaje propio |
| Frontend (Jest, tipos, lint, build) | 630/630, correcto |
| Backend unitarias | 1570 de 1572 (2 fallos anteriores) |
| Backend integración | 241 de 291 (50 fallos anteriores, 6 suites) |
| Cobertura unitaria | 86,19 % sentencias, 76,29 % ramas |

El análisis se probó **solo con el simulador**.

## Fallos que siguen abiertos (anteriores a este trabajo)

- **Los agentes ya no se activan al subir una póliza o una versión.** `ec532ba` retiró los eventos `policy_created` y `policy_version_added`, lo que contradice el ADR 0034. Explica casi todos los fallos de `agent-outbox-reliability`, `agent-real-consumption`, `ai-engine-admin`, `insights-routes` y la unitaria `business-routes`. Hay que decidir si fue intencional.
- La lectura segmentada (`643a38f`) cambió la secuencia de herramientas (`agents-memory`) y el caso de evaluación `PR-04` (`agent-evals`).
- `PATCH /api/policies/:policyId/metadata` no está clasificada en la matriz de exposición (unitaria `api-exposure`).
- Formato Prettier pendiente en `policy-reader-segments.js`, `InsuredDashboardPage.tsx` y `UnreadNotifications.tsx`: la CI puede rechazarlos.
- Los 2 fallos de Knowledge reportados antes **no se reprodujeron**: `intelligence.test.js` pasa completo.

## Sin verificar

- La carga en el entorno manual real y con el archivo `Poliza_ASSA_menos_de_15MB.pdf`.
- La lectura de un documento real: el simulador solo reconoce líneas con encabezados de prueba. Requiere DeepSeek y autorización; además, las reglas del proyecto exigen datos sintéticos.
- `policy-reader.v6` con el modelo real.
- La pantalla nueva en tamaño móvil.

## Entorno manual actualizado (con autorización, 10/12)

1. Control de gasto: `AI_REAL_EXECUTION` no figura en `.env.manual` (el valor por defecto es `off`) y `LLM_PROVIDER=simulated`. El proceso se arrancó además con `AI_REAL_EXECUTION=off`. No se editó el archivo.
2. Respaldo cifrado `20261210234603-protegido`: 18 de 18 entradas descifradas con suma correcta (volcado de la base y 17 PDF).
3. Única migración pendiente: `20261222000001`; solo permite nulos, no borra datos. Aplicada; 0 pendientes.
4. Backend del 3001 detenido sin `-Force` y arrancado con `npm run manual:watch`. `health` y `ready` responden 200, también a través del 5173.

Diagnóstico temporal: el proceso carga `%LOCALAPPDATA%\SegurIA\tools\request-log.js`, que anota método, ruta, estado, duración y código de error de las escrituras en `%LOCALAPPDATA%\SegurIA\logs\manual-3001-watch.log`. Desaparece al reiniciar el backend sin `NODE_OPTIONS`.

## Por qué `ec532ba` retiró la activación automática

Fue intencional. El encargo «Implementación del análisis inteligente de pólizas», entregado a Codex ese día, pide en su paso 2 que «el usuario inicia expresamente el análisis» y que no haya llamadas automáticas a la IA al entrar a la página o seleccionar un archivo. El informe del cambio lo declara: la carga ya no inicia eventos automáticos. No se revirtió.

Lo que quedó sin hacer:

- El ADR 0034 no se actualizó y sigue diciendo que «póliza incorporada» activa agentes.
- Las pruebas que esperan los eventos siguen en rojo.
- Al agregar una **versión** nueva ya no se lanza ninguna lectura: hay que pulsar «Analizar póliza».
- El encargo no pide literalmente retirar los eventos del backend; es la forma en que se cumplió.

Recomendación: registrar una enmienda al ADR 0034 y actualizar las pruebas. Restaurar los eventos exigiría quitar la llamada que hoy hace la pantalla, para no ejecutar la lectura dos veces.

## Segundo fallo: «El servidor tuvo un problema» tras el reinicio (10/12)

**Petición:** la subida de la responsable **no figura** en el registro del 3001 y el archivo de errores quedó vacío; no existe stack trace del backend.

**Causa comprobada del mecanismo:** `npm run manual:watch` (`node --watch`) se reinicia en Windows cuando cambian solo los metadatos de un archivo. Cambiar la fecha de último acceso de `src/app.js`, sin tocar contenido ni fecha de escritura, reinició el proceso. Leer archivos actualiza esa fecha. El registro mostraba varios reinicios sin cambios de código. Mientras el backend no escucha, el proxy responde 502 y la pantalla muestra ese mensaje.

**Límite:** como la petición no dejó rastro, que coincidiera con un reinicio es una inferencia; no se conoce su hora exacta.

**Descartado:** con el archivo reportado (14 320 204 bytes), en `seguria_test` y el código actual, `POST /api/policies` respondió 201 en 2,4 s. Datos de prueba eliminados.

**Corrección:** el backend manual quedó con `npm run manual` (sin vigilancia), `AI_REAL_EXECUTION=off`. Con el mismo cambio de metadatos ya no se reinicia. Sin cambios de código ni de datos. Tras editar código hay que reiniciarlo a mano. Esto sustituye la recomendación anterior de usar `manual:watch`.

**Al reintentar:** `seguria_manual` ya contiene ese mismo archivo como póliza desde el 9/12 (consulta de solo lectura; el lector contó 37 páginas, no 39). Desde la misma cuenta se espera 409 `DUPLICATE_POLICY_DOCUMENT` y que se abra el análisis existente, no 201.
