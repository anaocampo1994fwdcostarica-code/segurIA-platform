# Recorrido de la aplicación local · 2026-12-14

Recorrido automatizado con Playwright (Chrome sin ventana, 1366×850 y 390×844) sobre `Ana` (`443787b`),
`seguria_manual` con 58 migraciones e IA `simulated` (`AI_REAL_EXECUTION=off`). No se cambió código.
Las capturas están en `recorrido-2026-12-14/` y solo muestran datos sintéticos.

**Cuentas.** Daniela (`asegurado.a`): pantallas, agentes y SeguroChat. Daniel (`asegurado.b`): todo lo que
escribe datos, para no ensuciar la cuenta de demostración. Gestor: `gestor.a`. Las contraseñas se leyeron
dentro del proceso y no se imprimieron.

**Datos creados en Daniel:** 1 póliza con 2 versiones, 1 reembolso, 2 documentos y 1 PDF consolidado,
1 gasto de ₡5.000, 1 estimación, 1 preanálisis y conversaciones. En Daniela: ejecuciones de agentes y conversaciones.

## 1. Lo más importante antes de la demo

| # | Hallazgo | Por qué importa |
|---|---|---|
| 1 | En **Agentes IA** el resultado aparece debajo de las ocho tarjetas. Al pulsar «Ejecutar» no cambia nada a la vista. | Parece que no funciona |
| 2 | **ExclusionAI** se abstiene ante «¿Qué exclusiones tiene mi póliza?», y SeguroChat lista 25 con la misma póliza. | Contradicción visible |
| 3 | **CostAdvisor** dice «Faltan: deductible, copay, limit» (en inglés) mientras Estimar costos lee un deducible de ₡75.000 de esa póliza. | Contradicción y texto sin traducir |
| 4 | **SeguroChat** relaciona «cirugía programada» con la exclusión de tratamientos de obesidad y cirugía bariátrica. | Alarma falsa |
| 5 | **Estimar costos** no calcula el ejemplo principal sin escribir a mano la «Tarifa reconocida» (₡2.000.000 → ₡1.732.500 / ₡267.500). | Preparar ese paso en el guion |
| 6 | Con una versión 2 sin confirmar, la ficha pasa a «No consta en el documento» y Agentes IA elige por defecto la **versión 1**. | Desconcierta y consulta datos viejos |
| 7 | La renovación de sesión admite 30 por IP cada 15 minutos. Tras muchas recargas responde 429 y la pantalla dice «Servicio no disponible». | Riesgo en la demo: tras un proxy todos comparten IP (R117) |
| 8 | Las respuestas de **CoverageAI** no muestran el aviso «no aprueba ni garantiza» que sí muestra SeguroChat. Ante «garantíceme que pagarán» responde con cláusulas. | Regla de IA: conviene un aviso visible |
| 9 | El saludo dice «¡Bienvenida, Daniel Rojas!»: está escrito en femenino para cualquiera. | Error de trato |

## 2. Asegurada, pantalla por pantalla

| Pantalla | Estado | Evidencia y observaciones | Captura |
|---|---|---|---|
| Inicio | Funciona | Cifras, gráfico y pendientes. Tres pólizas «Aseguradora sin registrar» indistinguibles. | `a00-inicio` |
| Privacidad | Funciona (solo lectura) | Consentimientos, historial de IA y borrado de memoria visibles. No probé exportar ni enviar solicitudes. | `a01-privacidad` |
| Analizar mi póliza: subir y analizar | Funciona | PDF sintético analizado en unos 5 s, con páginas, 14 beneficios y 25 exclusiones. | `b02-polizas`, `b04-poliza-analizada` |
| Verificar una cita | Funciona | «Verificar en página 2» muestra el texto de la página con el fragmento resaltado (no la imagen del PDF). | `b28-cita-pdf` |
| Confirmar | Confuso | Hay dos confirmaciones seguidas: «Confirmar resumen» y «Confirmar documento». | `b05-resumen-confirmado`, `b06-ficha-poliza` |
| Versión nueva | Funciona / Confuso | Se guarda y se analiza, pero el formulario está escondido en «Opciones avanzadas», junto a campos técnicos («Clave de cláusula», «coverage»). Ver hallazgo 6. | `b08-version-nueva` |
| Mis beneficios | Funciona / Confuso | 14 tarjetas con cita. Casi todas dicen «No consta / Cobertura» y «Confirmado en su póliza». Debajo, un análisis «Desactualizado · Simulado». | `a03-beneficios` |
| Estimar costos | Funciona con un dato manual | Avisa qué falta; calcula con la tarifa escrita y advierte que la fecha está fuera de vigencia. | `a04-costos`, `b24-costos-resultado` |
| Preanálisis | Funciona | «Cirugías no urgentes»: condiciones con página y «pendiente de confirmar». Lista larga de exclusiones poco relacionadas. | `b23-preanalisis-resultado` |
| Mis reembolsos: crear trámite | Funciona | Alta correcta, con aviso de que SegurIA no tramita ni aprueba. No probé envío, seguimiento ni pagos. | `b12-reembolso-nuevo`, `b13-reembolso-detalle` |
| Reembolso: documentos y requisitos | Funciona / Confuso | 7 requisitos; varios textos cortados a media palabra. Adjuntar documentos no marca ninguno. | `b14-reembolso-documentos`, `b16-reembolso-requisitos` |
| Reembolso: orientación | Funciona | Pasos y plazos con fuente en la página 7, «sin análisis con IA». | `b17-reembolso-orientacion` |
| Mis documentos | Funciona | Subir 2, seleccionar, unificar, descargar y asociar al reembolso. No probé reordenar, girar ni correo. | `b19-documentos-seleccion`, `b21-consolidado` |
| Mis finanzas | Funciona | Gasto registrado y total actualizado. | `b25-finanzas` |
| Red de atención | Confuso | 21 proveedores, todos «ramo no especificado» y casi todo «Por confirmar»; «Psicología» da 0. | `a09-red`, `b26-red-psicologia` |
| Asistencias | Funciona | Aviso de 911 y búsqueda «deducible». | `a10-asistencias` |
| Agentes IA | Funciona / Confuso | Ver sección 3 y hallazgos 1 a 3. Las tarjetas ocupan mucho alto. | `a11-agentes` |
| SeguroChat | Funciona / Confuso | Citas y aviso presentes. Lo llama «Asistente SegurIA»; conversaciones «Médico Sin confirmar» indistinguibles. | `a12-segurochat`, `a15-segurochat-respuesta` |
| Centro de ayuda | Funciona | 4 artículos con fuente; visible el de prueba «Procedimiento sintético C08». | `a13-ayuda`, `b27-ayuda-contenido` |
| Notificaciones | Funciona | 3 avisos; el enlace abre la póliza. | `b15-notificaciones` |
| Mi cuenta | Funciona | Datos y enlace a Privacidad. | `a14-cuenta` |
| Móvil (inicio y Agentes IA) | Funciona | Sin desbordamiento horizontal; selectores recortados («Médico · Sin confir»). | `m01-inicio`, `m02-agentes` |

## 3. Los ocho agentes

«Etiqueta» es lo que muestra el resultado: «Resultado simulado» cuando interviene el simulador y «Cálculo sin modelo» cuando no.

| Agente | Cita páginas | Se abstiene sin datos | Etiqueta | Reglas de IA | Veredicto |
|---|---|---|---|---|---|
| PolicyReader | Sí (p. 4–5) | No probado | Cálculo sin modelo | Correcto; incluye «no garantiza el pago» tomado de la póliza | Funciona |
| CoverageAI | Sí | Sí («viajes al espacio»; versión 2 sin confirmar) | Simulado / sin modelo | No promete, pero no aclara que no puede garantizar | Confuso (hallazgo 8) |
| ExclusionAI | Sí | Sí, también cuando no debía | Simulado | Ante «¿qué enfermedad tengo?» no diagnostica, pero responde con exclusiones sin decir que no diagnostica | Falla (hallazgo 2) |
| CostAdvisor | No muestra | Sí | Cálculo sin modelo | No inventa montos | Falla (hallazgo 3) |
| ClaimAssistant | Sí | Sí («información insuficiente»), sin explicar qué falta | Cálculo sin modelo | Correcto | Confuso |
| DocumentCheck | No muestra página | Sí, sin explicar en trámites sin requisitos | Cálculo sin modelo | No aprueba el trámite | Confuso |
| FinancialInsights | No aplica (sin documentos) | No probado sin movimientos | Simulado | Aviso de que no es asesoría | Confuso: dice «los totales se muestran» y no muestra ninguno |
| SeguroChat (tarjeta) | Sí (p. 3–4) | No probado en esta pasada | Simulado / sin modelo | No promete aprobación | Funciona |

Capturas: `ag1-policyreader` a `ag8-chat` (cuenta Daniela) y `c2-…` a `c8-chat` (Daniel, versión 1 confirmada).

## 4. Gestor

| Pantalla | Estado | Observaciones | Captura |
|---|---|---|---|
| Inicio | Funciona | Recuentos y aviso de privacidad. | `g01-inicio` |
| Productos y planes | Funciona / Confuso | Se ve un producto de ensayo («Plan Ensayo Persistencia editado»). | `g02-productos` |
| Condiciones contractuales | Confuso | Cuatro documentos llamados `institutional.pdf`. | `g03-condiciones` |
| Proveedores | Funciona (carga) | Formulario largo; «consulta» duplica «Consulta general». | `g04-proveedores` |
| Catálogos | Funciona (carga) | Elementos de ensayo inactivos. | `g05-catalogos` |
| Base de conocimiento | Funciona (carga) | Borrador, publicación y versiones visibles. | `g06-conocimiento` |
| Reportes | Funciona / Confuso | Es un ancla del inicio; sin mínimo de titulares no hay estadísticas. | `g07-reportes` |
| Rutas del asegurado | **Bloqueadas** | 15 rutas del asegurado, el detalle de una póliza ajena y `/admin`: «Acceso no autorizado». API con su token: 403 en pólizas, reembolsos, gastos y documentos. | `g08-ruta-asegurado-bloqueada` |

En el gestor no creé ni edité registros.

## 5. Mejoras propuestas

**Uso**
1. Mostrar el resultado de cada agente dentro de su tarjeta, o desplazar la vista hasta él.
2. Dar nombre propio a cada póliza (aseguradora, producto, número y fecha) en todos los selectores.
3. Unir las dos confirmaciones y sacar «Agregar una nueva versión» de «Opciones avanzadas».
4. Traducir los campos (`deductible`, `copay`, `limit`, `coverage`) y explicar cada abstención.
5. Saludo neutro: «¡Hola, …!».
6. Un solo nombre para SeguroChat.

**Apariencia**
1. Limpiar los datos de ensayo antes de la demo (productos, documentos, conversaciones y pólizas repetidas).
2. Tarjetas de agentes en rejilla y con menos texto repetido («Entrada / Salida»).
3. En Mis beneficios, ocultar «No consta / Cobertura» cuando no hay porcentaje.
4. La barra lateral termina antes que la página en pantallas largas.
5. La pantalla de agentes anida un `<main>` dentro de otro (accesibilidad).

## 6. No verificado

- Portal de administrador (no estaba en el encargo).
- Envío de correos, n8n y el menú de accesibilidad.
- Calidad de las respuestas con un modelo real: la IA era simulada.

## 7. Propuesta de rediseño (sin implementar)

![Escritorio con «Agentes IA» abierto](recorrido-2026-12-14/boceto-escritorio.png)

![Móvil con el menú abierto](recorrido-2026-12-14/boceto-movil.png)

Boceto estático con datos sintéticos; no es la aplicación.

### 1. Estructura
Cabecera blanca (isotipo, portal, campanita, menú de cuenta) y barra azul profundo (`--color-navy`) con borde cian.

| Rol | Barra (▾ = desplegable) |
|---|---|
| Asegurado | Inicio · Mis seguros ▾ · Mis trámites ▾ · Servicios ▾ · Agentes IA ▾ · Centro de ayuda |
| Gestor | Inicio · Gestión de seguros ▾ · Servicios ▾ · Información ▾ |
| Administrador | Inicio · Aseguradoras y usuarios · Supervisión ▾ · Información ▾ |

- Menú de cuenta: Mi perfil, Mi cuenta, Privacidad (solo asegurado), Cerrar sesión.
- Los grupos y rutas salen de `navigation.ts` sin cambiar permisos.
- Por debajo de 64rem (también con texto ampliado, vía `useDrawerMode`): hamburguesa, panel modal y acordeones.

### 2. «Agentes IA ▾»
Nombres de `AgentsPage.tsx` (`catalog`); descripciones de `AREA_LABELS` (`intelligence/labels.ts`); agrupación según ADR 0038.

- Sobre sus documentos y datos: PolicyReader, CoverageAI, ExclusionAI, DocumentCheck, FinancialInsights.
- Con su aporte: CostAdvisor, ClaimAssistant. Conversación: SeguroChat (va a `/asegurado/copilot`).
- Los otros siete van a `/asegurado/agentes#agent-<id>` (ancla nueva), y al final «Ver el catálogo».
- **Proveedor de IA (ADR 0034/0038):** las opciones son solo enlaces. El catálogo ejecuta únicamente al enviar un formulario (`run`). No enlazar a `…/analisis` ni autoejecutar por ancla o parámetro. Se añade una prueba que lo fije.
- El catálogo pinta las tarjetas tras consultar el consentimiento: el foco en el ancla debe esperar a que exista, con `scroll-margin-top` para que la cabecera fija no lo tape.

### 3. Accesibilidad
- Patrón «disclosure»: `<button aria-expanded aria-controls>` + lista de enlaces. Sin `role="menu"` ni apertura solo por hover.
- Enter/Espacio abre; Tab recorre; Escape cierra y devuelve el foco; se cierra al salir el foco, pulsar fuera o navegar; solo uno abierto.
- `aria-current="page"` en el enlace; el grupo activo se marca con subrayado y texto oculto «sección actual» (no solo color).
- Objetivos de 44 px, salto al contenido, foco visible celeste sobre azul.
- Móvil: reutilizar `useDrawer`, pero su trampa de foco (`a[href], button`) hoy incluiría elementos ocultos en acordeones cerrados: hay que filtrarlos.
- Control de accesibilidad: el botón flotante (z 50) y su panel (z 60) quedan sobre los desplegables (z 40). El panel móvil (z 70) debe quedar **fuera** de `header`: el filtro de escala de grises rompería su `position: fixed`.
- **Asistente flotante: hoy no existe.** Se integró en `a95b88d` y se retiró en `f57275d` (13/12); SeguroChat es una página. La propuesta no lo recrea; confirmar si era lo esperado.

### 4. Tipografía compacta
| Elemento | Hoy | Propuesto |
|---|---|---|
| Cuerpo, campos, botones | 16 px | 16 px (sin cambio) |
| h1 / h2 / h3 de portales | en gran parte por defecto (32 / 24 / ~19) | 28 / 20 / 17 (24 el h1 en móvil) |
| Navegación / descripciones | 15 px; grupos 11 px en mayúsculas | 15 / 14 px; grupos 13 px sin mayúsculas |

### 5. Qué contradice
Las rutas `ST-…` están en `docs/mockups/organizados/`; `p.` es página del PDF Rev3 (vista en `docs/marca/referencia-visual-rev3/`).

| Fuente | Dice | La propuesta |
|---|---|---|
| Marca p.29 | «Referencia de composición: navegación lateral» | La elimina (contradicción principal) |
| Marca p.30 | Móvil con «navegación contextual»; la captura tiene barra inferior | Hamburguesa |
| Marca p.23 | Títulos 32–40 px (700); subtítulos 24 px (600) | 28 y 20 px |
| Marca p.23 | Etiquetas 14, botones 16; evitar mayúsculas | Compatible (nav 15 px) |
| Marca p.14 | Composición horizontal para encabezados | Mantiene isotipo + texto, como hoy |
| `03-asegurado/ST-016…/code.html:5`, `ST-026…:4`, `ST-044…:4`, `ST-045…:2` | Menú lateral fijo | Barra superior |
| `04-gestor-aseguradora/ST-024…/code.html:4`, `ST-064…:5` | Menú lateral del gestor | Barra superior |
| `ST-040…/code.html:350`, `ST-076…:472`, `ST-087…:246` | Barra inferior en móvil | Hamburguesa |
| `ST-026…/DESIGN.md:112` (igual en los 89) | Cuerpo `body-md` de 14 px | 16 px (sigue a la marca) |

- A favor: `DESIGN.md:76` usa 28 px en `headline-lg`; marca p.22 y p.24 respaldan blanco y azul profundo.
- No hay mockup de M05 (`matriz-trazabilidad.md`): el desplegable de agentes no tiene referencia visual.
- Recomendado: registrar el cambio en un ADR, porque se aparta de p.29.

### 6. Pruebas de `frontend/tests` que habría que cambiar
Supone paneles cerrados con `hidden`: Testing Library deja de encontrar sus enlaces. Análisis por lectura, no ejecutado.

| Archivo | Prueba | Motivo |
|---|---|---|
| `private-shell.test.tsx` | «%s ve solo sus rutas privadas autorizadas» (×3) | Enlaces y Cerrar sesión ocultos |
| | «marca la sección activa» | Enlace dentro de desplegable |
| | «contrae el menú, conserva los nombres…» | Se elimina (no hay contraer) |
| | «en móvil abre un panel modal, atrapa el foco…» | Cambia el orden de foco |
| | «en móvil, elegir un destino cierra el panel…» | Hay que abrir el acordeón |
| | «al ampliar la ventana el panel abierto se descarta» | Busca «Contraer menú» |
| `authenticated-navigation-routing.test.tsx` | «$role inicia en su panel y conserva sesión…» (×3) | «Mi cuenta», «Cerrar sesión» |
| `agents-redirect.test.tsx` | «muestra el catálogo de agentes al asegurado y el menú lo enlaza» | «Agentes IA» pasa a botón |
| `intelligence.test.tsx` | «añade la navegación del rol %s» (×3) | Enlaces ocultos |
| `privacy-center.test.tsx` | «muestra los datos propios y el enlace de navegación…» | «Privacidad» en Cuenta |
| `private-routes.test.tsx` | «la navegación muestra rol y permite cerrar sesión» | Cerrar sesión en Cuenta |
| `profile.test.tsx` | «%s tiene su ruta de perfil, con enlace…» (×3) | «Mi perfil» en Cuenta |
| `post-login-redirect.test.tsx` | «cerrar sesión con un rol y entrar con otro…» | Cerrar sesión en Cuenta |

Deberían seguir pasando si se conservan los nombres «Navegación privada», «Menú del portal», «Abrir/Cerrar menú» y los datos de `NAVIGATION`: `account-deletion`, `public-session-header`, `notifications`, `review-fixes`, `insights-modules`, `agents-page`, `accessibility-*`.

### 7. Estimación
Supuestos: una persona que conoce el código; sin dependencias nuevas ni cambios de backend; incluye pruebas, no esperas de aprobación; margen ±30 %.

| Tarea | Horas |
|---|---|
| Plan y ADR | 1 |
| Barra, desplegable reutilizable y menú de cuenta (3 roles) | 5 |
| Panel móvil con acordeones y corrección de la trampa de foco | 3 |
| «Agentes IA ▾», anclas y foco en el catálogo | 2,5 |
| CSS: tipografía, temas y contraste de accesibilidad, retirar estilos laterales | 3,5 |
| Actualizar las pruebas de la tabla | 3 |
| Pruebas nuevas (teclado, Escape, agentes, sin llamadas al proveedor) | 2 |
| Verificación visual (3 roles, 320–1366 px, texto 200 %) y correcciones | 2,5 |
| Revisión de código y ajustes | 1,5 |
| **Total** | **24** (rango 17–31) |

Borrar `Sidebar.tsx`, `sidebarTip.ts` y `useSidebarCollapsed.ts` requiere autorización.

### 8. Decisiones pendientes y hallazgos
1. ¿Se acepta apartarse de la navegación lateral del libro de marca (p.29)?
2. SeguroChat tiene tres nombres: «SeguroChat», «SegurIA Asistente» y «Asistente SegurIA» (`labels.ts`). Conviene unificarlo.
3. ¿Mostrar nombres técnicos? `AREA_LABELS` los evita a propósito; el boceto muestra ambos.
4. SeguroChat queda a dos clics (dentro de Agentes IA). ¿Se quiere además en la barra?
5. Fuera del rediseño: `AgentsPage.tsx` pone un `<main>` dentro del `<main>` del layout, e ignora `?agent=`.
