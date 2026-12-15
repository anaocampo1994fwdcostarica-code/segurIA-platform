# Actualización del cronograma · Fase 3, ocho agentes y M05

**Corte del repositorio:** 11 de diciembre de 2026. Esta actualización propone estados para la siguiente versión del anteproyecto; no altera su PDF original. El cronograma del PDF registra todos los hitos como «Pendiente» y es una planificación inicial, no evidencia del trabajo ejecutado. Los estados siguientes se basan en archivos y pruebas disponibles en la rama local.

## Estados comprobados

| Actividad relacionada | Estado actual | Evidencia del repositorio |
|---|---|---|
| Análisis documental y clasificación del alcance RF-29–RF-36 | Parcial | La extracción local del anteproyecto contiene los ocho RF/HU; ADR 0038 y el texto propuesto ya alinean catálogo y modos de activación. Aún falta revisión académica. |
| PolicyReader: lectura de póliza y resumen | Parcial | Servicio, manejador y activadores existen (`backend/src/modules/insurance-intelligence/contract-policy-reader.service.js`, `orchestration/handlers/policy-reader.handler.js`, `orchestration/triggers.js`). El informe de calidad registra fallos en pruebas amplias ligadas a la integración de eventos; falta recorrido de navegador completo. |
| CoverageAI y ExclusionAI: consultas con fuentes y abstención | Hecho en recorridos dirigidos; validación amplia parcial | Rutas y servicios están en `backend/src/modules/insurance-intelligence/intelligence.routes.js` y `answer.service.js`; `agents/outcome.js` aplica abstención/validación. El informe de Fase 3 distingue pruebas dirigidas aprobadas de fallos de integración. |
| CostAdvisor: estimación guiada | Hecho en recorrido dirigido; validación amplia parcial | `orchestration/handlers/cost.handler.js`, `cost-calculation.service.js` y el formulario de M05; el cálculo se conserva en código determinista. |
| DocumentCheck y ClaimAssistant: faltantes y orientación | Hecho en recorridos dirigidos; validación amplia parcial | `orchestration/handlers/document-check.handler.js` y `claim-assistant.handler.js`; la lista de faltantes se determina por código y el asistente no aprueba el reclamo. |
| FinancialInsights: resumen de montos propios | Hecho en recorrido dirigido; validación amplia parcial | `orchestration/handlers/financial.handler.js` y servicios de finanzas; los agregados se calculan en código. |
| SeguroChat: consulta conversacional | Hecho en recorrido dirigido; validación amplia parcial | `backend/src/modules/insurance-intelligence/chat.service.js`; contexto autorizado y herramientas del motor compartido. |
| Catálogo y acceso M05 a los ocho agentes | Hecho | `frontend/src/pages/private/AgentsPage.tsx:42-95, 349-503`; ruta en `/asegurado/agentes`. El informe `docs/auditoria/calidad/2026-12-11-fase-3-modulo-m05-agentes-ia.md:8-24` registra la evidencia de pruebas. |
| Acceso propio, trazabilidad y abstención | Hecho en suites dirigidas | Rutas y manejadores verifican contexto/propiedad; el informe de calidad de Fase 3 documenta pruebas dirigidas y fallos separados de las suites amplias. |
| Validación con proveedor real y medición de costo actual | Pendiente | La evidencia vigente de Fase 3 usa el simulador; no se documenta una ejecución real de esta versión. |
| Demostración integrada en navegador con los ocho recorridos | Pendiente | No existe evidencia registrada de un recorrido integral de todos los agentes en navegador. |
| Aprobación académica de la clasificación y redacción propuesta | Pendiente | Solicitar revisión del profesor; no se presenta el PDF original como actualizado. |

El detalle de pruebas, incluidas suites amplias fallidas, está en [`2026-12-11-fase-3-modulo-m05-agentes-ia.md`](../auditoria/calidad/2026-12-11-fase-3-modulo-m05-agentes-ia.md). «Hecho en recorridos dirigidos» no significa que el módulo esté completo ni que el proveedor real esté validado.

## Nueva ventana de trabajo propuesta

La ventana 11–16 de diciembre de 2026 es una propuesta local. No se encontró en el repositorio el cronograma institucional vigente que permita tratar estas fechas como compromiso oficial.

| Fecha propuesta | Actividad | Criterio de salida |
|---|---|---|
| 11 dic | Alinear documentación del sistema y proponer el texto RF/HU | ADR, texto de requisitos y estados enlazados; revisión del profesor pendiente. |
| 12–13 dic | Estabilizar el ciclo de eventos de análisis de póliza y repetir la integración | Resultados de integración repetibles y estado de PolicyReader entendible en la ficha. |
| 14 dic | Verificar en navegador catálogo, permisos, entradas, estados, citas y abstenciones | Evidencia sintética para cada agente y registro de incidencias. |
| 15–16 dic | Corregir incidencias prioritarias y preparar demostración; incorporar comentarios académicos si ya existen | Lista de aceptación y pendientes actualizada; cualquier validación con proveedor real requiere autorización independiente. |

La fecha se revisará según los resultados de integración, el entorno manual y la respuesta del profesor. Esta planificación no autoriza despliegue ni cambia la configuración del proveedor.
