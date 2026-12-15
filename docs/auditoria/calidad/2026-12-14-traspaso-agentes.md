# Traspaso entre agentes — 2026-12-14 (estado final: CI en verde)

Este documento es el punto de partida de la próxima sesión. Sustituye los estados anteriores del mismo día.

**Léase primero «Cierre de la noche del 14 al 15/12».** La sección 0 y las siguientes se conservan como historial: donde digan otra cosa sobre ramas, PR, Supabase o la letra g, manda el cierre.

## Cambio de plan del 15/12: el rediseño lo hace Codex

**Decisión de la responsable (15/12):** el rediseño visual (Bloque 1 en adelante) lo implementa **Codex** en `feature/rediseno-portal`. Claude Code **no implementa nada del Bloque 1 ni toca esa rama**; Claude Code se dedica al despliegue con `docs/despliegue/guion-15-diciembre.md`. Cualquier cambio de código para el despliegue va en una rama `fix/*` desde `main` y llega a `main` por PR, nunca en `feature/rediseno-portal`.

### Estado de `feature/rediseno-portal` (publicada, sin PR)

- Sale de `origin/main` (`3ad2dc5`, con la letra g y el respaldo ya fusionados; CI de `main` en verde, corrida 160).
- Un commit propio: `10c9e78` «feat(agentes): nombres cortos en español en el submenú con el nombre técnico debajo». Cambia solo el submenú «Agentes IA» (campo `title` del catálogo, `navigation.ts`, `Sidebar.tsx`, `private-shell.css`), añade la **enmienda 2 al ADR 0038** y actualiza dos archivos de pruebas. La suite del frontend quedó en verde (83 suites, 896 pruebas, ramas 81,1 %).
- Se resolvió allí la contradicción entre el ADR 0038 y el documento del rediseño: nombres cortos en español con el nombre técnico debajo (12 px; SeguroChat no lo repite), SeguroChat dentro del desplegable y en el botón flotante, nunca suelto. Los **nombres largos** («Consultar coberturas y beneficios», etc.) quedan para los **títulos de página** de cada agente y del catálogo (Bloque 2).
- Pendiente aparte (no es del rediseño): `fix/` para que el chat flotante respete `?policyId=`/`?versionId=` y para que Escape lo cierre con el foco fuera. El caso de que el chat descarte la conversación al cambiar de ruta ya quedó anotado en el ADR 0038 (enmienda 2).

### Plan del arquitecto para el Bloque 1 (solo lectura; nada implementado)

- **Tokens** en `frontend/src/styles/tokens.css`, todos alias `var()`/`color-mix()` de los semánticos existentes (así heredan oscuro, alto contraste y daltonismo sin tocar `accessibility*.css`): escala `--text-xs … --text-xl`, `--text-screen-title`, `--text-metric`, `--control-height-sm`, `--icon-sm/md/lg`, `--line-hairline`, `--line-control`, `--surface-page`, `--surface-selected` (= `--color-info-surface`), `--surface-header-row`, `--surface-icon`, `--row-hover`, `--shadow-none`.
- **Hoja nueva** `frontend/src/styles/portal-ui.css`, importada en `main.tsx` después de `dashboard.css` y **antes** de `accessibility.css`. Sin sombras decorativas. En alto contraste, la selección se refuerza con borde (`outline`), no solo con color.
- **Componentes nuevos** en `frontend/src/components/design-system/` (con pruebas en `frontend/tests/design-system-portal.test.tsx`; el proyecto usa **Jest**): `ScreenHeader` (icono, h1, descripción, acciones), `Notice`, `StatusBadge` (envuelve `Badge`), `FilterBar` (el buscador siempre con `<label>`), `DataTable` (tabla real; en móvil pasa a tarjetas por CSS con `data-label`), `PolicyHeader`, `MetricStrip`, `SidePanel`, `Tabs` (roles `tablist/tab/tabpanel`, flechas, Inicio/Fin). Exportarlos en `index.ts`. `Button` gana el prop opcional `icon`; `Icon.tsx` gana iconos genéricos (`search`, `chevron`, `heart`, `sliders`, `layers`, `info`, `plus`, `download`). `DesignSystemPage` muestra todo para validar a ojo. Pruebas de CSS en `frontend/tests/portal-ui-css.test.ts`.
- **Encabezado de pantalla** (solo el encabezado, mismo `<h1>` y mismo texto) en `PolicyBenefitsPage`, `CostEstimatePage`, `PreAnalysisPage`, `ClaimsPage` (acción «+ Nuevo reembolso»), `InsuredDocumentLibrary` y `AgentWorkspace` (cubre CoverageAI y los demás agentes). Se limpian en el mismo cambio las reglas viejas de `h1`/lead en `policy-benefits.css`, `cost-estimate.css`, `preanalysis.css`, `claims-center.css`, `documents-library.css` (y `assistant.css` solo si define el h1 del agente). **No tocar:** `accessibility*.css`, `private-shell.css`, `dashboard.css`, backend.
- **Pruebas afectadas:** se esperan 0 a 3 de ~100 archivos (los que buscan el texto de la descripción: `cost-estimate-page.test.tsx`, `preanalysis-page.test.tsx`). Migrar una pantalla por commit y correr su prueba tras cada una. `tests/private-css-tokens.test.ts` debe seguir verde.
- **Orden de commits propuesto (9):** tokens y hoja base → iconos y botones → `ScreenHeader` y `Notice` → tabla, `StatusBadge`, `FilterBar` → `PolicyHeader`, `MetricStrip`, `SidePanel`, `Tabs` → catálogo en `DesignSystemPage` → encabezado en tres pantallas → encabezado en las otras tres → validación visual.
- **Estimación:** unas 11 h de trabajo asistido (9–13 h) más 0,5–1 h de revisión con el agente `revisor`.
- **Reglas del día de la responsable:** al terminar cada bloque, capturas a 1366×768 y 390 px junto a su referencia y su aprobación antes del commit; tras aprobar, commit y push en `feature/rediseno-portal` con la suite completa en verde; al cerrar cada bloque, estimar cuánto falta. El rediseño no hace nada de despliegue (Supabase, Render, Vercel, DeepSeek, Resend).

### Decisiones del rediseño (15/12)

Resueltas por la responsable:

1. **Descripciones bajo el título:** se conservan las actuales (no se alinean con las referencias).
2. **CoverageAI:** en el Bloque 1 solo recibe el encabezado; su pantalla propia con pestañas y tabla es del Bloque 2.
3. **Botón «+ Nuevo reembolso»:** se conserva hasta el Bloque 4 (allí se decide «Registrar reembolso»).
4. **Ancho del contenido** (`.private-main` limita a 84 rem): se decide en el Bloque 7.

Siguen vigentes:

5. Contradicciones del documento del rediseño con las reglas actuales: su §12 manda trabajar en `Ana` sin push, y prevalecen los ajustes de la responsable.
6. El arquitecto solo vio 3 de las 6 referencias (`mis-beneficios`, `coverage-ai`, `mis-reembolsos`); quien implemente debe revisar `estimar-costos`, `preanalisis` y `mis-documentos` antes de afinar el CSS.

### Bloque 1 «mínimo» (alcance que implementa Codex)

Sustituye al plan completo de 9 commits del arquitecto como alcance del Bloque 1. Solo esto:

- **Tokens** en `tokens.css` (alias de los semánticos existentes, sin tocar `accessibility*.css`): fondo blanco del área principal, **sin sombras decorativas**, **líneas finas** (`--line-hairline`, `--line-control`) y **superficies celestes** (`--surface-selected`, `--surface-header-row`, `--surface-icon`, `--row-hover`), más la escala tipográfica y de iconos indicada arriba.
- **`ScreenHeader`** aplicado a las **seis pantallas** (Mis beneficios, Estimar costos, Preanálisis, Mis reembolsos, Mis documentos y la página de agente/CoverageAI): mismo `<h1>` y mismo texto, descripciones actuales, CoverageAI solo el encabezado.
- **`StatusBadge`** y **`Notice`**.
- Cada componente nuevo con pruebas (Jest) y sin dependencias; ninguna carga llama al proveedor de IA.

**Lo demás se construye en el bloque donde se usa** (mapa propuesto por Claude Code a partir del documento del rediseño; confirmar al llegar a cada bloque):

- `Tabs`, `PolicyHeader`: Bloque 2 (PolicyReader, CoverageAI, ExclusionAI).
- `FilterBar` y `DataTable`: Bloque 2 (beneficios y exclusiones), Bloque 4 (documentos y reembolsos) y Bloque 6 (red de atención).
- `SidePanel`: Bloque 2 (detalle de un beneficio) y Bloque 4 (detalle de un reembolso).
- `MetricStrip`: Bloque 3 (resultado de Estimar costos) y Bloque 5 (Mis finanzas y dashboard).

Cierre del bloque: capturas a 1366×768 y 390 px junto a cada referencia y aprobación de la responsable antes del commit; después, commit y push en `feature/rediseno-portal` con la suite completa en verde, y estimación de lo que falta para los bloques siguientes.

## Cierre de la noche del 14 al 15/12

### Ramas y pull requests

- Fusionados: PR #12 (correcciones → `Ana`), #13 (`Ana` → `develop`), #14 (`develop` → `main`), #15 (corrección de la migración → `develop`) y #16 (`develop` → `main`, `822de6e`). La CI de `main` en `822de6e` terminó en verde.
- #14, #15 y #16 se fusionaron **antes** de que terminara su CI; las CI posteriores salieron en verde.
- `Ana` sincronizada con `main` en `c33375b` (sin el #15 ni el #16).
- **Sin PR todavía:** `feature/menu-agentes` (letra g, documento del rediseño y este traspaso) y `feature/respaldo-demo` (`3672187`, `8cc871f`). Se despliega desde `main`: lo que deba verse en la demo necesita PR a `develop` y después a `main`.
- El repositorio es **público a propósito**, para que el profesor pueda revisarlo. Solo datos sintéticos y sin secretos.

### Supabase (demo)

- Respaldo cifrado previo (9 migraciones): `%LOCALAPPDATA%\SegurIA\backups\20261215044650-demo-protegido`, clave en `keys\20261215044650-demo.dpapi`. Restauración **no probada**.
- **58 de 58 migraciones aplicadas** desde `main` el 14/12. `20261219000001` falló primero porque `addColumn` anteponía `public`; corregida en el #15.
- **Pendiente:** `verify-demo-supabase.sql` (lo ejecuta la responsable), contenido sintético y datos de demo. La activación de la cuenta y el resto del guion, en `docs/despliegue/guion-15-diciembre.md`.

### Letra g (hecha, sin PR)

- «Agentes IA» desplegable con página por agente, botón flotante de SeguroChat y enmienda 1 al ADR 0038. La opción suelta «SeguroChat» se retiró del menú; el submenú es compacto.
- Como la CI: lint, tipos, 896 pruebas, cobertura de ramas 81,09 % (mínimo 80 %) y build. `format:check` falla en local solo por `frontend/.chat-evidence/`, carpeta ignorada por Git.
- Revisada en navegador con base desechable e IA simulada. El último ajuste del menú se comprobó con captura de escritorio, no de móvil. No pasó por el agente `revisor`.

### Decisiones de la responsable para el despliegue

PDF en bucket privado de Supabase; DeepSeek con `AI_BUDGET_USD` y `AI_TOTAL_CAP_USD` en 0,50, un intento, `LLM_MAX_TOKENS=6144`, `AI_DEMO_ENABLED=true`, `AGENT_JOBS_ENABLED=true`, `AI_REAL_EXECUTION=automatic`; Resend gratuito hacia un único buzón que ella escribe en Render. No se ha creado ningún servicio en Render ni en Vercel.

### Bloque 1 del rediseño: aprobado para después del despliegue

- Documento: `docs/diseno/rediseno-visual-portal-asegurado-integracion-ocho-agentes.md`. Las imágenes de `docs/diseno/referencias/` son locales (ignoradas por Git).
- Rama `feature/rediseno-portal` desde `develop` (con la letra g ya fusionada). Push solo en esa rama, sin merge; un PR por bloque con la CI en verde. Capturas de escritorio y móvil junto a su referencia y aprobación antes de cada commit.
- Plan: tokens (tamaños, bordes, superficies celestes); encabezado de pantalla, ficha de póliza, franja de indicadores, barra de filtros, tabla que en móvil pasa a tarjetas, insignia de estado, panel lateral, aviso, pestañas, botones e iconos; componentes en `components/design-system/` con pruebas; se aplica solo el encabezado a las seis pantallas; sin dependencias nuevas; ninguna carga llama al proveedor.
- Textos que no se copian de las referencias: «Con cobertura», «Enviar preanálisis», «Solicitar reembolso» ni estados que la plataforma no puede conocer. Solo datos reales de la base de demostración.
- **El documento se leyó después de aprobar el plan.** Añade al Bloque 1 formularios, fondo blanco, diseño sin tarjetas ni sombras decorativas y líneas divisorias. **Contradicciones por resolver antes de los bloques siguientes:** pide nombres en español en el submenú (hoy son los técnicos, ADR 0038) y mantener «SeguroChat» suelto en el menú (se retiró el 14/12); su §12 manda trabajar en `Ana` sin push, y prevalecen los ajustes de la responsable.

### Entorno local

- La aplicación manual de la responsable (`npm run manual` en 3001, Vite en 5173) quedó en marcha; no la inició el asistente.
- **Incidente:** por no comprobar que esos puertos estaban ocupados, el asistente envió **un formulario de registro** (`daniela@example.test`, «Daniela Mora Rojas») a esa aplicación, es decir, a `seguria_manual`. No hubo inicio de sesión ni activación. Si no existía esa cuenta, puede haber quedado una pendiente de verificación. No se consultó ni se borró nada; revisarlo requiere autorización.
- La copia `..\baseline` (worktree en `592f43c`) es anterior a esta sesión.


## 0. Estado final (CI en verde)

### Integración por pull requests (actualiza los dos apartados siguientes)

- **PR #10 `fix/ci-verde` → `Ana`:** fusionado con merge commit (`99b5ca6`); contenido idéntico a `c9264b5`. Se fusionó antes de que terminara la CI del PR (#119); la #119 y la #120 (`Ana` tras el merge) terminaron en verde.
- **Excepción al flujo de Git:** el 2026-12-14 la responsable autorizó `git push origin origin/main:refs/heads/develop`, un *fast-forward* sin contenido nuevo (`658e0fa` → `295092d`) para reconciliar `develop` con el merge del PR #9.
- **PR #11 `Ana` → `develop`:** fusionado con merge commit (`0fb87f9`), contenido idéntico a `443787b`. CI #123 (PR) y #124 (`develop`) en verde.
- **Siguiente:** PR `develop` → `main` (pospuesto al 15/12, junto con el despliegue) y sincronización de `Ana`.

### Entorno local (noche del 14/12)

- `seguria_manual`: aplicadas `20261222000001-provider-medical-details` y `20261225000001-document-consolidation-versions` (58 de 58). Sustituye lo dicho sobre migraciones pendientes más abajo.
- Respaldo cifrado previo: `%LOCALAPPDATA%\SegurIA\backups\20261215012054-protegido`; clave en `%LOCALAPPDATA%\SegurIA\keys\20261215012054.dpapi`.
- Aplicación levantada con `LLM_PROVIDER=simulated` solo para la sesión, sin editar archivos.
- Recorrido automatizado y propuesta de rediseño: `docs/demostracion/recorrido-2026-12-14.md`.

### Pruebas intermitentes por tiempo

- `auth-persistence` (integración): el 14/12, en una corrida local completa, su `beforeAll` superó los 5 s y fallaron sus 8 pruebas; sola pasa 8 de 8 en 1,5 s. Se suma a `auth-session` (anotada más abajo). No se cambiaron tiempos de espera.
- `auth-session` (integración): en la segunda corrida completa, «crea sesión y refresh token» recibió `Max-Age` 604801 con máximo 604800 (redondeo de un segundo); sola pasa 15 de 15. No se cambió la prueba.


### Cierre de la noche del 14/12 (22:15): correcciones a) a e)

**Sustituye lo que digan los apartados siguientes.** Todo está en ramas `fix/*` publicadas, con CI en verde. **Ningún merge**: `develop` sigue en `0fb87f9`, `main` en `295092d` y `Ana` en `fdc5014`.

#### Los ocho agentes

«Clase de IA» sigue el criterio de la revisión FWD (IA real: llama al modelo y le pasa datos del sistema; IA cosmética: la lógica es fija y el modelo solo reescribe; sin IA: no llama). Describe el código: en local la IA es **simulada** y ninguna ruta nueva se ha probado con DeepSeek.

| Agente | Tipo | Clase de IA | Estado | Evidencia | Commit |
|---|---|---|---|---|---|
| PolicyReader | Motor interno | IA real | Lee al subir la póliza y explica a pedido la lectura guardada | Evals 8/8; `policy-explanation.test.js`; probado en local | `b345235` |
| CoverageAI | Motor interno | IA real | Preguntas concretas al modelo; generales, lectura directa | Evals 8/8; `general-questions.test.js` | `e1ec041` |
| ExclusionAI | Motor interno | IA real | Igual que CoverageAI; ya no se abstiene ante «¿qué exclusiones tiene?» | Evals 8/8; `general-questions.test.js` | `e1ec041` |
| DocumentCheck | Motor interno | **IA cosmética** | El código decide lo que falta; el modelo redacta notas. Con el trámite de demo sale «Simulada» | Evals 8/8; ejecución local | — (datos de demo) |
| FinancialInsights | Motor interno | **IA cosmética** | El código calcula; el modelo resume. La tarjeta no muestra los totales | Evals 8/8 | — |
| CostAdvisor | Interacción directa | **IA cosmética** | Calcula como «Estimar costos» y explica a pedido con IA | Evals 8/8; `cost-explanation.test.js`; probado en local | `1d2e283`, `2ab2652`, `696631b` |
| ClaimAssistant | Interacción directa | IA real | Usa el modelo con versión confirmada; sin ella, orientación por código | Evals 8/8; ejecución local «Simulada» | — (datos de demo) |
| SeguroChat | Interacción directa | IA real | Datos exactos sin modelo; preguntas abiertas con modelo; TC-001, 002, 004, 009, 015 y cirugía | Evals 8/8; `scenario-answers.test.js`; probado con la póliza oficial | `177551b` |

Las 64 evaluaciones simuladas pasaron el 14/12 (`npm run eval`). Ninguno queda «sin IA».

#### Ramas, apiladas en este orden (la última contiene a todas las anteriores)

| # | Rama | Último commit | Qué trae |
|---|---|---|---|
| 1 | `fix/agentes-resultado-junto-tarjeta` | `25751ba` | Resultado dentro de la tarjeta del agente |
| 2 | `fix/costadvisor-motor-estimar-costos` | `1d2e283` | CostAdvisor con el motor de «Estimar costos» |
| 3 | `fix/limite-sesion-por-sesion` | `39be6bb` | Cupo de refresh, CSRF y logout por sesión (R117, R131) |
| 4 | `fix/costadvisor-explicacion-ia` | `696631b` | Explicación opcional del cálculo |
| 5 | `fix/policyreader-explicacion-ia` | `b345235` | Explicación de la lectura; enmienda al ADR 0037 |
| 6 | `fix/selector-numero-poliza` | `b178d97` | Número de póliza cifrado al confirmar |
| 7 | `fix/respuestas-generales-coherentes` | `e1ec041` | Preguntas generales iguales en las tres vías |
| 8 | `fix/seguro-chat-casos-tc` | `b5d5480` | Casos TC, cirugía y rótulo de simulado |

Aparte, desde `Ana`: `fix/traspaso-nocturno-14-12` (este documento).

#### Pendiente

- **g)** «Agentes IA» desplegable con una página por agente, botón flotante de SeguroChat, propuesta para `/asegurado/agentes`, enmienda al ADR 0038 y capturas antes del commit. No se empezó.
- **Antes del PR `develop` → `main`:** decidir si estas correcciones entran primero a `develop`.
- **f)** revisión por tarjeta incompleta: CoverageAI y ExclusionAI no muestran el aviso «no aprueba ni garantiza»; FinancialInsights no muestra cifras; DocumentCheck y ClaimAssistant explican poco por qué se abstienen.
- Del recorrido siguen abiertos: doble confirmación, versión nueva escondida en «Opciones avanzadas», saludo «Bienvenida» para cualquiera, textos de requisitos cortados, y la versión que se elige por defecto cuando hay una sin confirmar.
- Ninguna ruta nueva probada con el proveedor real.

#### Plan para mañana (15/12), en este orden

La responsable dejó **g)** para mañana. Cada merge, push a `develop` o `main` y cualquier acción en Supabase requiere su autorización.

1. PR `fix/seguro-chat-casos-tc` → `develop` (contiene las ocho ramas de código). Fusionar con *merge commit* solo con la CI en verde. Llevar también este traspaso (`fix/traspaso-nocturno-14-12`, que parte de `Ana` e incluye el informe del recorrido).
2. **g)**: «Agentes IA» desplegable con una página por agente, propuesta para `/asegurado/agentes`, botón flotante de SeguroChat (solo el chat; revisar por qué se retiró en `f57275d`; ubicarlo sin tapar el de accesibilidad), enmienda al ADR 0038 y capturas de escritorio y móvil antes del commit. Estimación: 4 a 6 horas.
3. PR `develop` → `main` y sincronización de `Ana`.
4. Supabase: comprobar qué migraciones faltan, respaldo previo y preparar los mismos datos de demo.
5. Despliegue según `docs/despliegue/render-vercel-demo.md`: verificar `TRUST_PROXY` y decidir sobre DeepSeek y Resend.
6. Si alcanza, lo que queda de **f)** y del recorrido (ver «Pendiente»).

#### Datos locales (`seguria_manual`) creados o cambiados

- Daniela: póliza SegurVida con versión 2 confirmada (vigencia 01/01/2027) y número guardado; reembolso «Hospitalización» para DocumentCheck y ClaimAssistant; consultas y conversaciones.
- Daniel: una póliza con dos versiones, un reembolso, documentos, un gasto, una estimación y un preanálisis (recorrido).

#### Levantar la aplicación

En una PowerShell, desde `backend`: `$env:LLM_PROVIDER='simulated'; npm run manual`. En otra, desde `frontend`: `npm run dev:manual`. Abrir `http://localhost:5173`.

### Pendiente para mañana: datos de demo en Supabase

Los datos de demostración preparados el 14/12 existen solo en `seguria_manual`. Hay que preparar los mismos en Supabase (póliza de Daniela confirmada y con vigencia, caso de costo que calcula y trámite con requisitos confirmados y algún faltante). No se ejecuta nada contra Supabase sin autorización.


### Plan de correcciones aprobado (noche del 14/12)

Objetivo: que los ocho agentes funcionen según el ADR 0038. Commits y push solo en ramas `fix/*`; sin merge, sin tocar `Ana`, `develop` ni `main`, y sin ejecutar nada contra Supabase. Se consulta antes de cambiar un resultado esperado o tomar una decisión de diseño. La responsable autorizó corregir después del congelamiento de las 21:00.

a. Límite de renovación de sesión compartido por IP (hallazgo 5); propuesta antes de corregir.
b. Resultado del agente visible junto a su tarjeta (hallazgo 1).
c. CostAdvisor con los mismos datos confirmados que «Estimar costos» y faltantes en español.
d. ExclusionAI frente a SeguroChat: causa raíz y propuesta.
e. SeguroChat: cirugía programada / bariátrica y casos TC-001, 002, 004, 009 y 015.
f. Revisión de los ocho agentes (vía real y tarjeta M05, citas, abstención, etiqueta, reglas de IA y casos en `backend/evals/cases`).
g. Si queda tiempo: «Agentes IA» desplegable en el menú lateral y tipografía más compacta.

### Git y CI

- Rama de trabajo: **`fix/ci-verde`**, publicada en `origin/fix/ci-verde` en `295fff8`. Sin merge. Árbol limpio.
- **CI #114 (commit `295fff8`): los tres jobs en verde.**

| Job | Resultado | Duración |
|---|---|---|
| Backend · lint, formato y unitarias | éxito | 45 s |
| Backend · PostgreSQL, integración y cobertura combinada (con `--detectOpenHandles`) | éxito | 303 s |
| Frontend · calidad, pruebas y build | éxito | 117 s |

- Antes de publicar, los cinco pasos del job del frontend se corrieron en un checkout limpio de `HEAD` (sin archivos ignorados), en el orden de `ci.yml`: ESLint, formato, `tsc -b`, pruebas con cobertura y build; todos con salida 0.
- Corridas intermedias: #111 (frontend rojo por cobertura 76,99 % < 80 %, esperado) y #113 (frontend rojo por formato de `agents-catalog-behavior.test.tsx`; corregido en `b0a0249`).

### Pruebas y cobertura (umbrales sin tocar, sin archivos excluidos)

| | Pruebas | Sentencias | Ramas | Funciones | Líneas |
|---|---|---|---|---|---|
| Backend combinado (unitarias + integración, umbrales 80 / 75 / 80 / 80) | 2150 (1787 unitarias + 363 integración) | 93,13 | 83,94 | 92,58 | 94,73 |
| Frontend (umbral 80 en las cuatro) | 858 | 87,73 | **80,71** | 85,15 | 89,53 |

- Frontend: el margen en ramas es de 0,71 puntos sobre el umbral.
- Antes: backend (solo unitarias) tenía ramas 70,55 % y funciones 76,53 %; frontend tenía ramas 76,99 %.
- La CI de backend mide ahora la cobertura combinada (`npm run test:coverage -- --detectOpenHandles`, `NODE_OPTIONS=--max-old-space-size=8192`, timeout de 30 min). Sin el heap ampliado Node agotaba la memoria al instrumentar ambos proyectos en un solo proceso. El job `backend-unit` conserva lint, formato y unitarias sin `--coverage`.

### Commits de esta sesión (de `0036960` a `295fff8`, más `17156c9` previo)

| Commit | Qué hace |
|---|---|
| `0036960` | Causa 1: restaura `section !== 'skip'` en el lector determinista |
| `335fa58` | Causa 3: pregunta abierta en la prueba y en SC-02; comprueba que la pregunta directa responde en modo `none`; ADR 0034, enmienda 1 del 14/12 |
| `95d5810` | Causa 4: un segmento no ofrece `consultar_documento` ni `recuperar_analisis_anterior` (decisión de `643a38f`); ajusta `agents-memory` y PR-04; prueba unitaria de disponibilidad |
| `fe0c0e5` | `verify-demo-supabase.sql` lista `benefit_usages` y `document_consolidations` (no se ejecutó contra Supabase) |
| `5860777` | Causa 2: subir una póliza o versión no emite eventos (`ec532ba`); ADR 0034, enmienda 2; R138 y R139 |
| `717d31b` | La pantalla pide el análisis también al subir una versión nueva |
| `5307e8b` | Cierra R138 y anota pendientes |
| `96907e0` / `62f802a` | Retiro de `AgentsPage` y su **revert**: el retiro fue un error mío (ver abajo) |
| `1ddd858` | Restaura `/asegurado/agentes` y «Agentes IA» en el menú (ADR 0038) |
| `67f380d`, `bd68517` | CI: cobertura combinada de backend; restaura `--detectOpenHandles` |
| `c2df971`, `5f482eb`, `8c7b877`, `73337a0`, `65b7c95`, `295fff8` | Pruebas de frontend: `PoliciesPage`, `BenefitUsageTracker`, `AgentsPage` (catálogo M05), `ClaimExpedient`, `CatalogAdminPage` y Red de atención |
| `b0a0249` | Formato de `agents-catalog-behavior.test.tsx` |

### Decisiones y correcciones que no hay que repetir

- **`AgentsPage` no es código huérfano.** El ADR 0038 (aceptado el 2026-12-11) reemplaza lo que el ADR 0034 decía sobre el catálogo: M05 (`/asegurado/agentes`) es el catálogo de los ocho agentes y se presenta al asegurado. La ruta se había redirigido por `a95b88d` (asistente flotante), no por una decisión de producto; ya está restaurada. `CLAUDE.md` (regla 2) y `AGENTS.md` ya están alineados con el ADR 0038 desde `9b6a11d`. **Pendiente documental:** el punto 9 del ADR 0034 sigue sin remitir al 0038.
- Subir una póliza o una versión **no emite** `policy_created` ni `policy_version_added`; el análisis es una acción de la pantalla. La cola conserva el soporte de ambos eventos sin emisor en producción (R138 cerrado, R139 abierto).
- Una lectura por segmentos no ofrece `consultar_documento` ni `recuperar_analisis_anterior` (intencional desde `643a38f`).
- `.chat-evidence/` (local, ignorado por Git) hace fallar `prettier --check .` y `eslint .` en el equipo local, pero no en la CI.

### Pendientes técnicos

- **`auth-session` intermitente** (integración): dos pruebas fallaron por tiempo de espera (30 s) y un bloqueo al borrar `auth_sessions` en una corrida; aisladas pasan 15/15 y no volvió a fallar en las corridas siguientes ni en la CI. Sin causa identificada; no se tocó.
- **Suspensión del equipo (R132):** en una corrida local de frontend, `auth-pages` falló 5 pruebas tras 480 s; aislada pasa 26/26 en 20 s. No ocurre en la CI.
- Referencias documentales a actualizar: `docs/adr/0034…` punto 9 (remitir al 0038), README (32 migraciones, hay 58; línea repetida de RNF-06).
- Cobertura de frontend con margen estrecho (0,71 puntos): al añadir código, añadir pruebas.

### Pendientes de la demo

- SeguroChat: TC-001, 002, 004, 009 y 015 responden «pendiente de información, requiere revisión» en lugar del resultado de la sección 31.
- SeguroChat: las preguntas abiertas muestran citas sin texto de resumen.
- La póliza cargada desde «Analizar mi póliza» aparece como «Médico · Sin confirmar» (y «Aseguradora no indicada») en SeguroChat, reembolsos y finanzas.
- Sin aseguradora vinculada, Red de atención no muestra proveedores; los sembrados quedan «ramo no especificado» (completarlos es un `UPDATE` que requiere autorización).
- Resuelto en esta sesión: las versiones nuevas de póliza ya se analizan al subirlas si la IA está autorizada (`717d31b`); si esa llamada falla, el error se descarta sin reintento (R139).
- Migraciones pendientes en `seguria_manual`: ver sección 6. No ejecutar sin autorización.
- Código congelado desde el 14/12 a las 21:00: después, solo correcciones que rompan la demo y con aprobación.

### Plan siguiente: PR y despliegue

Estado de las ramas verificado el 14/12 **después de publicar `Ana`**: `Ana` se publicó en `origin/Ana` (`c2e0fea..bf66cad`, sin divergencia: 0 por detrás y 15 por delante antes del push; ahora 0 y 0). `fix/ci-verde` está 28 commits por delante de `origin/Ana`; `origin/Ana` está 166 por delante de `origin/develop`; `origin/main` tiene **1 commit que `develop` no tiene**.

1. **PR `fix/ci-verde` → `Ana`.** Con `Ana` ya publicada, el PR contiene solo los 28 commits propios de `fix/ci-verde`. Revisar el diff completo; no hacer merge sin autorización.
2. **PR `Ana` → `develop`** (flujo de `docs/gobernanza/flujo-git.md`): 151 commits; revisión de cambios y CI en verde en el PR.
3. **PR `develop` → `main`** solo por PR autorizado. Antes, reconciliar el commit de `main` ausente en `develop` (revisar qué contiene).
4. **Despliegue** (después de `main`): revisar `docs` de despliegue y el plan 10; migraciones pendientes en el entorno de destino con respaldo previo y backend detenido; `AI_REAL_EXECUTION=off` y sin DeepSeek salvo autorización explícita; sin datos reales (solo sintéticos). El ADR 0034 sigue sin validación con el proveedor real.
5. Cada merge y cada push requieren autorización de la responsable.

## 1. Estado de Git

- Rama activa: **`fix/ci-verde`**, creada desde `Ana` (`bf66cad`). **Sin push ni merge.**
- Último commit de código: `2b7d975`; encima, solo el commit de este traspaso. Árbol de trabajo limpio.
- `Ana` sigue en `bf66cad`, 15 commits por delante de `origin/Ana` (`c2e0fea`). `fix/ci-verde` suma `aca4c7c` (formato), `dc78541` (traspaso) y los cuatro de abajo.
- La CI de `Ana` en GitHub está en rojo (ejecuciones 106–108: «Formato» y «Pruebas de integración»).
- `../baseline` (de Codex) no se tocó. `base-head` se eliminó.

## 2. Causas raíz de la CI

### Aplicadas

| Causa | Commit | Verificación |
|---|---|---|
| 5 · Ocho rutas sin clasificar ni documentar | `38c0376` | `api-exposure` y `openapi` unitarias pasan |
| 6 · `benefit_usages` sin anotar en el diccionario | `420ec63` | `data-dictionary` pasa (55 tablas) |
| 7 · `phase-7-8` no esperaba `{ service }` | `5e0e306` | 12/12 |
| 8 · Jest de frontend sin tope de procesos | `2b7d975` | 770/770, incluso sin `--runInBand` |

Además, `aca4c7c`: solo formato (26 archivos).

### Pendientes (esperan aprobación; no aplicar sin ella)

**Causa 1 — el lector ignora líneas «TIPO: texto» si no hay un título de sección antes** (`cb59678`).
- La responsable había aprobado: añadir títulos al PDF sintético. **Se comprobó que no basta** (quedan 8 fallos de integración en pruebas con páginas propias y se desplaza el índice `SYNTHETIC_PAGES[0][2]` de la prueba de inyección), así que se revirtió.
- Propuesta nueva, sin aprobar: en `deterministic-reader.js`, volver a `const labelled = section !== 'skip' && …` (hoy `section && section !== 'skip' && …`). Sin cambios de pruebas. Con experimento temporal: unitarias 15 → 2; integración 101 → 53; lectura de la póliza oficial idéntica (58 cláusulas).

**Causa 2 — subir una póliza o versión ya no emite `policy_created` / `policy_version_added`** (`ec532ba`, 10/12). 48 de integración y 1 unitaria.
- La prueba espera evento, ejecución de PolicyReader y confirmación; el código responde 201 sin evento y, al confirmar, 409.
- La documentación **no respalda claramente al código**: ADR 0034, puntos 1 y 12, da la razón a la prueba; su enmienda, punto 7, admite análisis como consecuencia de la acción de subir (la pantalla lo pide si hay consentimiento, `PoliciesPage.tsx`). El informe `2026-12-10-causa-raiz-carga-poliza-claude.md` dice que el retiro fue intencional y que el ADR no se actualizó.
- Qué quedaría oculto si la prueba tenía razón: una versión nueva no se analiza nunca; si falla la llamada de la pantalla, el error se descarta y no hay reintento; se deja de probar la cola automática para eventos de póliza.
- Propuesta: (a) enmendar el ADR 0034, actualizar pruebas y anotar el hueco de versiones **(recomendada)**; o (b) restaurar eventos y quitar la llamada de la pantalla.

**Causa 3 — SeguroChat responde exclusiones sin modelo.** 2 de integración (`intelligence` y caso SC-02).
- La prueba espera `exclusion_ai`, respondida, `mode: 'simulated'` (SC-02 exige además herramienta de delegación o búsqueda); el código devuelve la misma ruta y estado con `mode: 'none'`.
- HU-36 se cumple («respuesta con referencias o abstención; registra ejecución»).
- **La enmienda del ADR 0034 del 14/12, autorizada por la responsable, no está escrita**; el ADR aún dice que el Asistente solo usa cláusulas confirmadas.
- Qué quedaría oculto: la delegación del chat a ExclusionAI podría romperse sin detectarse.
- Propuesta: no cambiar el esperado; usar una pregunta abierta (va por el modelo) en la prueba y en SC-02, y añadir una comprobación de que la pregunta exacta responde en modo `none`.

**Causa 4 — el lector simulado por segmentos no consulta el análisis anterior.** 2 de integración (`agents-memory` y caso PR-04).
- Aprobada: corregir `agent-simulator.js` (función `reader`, rama `segmentNumber`) para que llame a `consultar_documento` y `recuperar_analisis_anterior` antes de leer, sin cambiar pruebas.
- Frenada porque sus pruebas no pueden pasar antes de la causa 1.

### Condiciones de la responsable

- Un commit por causa raíz, con su prueba pasando. Sin push ni merge.
- Prohibido omitir pruebas (`skip`/`only`), aumentar tiempos de espera, borrar aserciones o cambiar un resultado esperado sin explicar por qué el código es correcto. En cada cambio de esperado, el mensaje del commit explica el porqué.
- Antes de aplicar las causas 2 y 3: mostrar esperado frente a recibido, respaldo en anteproyecto o documentación (con archivo) y qué bug quedaría oculto (hecho; falta su respuesta).
- Al terminar: suites como la CI (`--runInBand`), umbrales de cobertura de frontend y backend y tabla final.

## 3. Fallos por suite (historial: al inicio de la sesión)

| Suite | Estado en `fix/ci-verde` |
|---|---|
| Frontend | 770/770 |
| Unitarias de backend | 14 fallos de 1782 (13 `intelligence-flow`, causa 1; 1 `business-routes` «eventos de negocio», causa 2). En la corrida con cobertura salieron 15; el adicional no se identificó |
| Integración | **No se volvió a correr completa tras las causas 5–8.** Antes: 101 de 362. Estimado hoy: 100 (la causa 6 quita uno; los 2 de `api-exposure` son de la causa 1) |
| Lint, formato, `tsc -b`, build | Sin errores (verificado tras `aca4c7c` y en los archivos tocados después) |

Lint y formato locales avisan de `evals/.gasto-real.json` y `.chat-evidence/`, ignorados por Git.

### Los 53 de integración que quedan con la causa 1 aplicada

Medidos con un experimento temporal. Incluyen el de `data-dictionary`, ya corregido: **hoy serían 52**. En esa corrida hubo además 4 fallos por tiempo y orden (`user-roles` 1, `email-verification` 3) con otro proceso de pruebas en paralelo; no se cuentan.

| Archivo | Fallos | Causa |
|---|---|---|
| `insights-routes` | 22 | 2 |
| `agent-outbox-reliability` | 13 | 2 |
| `ai-engine-admin` | 11 | 2 |
| `agent-real-consumption` | 2 | 2 |
| `agent-evals` | 2 (PR-04 y SC-02) | 4 y 3 |
| `intelligence` | 1 | 3 |
| `agents-memory` | 1 | 4 |
| `data-dictionary` | 1 | 6 (corregida) |

- `insights-routes`: PolicyReader automático al incorporar; versión nueva activa su lectura; perfiles tras confirmar; cadena DocumentCheck→ClaimAssistant; documento y cambio de estado; estado terminal; finanzas explícitas y sin movimientos; estimación repetida; GET sin trabajos; evento repetido; clave única; SKIP LOCKED; dos «Actualizar»; tres reintentos; sin consentimiento; revocación; límite diario; sustitución sin borrar citas; recurso ajeno 404; roles 403/401; baja del titular.
- `agent-outbox-reliability`: alta y evento juntos; reconciliador; bootstrap; confirmado sin perfil; huella cambiada; límite diario; token de arrendamiento; trabajador desplazado (2 casos); vínculo ejecución-interacción; GET sin llamadas; revocación; baja de cuenta.
- `ai-engine-admin`: las 11 pruebas del panel (acceso, ventana, forma, privacidad, cifras, latencias, cola, huérfano, presupuesto, ejecuciones simuladas, lectura sin ejecución).
- `agent-real-consumption`: evento automático pendiente sin consumo; reinicio sin consumo.

## 4. Cobertura frente a umbrales (historial: al inicio de la sesión la CI estaba en rojo)

| | Sentencias | Ramas | Funciones | Líneas |
|---|---|---|---|---|
| Frontend (umbral 80 en las cuatro) | 84,56 | **76,93** | 81,84 | 86,13 |
| Backend unitarias, hoy (80 / 75 / 80 / 80) | 80,64 | **68,67** | **73,28** | 82,64 |
| Backend con la causa 1 (experimento) | 82,35 | **70,55** | **76,53** | 84,14 |

Cerrarlo exige escribir pruebas, no bajar umbrales. No está entre las causas aprobadas.

## 5. Pendientes de la demo (al inicio de la sesión; la vigente está en la sección 0)

- SeguroChat: TC-001, 002, 004, 009 y 015 responden «pendiente de información, requiere revisión» en lugar del resultado de la sección 31.
- SeguroChat: las preguntas abiertas muestran citas sin texto de resumen.
- La póliza cargada desde «Analizar mi póliza» aparece como «Médico · Sin confirmar» (y «Aseguradora no indicada») en SeguroChat, reembolsos y finanzas.
- Privacidad: la frase única de la situación **no** quedó guardada en tablas, exportación ni historial, y un envío creó un solo registro. Es el comportamiento correcto; queda anotado como verificado, no como defecto.
- ~~Versiones de póliza sin analizar~~ (resuelto en `717d31b`).
- Sin aseguradora vinculada, Red de atención no muestra proveedores. Los ya sembrados quedan «ramo no especificado» (completarlos es un `UPDATE` que requiere autorización).

## 6. Entorno, migraciones y IA

- `seguria_manual`: pendientes `20261222000001-provider-medical-details` y `20261225000001-document-consolidation-versions`. Ensayadas en un clúster desechable sobre el respaldo del 11/12. **No ejecutar sin autorización** ni con otro agente editando.
- El 3001 sigue con el código cargado a las 09:18 (`npm run manual`). No se verificó nada allí.
- DeepSeek: sin autorizar. Plan: una pregunta (cirugía programada), 3 llamadas previstas, `AI_MAX_ATTEMPTS=1`, `AI_MAX_RUN_CALLS=5`, `LLM_MAX_TOKENS=1024`, `AI_TOTAL_CAP_USD=0.015` con un `AI_SHARED_LEDGER_FILE` nuevo.
- `seguria_test`: se retiraron las cuentas sintéticas creadas para la copia (dejarlas rompe `auth-session` y `email-verification`).
- No quedan procesos propios en ejecución (copia 3101/5273 detenida).

## 7. Otros datos útiles

- Verificado en navegador (copia en `seguria_test`, proveedor simulado): lectura de la póliza oficial completa; hospitalización de ₡2.000.000 → ₡1.732.500 / ₡267.500 y ₡1.800.000 / ₡200.000; recorrido de la demo completo salvo lo anotado arriba.
- Auditoría de solo lectura: sin fallos de seguridad críticos ni altos en lo revisado; la recuperación es léxica y las respuestas deterministas no son IA.
- README desactualizado: dice 32 migraciones (hay 58), repite la línea de RNF-06.
- Asegurada de prueba: Daniela Mora Rojas. Póliza oficial: `docs/demo/Poliza_SegurVida_Medico_Integral_Empresarial_v1.0_2026-12-12.pdf`. SegurIA orienta; no aprueba ni rechaza.
- Congelamiento de código: 14/12 a las 21:00 (después, solo correcciones que rompan la demo y con aprobación).

## Reglas vigentes

`AI_REAL_EXECUTION=off` y sin DeepSeek. Sin migraciones ni `UPDATE` en `seguria_manual` sin autorización. Sin `undo`/`down`, push, merge, rebase, stash ni reset. Nunca mostrar ni copiar la clave.

## Notas de la sesión de Codex (conservadas tal como las escribió, anteriores a lo de arriba)

- En la corrida unitaria completa: 1755/1770 pasan; quedan los mismos 15 fallos ya identificados contra `baseline`: 13 `intelligence-flow`, 1 `business-routes` por `policy_created` no emitido y 1 `api-exposure` por rutas ausentes. No apareció un fallo nuevo en esa corrida.
- El fallo adicional reportado anteriormente para `business-routes` (el test de lecturas GET) era una expectativa desactualizada de `/api/documents/insights`; se actualizó para incluir `claimRequirements` y el test focal pasó.
- Los cinco cambios solicitados están presentes: coincidencia específica de exclusiones con cita y respuesta ambigua sin afirmación; borradores descartados fuera del saldo; ramo faltante rotulado y seed con ramo; cantidades con decimales exactos; registro determinista de mejor esfuerzo.
- También están presentes los rótulos de IA desactivada, respuesta guardada y modo en historial. Suites frontend focales: 4 suites, 76 pruebas aprobadas. Typecheck y lint frontend aprobados; lint backend aprobado.
- Registro: integración focal aprobada, 7/7, con rol Asegurado por defecto y rechazo de `role` extra. El test de saldo por moneda pasó aislado, 1/1, con borrador descartado y montos decimales.
- Se revisó otra vez el test entero `chat-data`: dos pruebas ajenas al saldo dependen del fixture de consentimiento legal y fallan si ese fixture no está preparado; no se clasifican entre los 15 fallos unitarios de baseline.
- El test `/api/documents/insights` ya no es un fallo vigente. No se rehizo la comparación completa contra baseline.
