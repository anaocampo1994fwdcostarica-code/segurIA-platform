# Registro de riesgos

## Riesgo de registro público

- **R37:** enumeración o abuso del registro público. Mitigación parcial:
  respuesta `202` genérica para solicitudes válidas, restricción única de correo,
  validación estricta y máximo de cinco intentos por IP cada quince minutos. La
  equivalencia temporal es razonable, no absoluta.

- **R38:** fallo entre commit de cuenta y entrega de correo. Mitigación parcial:
  el envío ocurre después del commit, la cuenta permanece pendiente y existe
  reenvío seguro; no hay outbox ni cola persistente autorizada.
- **R39:** rate limiting en memoria insuficiente en múltiples instancias.
  Estado abierto; requeriría almacenamiento coordinado como Redis, fuera del
  alcance actual.

## Riesgos de la prueba controlada de Resend

- **R40:** el lÃ­mite por cuenta depende de `created_at` y no distingue el token
  inicial de un reenvÃ­o. MitigaciÃ³n: cinco emisiones totales en 24 horas,
  cooldown de 60 segundos bajo bloqueo transaccional y conservaciÃ³n del token
  vigente. Estado mitigado parcialmente.
- **R41:** un entorno manual no aislado podrÃ­a contaminar `seguria_dev` o
  coincidir con Jest. MitigaciÃ³n: no habilitar Resend hasta contar con una base
  manual independiente autorizada; `EMAIL_TEST_RECIPIENT` obligatorio y
  fail-closed. Estado abierto.
- **R42:** el seguimiento de aperturas/clics depende de configuraciÃ³n del
  proveedor y no se verifica desde el adaptador. MitigaciÃ³n: confirmarlo
  manualmente en Resend antes de cualquier prueba real. Estado abierto.

## Riesgos trasladados a fase 9

- **R43:** Resend reescribe enlaces con el remitente de pruebas y conserva el
  fragmento dentro de la URL de tracking. No se enviarÃ¡n tokens vÃ¡lidos con
  `onboarding@resend.dev`; requiere dominio propio, tracking controlado y prueba
  inocua. Estado abierto.
- **R44:** open tracking no confirmado para la cuenta y remitente de pruebas.
  MitigaciÃ³n: confirmaciÃ³n en panel, configuraciÃ³n de dominio y validaciÃ³n
  contractual antes del despliegue. Estado abierto.
- **R45:** no existe entorno manual sandbox independiente. MitigaciÃ³n: diseÃ±ar y
  autorizar aislamiento antes de la prueba integral. Estado abierto.

## Seguimiento correctivo de la tarea 0.7

- **R16:** se mantiene en monitoreo. La auditoría npm actual no pudo consultar el registry; no se confirma ni se descarta el antecedente histórico sin una auditoría ejecutada correctamente.
- **R17:** se mantiene en monitoreo. Las vulnerabilidades de herramientas de desarrollo tampoco pudieron verificarse con npm audit en este entorno.
- **R18:** se mantiene mitigado parcialmente. La separación de archivos no aísla credenciales frente al mismo usuario de Windows y OneDrive puede sincronizar archivos privados.
- **R19:** se mantiene abierto. Las pruebas verifican identidad efectiva, marcador `seguria:test`, usuario, base y aislamiento de `seguria_meta`; no se ejecutaron cambios sobre `seguria_dev`.
- **R20:** se mantiene mitigado. TypeScript está fijado mediante lockfile y las verificaciones de typecheck/build pasan.
- **R21:** abierto. No se investigaron ni modificaron privilegios `PUBLIC` de otras bases de la instancia compartida.
- **R22:** abierto en monitoreo. Babel 7 y ESLint 9 pasan las verificaciones actuales, pero requieren mantenimiento al actualizar Jest, React o TypeScript.

La falta de conectividad al endpoint de advisories de npm queda registrada como
limitación pendiente; no se declara mitigada ninguna vulnerabilidad con base en
resultados no obtenidos.

## Riesgos incorporados en la consolidación documental

| # | Riesgo | Probabilidad | Impacto | Mitigación | Estado |
|---|---|---:|---:|---|---|
| R23 | Tratar datos sensibles sin validación jurídica y consentimiento aplicable | Media | Crítico | Solo datos sintéticos; documentos preliminares; validación jurídica antes de datos reales | Abierto |
| R24 | Evidencia insuficiente de consentimiento, revocación o solicitudes de derechos | Media | Alto | Diseñar trazabilidad y centro de privacidad antes de implementar | Abierto |
| R25 | Transferencia internacional o uso de IA sin condiciones verificables | Media | Alto | Revisar proveedor, contrato, minimización y controles técnicos antes de habilitarlo | Abierto |
| R26 | Conservación o eliminación incompatible con la finalidad | Media | Alto | Definir plazos y eliminación verificable con validación jurídica | Abierto |
| R27 | Tratamiento de datos de terceros o menores sin evaluación específica | Baja | Crítico | Revisión jurídica y controles de alcance antes de admitirlos | Abierto |
| R28 | Exposición de documentos privados por autorización insuficiente | Baja | Crítico | `AccessContext`, pruebas de aislamiento y revisión de endpoints | Abierto |
| R29 | Pérdida de trazabilidad entre fuentes, decisiones y agentes | Media | Medio | ADR, inventarios, auditorías con procedencia y continuidad Claude Code/Codex | Abierto |
| R30 | Referencias de acciones no fijadas por SHA completo | Baja | Medio | SHA completos fijados y ejecución remota #8 informada como exitosa; conservar seguimiento ante futuras actualizaciones | Mitigado |
| R31 | Preparación de PostgreSQL CI divergente de las guardas locales | Baja | Alto | Reutilizar configuración, marcador, roles mínimos y pruebas de identidad | Abierto |
| R32 | Mantenimiento limitado de `swagger-ui-express` y dependencia transitiva de `swagger-ui-dist` | Media | Medio | Mantener versión exacta, revisar avisos y actualizar solo con validación | Abierto |
| R33 | Telemetría de instalación de Scarf activada accidentalmente | Baja | Medio | `scarfSettings.enabled=false`, `SCARF_ANALYTICS=false` y revisión del lockfile | Mitigado |
| R34 | Exposición accidental de documentación técnica | Baja | Alto | Habilitar solo en desarrollo/pruebas; producción deshabilitada por defecto y pruebas de regresión | Mitigado parcialmente |
| R35 | Integración futura de Swagger UI con CSP/Helmet no implementados | Media | Medio | No afirmar controles inexistentes; revisar seguridad perimetral antes de staging | Abierto |

> Responsable del proyecto y del seguimiento de riesgos: **Ana María Ocampo Esquivel** · FWD Costa Rica · 2026

| # | Riesgo | Probabilidad | Impacto | Mitigación | Responsable | Estado |
|---|---|---|---|---|---|---|
| R01 | La IA inventa coberturas o exclusiones | Media | Alto | Citas obligatorias, validación de citas (existencia, autorización, versión, correspondencia), respuesta de información insuficiente, avisos en la interfaz. Estas medidas reducen pero no eliminan el riesgo | Ana María Ocampo Esquivel | Abierto |
| R02 | Fuga de datos entre organizaciones | Baja | Crítico | `AccessContext` obligatorio, filtros en consultas, `404` para lo ajeno, pruebas de aislamiento en CI | Ana María Ocampo Esquivel | Abierto |
| R03 | Gestor o administrador accede a documentos privados | Baja | Crítico | Tres clasificaciones con CHECK, ningún endpoint administrativo de contenido privado, pruebas de integración | Ana María Ocampo Esquivel | Abierto |
| R04 | Transferencia de datos personales a DeepSeek fuera de Costa Rica | Media | Alto | Solo datos sintéticos; minimización; consentimiento; revisión de términos antes de datos reales | Ana María Ocampo Esquivel | Abierto |
| R05 | Mala extracción de PDF | Media | Medio | Estado `needs_review`, confirmación del usuario, correcciones como datos derivados | Ana María Ocampo Esquivel | Abierto |
| R06 | PDF escaneado sin texto | Media | Bajo | Aviso claro al usuario; OCR fuera del alcance inicial | Ana María Ocampo Esquivel | Abierto |
| R07 | Correos duplicados entre Express y n8n | Media | Medio | Backend como único emisor; `dedupe_key` único | Ana María Ocampo Esquivel | Abierto |
| R08 | Eliminación incompleta de archivos externos | Media | Alto | Procedimiento en dos fases, idempotente y reanudable | Ana María Ocampo Esquivel | Abierto |
| R09 | Números de emergencia desactualizados | Baja | Alto | Solo números verificados con fuente y fecha; 911 primero en CR | Ana María Ocampo Esquivel | Abierto |
| R10 | Filtración de secretos (API keys, JWT) | Baja | Alto | `.env` ignorado, `.env.example` sin valores, secretos fuera de `platform_settings`, rotación | Ana María Ocampo Esquivel | Abierto |
| R11 | Costo o indisponibilidad de DeepSeek | Media | Medio | Rate limit por usuario, `max_tokens`, registro de uso, error `502` genérico | Ana María Ocampo Esquivel | Abierto |
| R12 | Plazo insuficiente para los 16 módulos | Alta | Alto | Trabajo por bloques demostrables, estados honestos (implementado, parcial, pendiente) sin sacrificar seguridad | Ana María Ocampo Esquivel | Abierto |
| R13 | Cronograma desalineado con los entregables oficiales | Media | Alto | Incorporar el plan de producción y el documento del proyecto final al repositorio y revalidar el plan | Ana María Ocampo Esquivel | Abierto |
| R14 | Diferencias entre el diseño implementado y la identidad visual aprobada | Media | Medio | Incorporar libro de marca y mockups antes de construir la interfaz | Ana María Ocampo Esquivel | Abierto |
| R15 | Rendimiento de bcrypt con factor 12 | Baja | Bajo | Medir el tiempo de hash; ajustar si fuera necesario mediante un ADR | Ana María Ocampo Esquivel | Abierto |
| R16 | Vulnerabilidad moderada en `uuid` 8.3.2 (GHSA-w5hq-g745-h8pq), transitiva de `sequelize` (producción) | Baja | Bajo | Solo afecta v3/v5/v6 con parámetro `buf`; Sequelize usa `uuidv1()` y `uuidv4()` sin `buf` y los UUID de SegurIA los genera PostgreSQL. No se aplica `audit fix --force` (instalaría Sequelize 3). Revisar al publicarse una versión de Sequelize 6 corregida | Ana María Ocampo Esquivel | Aceptado (monitoreo) |
| R17 | Vulnerabilidades moderadas en `glob`, `minimatch`, `editorconfig`, `js-beautify` (GHSA-3g3m-2fjr-6pw4, GHSA-g3hv-75wg-m249), transitivas de `sequelize-cli` (solo desarrollo) | Baja | Bajo | Herramienta local que no se despliega ni procesa entradas de usuarios; `js-beautify` solo se usa al generar plantillas, no al migrar. No se aplica `audit fix --force` (bajaría sequelize-cli a 6.6.2) | Ana María Ocampo Esquivel | Aceptado (monitoreo) |
| R19 | Pruebas de integración que alteren datos de desarrollo | Media | Medio | Antes de la tarea 0.7 se crea `seguria_test`; la configuración de pruebas nunca apunta a `seguria_dev` | Ana María Ocampo Esquivel | Abierto |
| R20 | Actualización accidental a TypeScript 7 o 6.1 rompe ESLint | Baja | Medio | Versión fijada con `~6.0.3` y `package-lock.json` versionado (ADR 0015) | Ana María Ocampo Esquivel | Mitigado |
| R18 | Credencial del migrador legible en el equipo local | Media | Medio | Separada en `.env.migrations`; el servidor se niega a arrancar si la recibe (ADR 0014). No es aislamiento del sistema operativo; en staging/producción, solo en la plataforma de despliegue | Ana María Ocampo Esquivel | Mitigado parcialmente |
\n+## R36 — validaciÃ³n visual integral pendiente
\n+La revisiÃ³n manual de la landing y de la nueva pÃ¡gina empresarial en los viewports definidos permanece pendiente antes de una publicaciÃ³n comercial.
