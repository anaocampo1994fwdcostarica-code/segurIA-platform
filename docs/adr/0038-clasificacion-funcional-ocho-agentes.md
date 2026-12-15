# ADR 0038 · Clasificación funcional de los ocho agentes

- Estado: **Aceptado para la versión vigente del sistema** (2026-12-11).
- Contexto: RF-29–RF-36 y HU-29–HU-36 del anteproyecto original describen la ejecución de los ocho agentes por el asegurado. La definición funcional distingue motores internos, agentes híbridos guiados y un agente conversacional. El módulo M05 de Fase 3 incorpora un catálogo y formularios del asegurado.
- Complementa: ADR 0032 (motor compartido), ADR 0034 (activación por procesos de negocio) y arquitectura 28.
- Reemplaza: las afirmaciones de ADR 0034 y de documentos anteriores que dicen que el catálogo fue retirado, que `/asegurado/agentes` redirige a pólizas, o que la interpretación de RF/HU sigue pendiente. La decisión operativa de activación por eventos de negocio de ADR 0034 se conserva.

## Decisión

Se conservan ocho agentes con sus identificadores y objetivos. Su clasificación funcional define cómo inicia el trabajo principal:

| Clase funcional | Agentes | Activación y presentación |
|---|---|---|
| Motores internos | PolicyReader, CoverageAI, ExclusionAI, DocumentCheck, FinancialInsights | El sistema los activa en el flujo de póliza, trámites o finanzas. M05 los describe y permite acceder a la acción guiada correspondiente; la ejecución principal se origina en el proceso del asegurado y no requiere que conozca un nombre técnico. |
| Híbridos guiados | CostAdvisor, ClaimAssistant | El asegurado aporta o confirma el contexto mediante una acción guiada; cálculos, validaciones y datos propios permanecen bajo control del sistema. ClaimAssistant también puede seguir a DocumentCheck en el flujo del trámite. |
| Conversacional | SeguroChat | El asegurado inicia cada consulta desde la conversación; responde con fuentes autorizadas o se abstiene. |

Esta clasificación de tres clases es compatible con la división de interacción de dos grupos del marco funcional: CostAdvisor, ClaimAssistant y SeguroChat son de interacción directa (guiada o conversacional); los otros cinco agentes realizan procesamiento interno. Se trata de dos vistas de la misma clasificación, no de una segunda arquitectura.

M05 (`/asegurado/agentes`) es un catálogo de orientación y acceso a los ocho agentes. Una tarjeta no implica que todos tengan el mismo formulario ni el mismo momento de ejecución: muestra la acción disponible y conduce a entradas propias y autorizadas. Las activaciones automáticas de negocio y las acciones explícitas ya existentes se mantienen según `orchestration/triggers.js` y los endpoints de negocio.

## Qué cambia y qué se conserva

- Se presenta M05 al asegurado y se documenta la clasificación funcional en vez de ocultar el catálogo.
- RF-29–RF-36 y HU-29–HU-36 se proponen con texto que reconoce activaciones automáticas y guiadas; la propuesta de anteproyecto está en `docs/agentes/anteproyecto-propuesta-rf-hu-m05.md`.
- Se conservan los ocho agentes, sus objetivos, sus trazas y sus salidas; no se reclasifican como servicios distintos ni se elimina funcionalidad.
- Se conserva el motor compartido y la ejecución por evento descritos en ADR 0034. Las clasificaciones funcional y técnica no son equivalentes: algunos servicios combinan cálculo/validación determinista con explicación opcional de un modelo.
- Los resultados con información insuficiente se abstienen; las citas se validan antes de mostrarse. El documento es dato, nunca instrucción.
- La configuración del proveedor no cambia por esta decisión. El sistema admite modo simulado o proveedor autorizado por configuración; la interfaz debe identificar resultados simulados.

## Alternativas descartadas

1. **Retirar M05 y ocultar el catálogo.** Descartada porque contradice la necesidad académica de presentar los ocho agentes y dificulta descubrir sus funciones.
2. **Hacer que el asegurado ejecute manualmente los ocho desde formularios idénticos.** Descartada porque PolicyReader, cobertura, exclusiones, revisión documental y finanzas dependen de eventos o datos del dominio y no deben duplicar sus flujos.
3. **Cambiar o eliminar agentes para que coincidan con una clasificación.** Descartada: se mantienen los ocho RF/HU y el motor compartido.
4. **Clasificar como “híbrido” solo por combinar código y modelo.** Descartada como clasificación funcional: describe la implementación técnica, no quién inicia el proceso. Se documentan ambas dimensiones por separado.

## Consecuencias

- La pantalla M05 informa para qué sirve cada agente, qué contexto utiliza, qué entrega y dónde ocurre la acción. El catálogo no concede acceso a datos de otra persona.
- La activación puede ser automática, guiada o conversacional; la trazabilidad conserva agente, versión, estado, fecha y modo cuando el servicio registra la ejecución.
- Los documentos académicos deben distinguir requisitos del anteproyecto original de esta propuesta de redacción. El PDF original no se modifica; el texto nuevo queda sujeto a revisión del profesor.
- La matriz de estado y pendientes se mantiene en `docs/arquitectura/10-plan-implementacion.md`; una pantalla presente no significa que todas las integraciones estén completas ni validadas con proveedor real.

## Evidencia del repositorio

- Catálogo: `frontend/src/pages/private/AgentsPage.tsx`; página y formulario por agente: `frontend/src/pages/private/AgentPage.tsx` y `frontend/src/components/agents/`; botón flotante: `frontend/src/components/intelligence/FloatingSeguroChat.tsx` (enmienda 1).
- Activadores y cadena de negocio: `backend/src/modules/insurance-intelligence/orchestration/triggers.js`.
- Protección, validación y lectura del propio contexto: `business.routes.js`, `business.schema.js`, `business.service.js` y los manejadores de `orchestration/handlers/`.
- Restricciones de cita y abstención: `agents/outcome.js` y `agents/sources.js`.
- Detalle técnico y pruebas: `docs/arquitectura/28-motor-interno-de-agentes.md` y `docs/auditoria/calidad/2026-12-11-fase-3-modulo-m05-agentes-ia.md`.

## Enmienda 1 (2026-12-14) · Un espacio por agente y SeguroChat flotante

Estado: **Aceptada** por la responsable del proyecto.

- El menú lateral del asegurado muestra «Agentes IA» como grupo desplegable con «Catálogo de agentes» y los ocho agentes por su nombre técnico. Con el menú contraído es un enlace al catálogo. La opción suelta «SeguroChat» del menú se retira: queda dentro del grupo y en el botón flotante. Al estar en `/asegurado/copilot`, el grupo se muestra abierto y marca esa opción.
- Siete agentes tienen página propia en `/asegurado/agentes/:agentId`, con su formulario o acción guiada, su consentimiento y sus ejecuciones recientes. SeguroChat se atiende en `/asegurado/copilot`; `/asegurado/agentes/seguro_chat` redirige allí.
- M05 (`/asegurado/agentes`) queda como catálogo de orientación, agrupado según las tres clases, sin formularios, selector de póliza ni consentimiento; las ejecuciones recientes son de solo lectura.
- El portal del asegurado tiene un botón flotante de SeguroChat, apilado sobre el de accesibilidad, solo con la conversación y con el mismo consentimiento que la página. No consulta nada hasta que se abre; en móvil o con texto ampliado lleva a la página.
- Navegar, abrir una página o recargar no llama al proveedor de IA: solo una acción explícita de la persona ejecuta un agente.
- No cambian la clasificación funcional, los activadores del ADR 0034, los endpoints ni los permisos.

Esta enmienda precisa dónde están los formularios que la decisión original y sus consecuencias ubicaban en M05.

## Enmienda 2 (2026-12-15) · Nombres en español en el submenú

Estado: **Aceptada** por la responsable del proyecto. Resuelve la contradicción entre la enmienda 1 y `docs/diseno/rediseno-visual-portal-asegurado-integracion-ocho-agentes.md` (§3 y §4).

- Los ocho agentes del submenú «Agentes IA» se muestran con un nombre corto en español, de modo que cada uno quepa en una línea, y debajo el nombre técnico como texto secundario de 12 px: Analizar mi póliza (PolicyReader), Coberturas (CoverageAI), Exclusiones (ExclusionAI), Estimar costos (CostAdvisor), Orientar trámites (ClaimAssistant), Revisar documentos (DocumentCheck), Mis finanzas (FinancialInsights) y SeguroChat. SeguroChat no repite su nombre técnico.
- Sustituye lo dicho en la enmienda 1 sobre «los ocho agentes por su nombre técnico». Los identificadores, rutas, clases funcionales, endpoints y permisos no cambian; la fuente única es `frontend/src/components/agents/catalog.ts` (campo `title`, nombre corto del menú).
- SeguroChat sigue sin ser una opción suelta del menú: está dentro del grupo «Agentes IA» y en el botón flotante.
- Esta enmienda cubre el submenú. Los títulos de la página de cada agente y del catálogo llevarán el nombre largo comprensible (por ejemplo «Consultar coberturas y beneficios») al rediseñar el catálogo (Bloque 2 del rediseño).
- Nota sobre el botón flotante: al cambiar de ruta se cierra y descarta la conversación abierta, por decisión de diseño; la persona puede retomarla en `/asegurado/copilot`.

## Enmienda 3 (2026-12-15) · Acceso único y nombres orientados a tareas

Estado: **Aceptada** por la responsable del proyecto.

- Se reemplaza el desplegable «Agentes IA» por un único acceso «Asistentes de IA» al catálogo `/asegurado/agentes`. Se retiran del menú lateral sus subítems y el enlace directo a SeguroChat; el chat queda disponible en el botón flotante.
- El catálogo presenta los ocho agentes como una lista de herramientas orientadas a tareas. Cada fila muestra nombre en español, descripción breve, nombre técnico en texto secundario, icono y acceso a la pantalla existente. El acceso de SeguroChat abre el chat flotante. No se crean rutas ni cambian los permisos.
- Las páginas, los resultados, las ejecuciones recientes y los avisos relacionados muestran el nombre funcional en español y el nombre técnico en segundo plano visual. La fuente única de nombres, descripciones e iconos es `frontend/src/components/agents/catalog.ts`.
- Esta presentación evita duplicar las ocho opciones en el menú y usa lenguaje orientado a las tareas del asegurado. Los identificadores, rutas, flujos de negocio, endpoints, consentimiento y permisos no cambian.
