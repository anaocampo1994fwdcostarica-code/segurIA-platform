# Mis beneficios: fase de personalización y seguimiento (11 de diciembre de 2026)

## Diseño aplicado

La pantalla presenta beneficios por póliza y fecha de consulta, limita los beneficios a evidencia contractual confirmada, muestra citas y condiciones con su documento fuente, y permite llevar un registro personal de usos. CoverageAI y ExclusionAI solo aportan resultados persistidos cuyas citas coinciden con cláusulas vinculadas al beneficio. Actualizarlos requiere pulsar una acción; abrir Mis beneficios no genera consultas de IA.

## Cambios

- Se añadieron al detalle fuente, página, cita y vigencia contractual; requisitos y restricciones incluyen su cita y, si está disponible, el nombre del documento.
- El resumen muestra porcentaje de cobertura solo si fue registrado y validado en la evidencia. Si no se conoce el período de consumo, no afirma saldo disponible.
- La guía CoverageAI/ExclusionAI se vincula por coincidencia de cita/página con cláusulas del beneficio. La actualización es explícita.
- La búsqueda de proveedores abre el directorio filtrado por servicio; el directorio no afirma pertenencia a la red de la póliza.
- SeguroChat recibe la póliza, versión y referencia del beneficio; la consulta requiere acción expresa del usuario y el consentimiento existente.
- El contexto de póliza se conserva al abrir Estimar costos o Preanálisis. No se ofrecen esas acciones desde el beneficio porque el destino no recibe ni utiliza el identificador contextual del beneficio.
- Se conservaron correcciones y seguimientos de uso personal implementados en commits anteriores. No se tocó configuración del proveedor, DeepSeek, `seguria_manual` ni datos remotos.

## Evidencia y verificación

- Backend unitario: `benefit-memory-source.test.js`, `contract-benefit-agent-tool.test.js`, `analysis-citation-check.test.js`: 3 suites y 9 pruebas aprobadas.
- Frontend: `policy-workspaces.test.tsx`, `policy-contract-clauses.test.tsx`, `intelligence.test.tsx`: 3 suites y 52 pruebas aprobadas.
- `npm run typecheck` frontend: aprobado.
- `npm run lint` backend y frontend: aprobados.
- `npm run build` frontend: aprobado; Vite reporta el aviso de chunk mayor a 500 kB.
- Un intento inicial usó la ruta de prueba inexistente `tests/policy-benefits.test.tsx` (ENOENT); se sustituyó por suites existentes pertinentes.
- La suite `backend/tests/integration/policies-documents.test.js` contiene cobertura de agregación de uso, cifrado, idempotencia, aislamiento por titular y CRUD; no se ejecutó en esta fase.

## Límites y estado del repositorio

El consumo se muestra como uso que la persona registró; no es un saldo oficial ni determina disponibilidad contractual. El directorio no verifica red; costo y preanálisis reciben contexto de póliza pero no contexto del beneficio. La orientación IA conserva sus límites y requiere confirmar la aplicación con la aseguradora. La fase no agrega montos ni condiciones que falten en evidencia.

Trabajé sobre la rama local `Ana`; no hice push. El árbol contenía cambios concurrentes de análisis de pólizas, activos e instrucciones ajenas a esta tarea. Se mantuvieron fuera del commit. Tampoco se alteró la base manual. Commits locales previos de beneficios siguen en el historial; el informe anterior documenta que el primer commit de esta serie incluyó cambios preparados de análisis ajenos.
