# Auditoría de inteligencia artificial

La arquitectura define ocho capacidades: PolicyReader, CoverageAI, ExclusionAI,
CostAdvisor, ClaimAssistant, DocumentCheck, FinancialInsights y SeguroChat.

Las reglas vigentes exigen DeepSeek como proveedor único de la aplicación,
servicio centralizado, citas documentales, validación estructurada, no diagnosticar,
no garantizar coberturas, no aprobar reclamos y cálculo determinista de montos.

No se encontraron en el código actual implementaciones de agentes autónomos; el
estado observado es de arquitectura y esqueleto. SeguroChat aparece como capacidad
de interacción, pero no existe evidencia suficiente para afirmar un orquestador
ReAct implementado. Recomendación: documentar un flujo acotado y auditable antes
de elegir autonomía, herramientas, memoria o evaluaciones.

**AUD-003 — Medio —** Faltan especificaciones verificables de entradas/salidas,
timeouts, presupuesto, observabilidad y dataset de evaluación. Resolver antes del
módulo IA correspondiente; no bloquea CI.

No se recomienda incorporar MCP, RAG avanzado, agentes persistentes, modelos
locales, voz, WhatsApp, bases vectoriales ni multiproveedor.
