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

- Catálogo y formularios: `frontend/src/pages/private/AgentsPage.tsx`.
- Activadores y cadena de negocio: `backend/src/modules/insurance-intelligence/orchestration/triggers.js`.
- Protección, validación y lectura del propio contexto: `business.routes.js`, `business.schema.js`, `business.service.js` y los manejadores de `orchestration/handlers/`.
- Restricciones de cita y abstención: `agents/outcome.js` y `agents/sources.js`.
- Detalle técnico y pruebas: `docs/arquitectura/28-motor-interno-de-agentes.md` y `docs/auditoria/calidad/2026-12-11-fase-3-modulo-m05-agentes-ia.md`.
