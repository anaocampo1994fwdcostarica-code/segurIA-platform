# Fase 3 — M05 Agentes IA

Fecha: 2026-12-11  
Base: auditoría `8f3c181`.

## Cambios

- Se reemplazó la redirección de `/asegurado/agentes` por el catálogo M05 y se añadió “Agentes IA” al menú del asegurado.
- Las ocho tarjetas describen propósito, entrada y salida. El formulario limita pólizas, trámites y finanzas a los recursos cargados para la sesión del asegurado.
- PolicyReader reutiliza el análisis de póliza; CostAdvisor reutiliza la estimación existente y consulta deducible, copago y límite de cláusulas confirmadas; SeguroChat reutiliza conversaciones.
- CoverageAI y ExclusionAI ahora aceptan preguntas en rutas protegidas, validan entradas estrictas y delegan en `answer.service`, que conserva los controles de titularidad, citas, abstención y registro compartido.
- ClaimAssistant y DocumentCheck reutilizan la actualización de resultados del trámite propio. FinancialInsights reutiliza la solicitud sobre movimientos propios. La interfaz comunica estados en espera y no inventa fecha cuando el resultado aún no la tiene.
- Los resultados indican modo simulado cuando corresponde; PolicyReader solo enseña citas verificadas con página. Se mantuvo el procesamiento documental sujeto a las instrucciones de seguridad compartidas.

No se modificaron configuración de IA, migraciones ni base de datos. No se ejecutaron proveedores reales.

## Verificación

- Frontend enfocado: 4 suites, 61 pruebas aprobadas.
- Frontend completo: 69 suites; 68 aprobadas y 1 fallida (670/671 pruebas). El fallo está en `phase-7-8-dashboards.test.tsx`: espera `listProviders("synthetic-token")`, pero la llamada recibe además `{ service: undefined }`. No corresponde a M05.
- Frontend: `typecheck`, `lint` y `build` aprobados. Vite conserva el aviso existente de un paquete JavaScript mayor de 500 kB.
- Backend: pruebas unitarias de las nuevas rutas, 3 aprobadas; runtime y abstención, 2 suites / 58 pruebas aprobadas; `lint` aprobado.
- Backend `business-routes.test.js` completo: 37/38 aprobadas; falla una expectativa de emisión de `policy_created` no relacionada con las rutas nuevas.
- Backend `insights-routes.test.js`: 2/25 aprobadas, 23 fallidas. La suite no encuentra los trabajos automáticos de PolicyReader que espera; por ello no confirma las pólizas y falla en cascada antes de alcanzar varias verificaciones de titularidad. El caso de recurso ajeno para las nuevas rutas quedó agregado, pero esta ejecución no permitió verificarlo dentro de esa suite.
- No se pudo demostrar una ejecución de extremo a extremo contra una póliza confirmada en la suite de integración backend, por el bloqueo anterior. No se verificó visualmente en un navegador.

## Alcance pendiente

- Los agentes de trámites dependen de un ClaimTracking propio ya creado y siguen el estado/cola del servicio existente; M05 no agrega una entrada para subir documentos ni altera ese flujo.
- La vista no sondea automáticamente las solicitudes que quedan en cola. En ese caso presenta “En espera”; la fecha y el contenido aparecen cuando el servicio registra el resultado.
- FinancialInsights utiliza los movimientos propios existentes sin filtros de período desde M05. La pantalla financiera mantiene sus filtros.
- CoverageAI y ExclusionAI están disponibles por rutas directas protegidas y la interfaz presenta citas/abstención. La verificación integral de persistencia y citas queda pendiente de una ejecución backend con la suite de integración en estado operativo.
