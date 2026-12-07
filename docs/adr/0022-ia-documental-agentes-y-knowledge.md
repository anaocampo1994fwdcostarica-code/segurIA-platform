# ADR 0022 — IA documental, agentes y Knowledge (fases 3 y 4)

- Estado: Aceptado con límites · pendiente de ratificación de la responsable en los puntos marcados (R)
- Fecha: 2026-12-07
- Complementa: ADR 0001, 0002, 0008, 0013, 0017 y 0021

## Decisiones

1. **Proveedor.** `deepseek.service.js` es la única salida, con `fetch` nativo. `LLM_PROVIDER` admite `disabled` (predeterminado), `simulated` y `deepseek`. Demo y producción exigen `disabled`.
2. **Modo simulado.** Reglas deterministas sobre el propio texto, sin red. Se marca en la respuesta (`mode`), en la base (`is_simulated`) y en la interfaz. Un fallo del proveedor real nunca se sustituye por una simulación.
3. **Consentimiento (R).** Documento legal propio `ai_processing` (sintético, sin validez jurídica), append-only en `user_consents`. No se reutiliza `specific_consent`. Se exige también en modo simulado.
4. **Minimización (R).** Antes de enviar o guardar se redactan número de póliza, identificación, correo y teléfono. PolicyReader envía el texto redactado completo (máx. 30 páginas y 60 000 caracteres) solo por acción explícita del titular: es una excepción al envío de fragmentos. Los patrones no detectan nombres, por eso solo se admiten datos sintéticos.
5. **Texto extraído.** No se persiste (ADR 0021). Se guardan fragmentos literales con su página; la página se vuelve a extraer para verificar una cita.
6. **Confirmación humana.** Las cláusulas quedan en `needs_review`; CoverageAI, ExclusionAI, CostAdvisor, DocumentCheck y SeguroChat solo usan cláusulas confirmadas. Tras confirmar no se reprocesa: se carga una versión nueva.
7. **Citas.** El modelo ve alias (`C1`, `K1`). El servidor exige que el fragmento sea subcadena de la fuente autorizada de esa petición; descarta puntos sin respaldo o con cifras que no consten en la cita; bloquea lenguaje de aprobación, garantía o diagnóstico. La correspondencia literal no demuestra que la interpretación sea correcta.
8. **SeguroChat (R).** Selección de especialidad determinista por palabras clave y una sola llamada, sin herramientas ni bucle ReAct (resuelve la decisión pendiente del plan §10.2 conforme a la arquitectura §10.1).
9. **CostAdvisor (R).** Cálculo en céntimos en `insurance-finance`, sin IA: deducible → copago porcentual y fijo → tope. Es un supuesto declarado; cada póliza puede usar otro orden.
10. **DocumentCheck.** El titular asocia sus documentos a los requisitos; el código calcula faltantes con metadatos (categoría y fecha). No lee su contenido.
11. **Cifrado.** Resultados y mensajes con AES-256-GCM; clave derivada por HKDF (`seguria:ai-data:v1`) de `POLICY_NUMBER_ENCRYPTION_KEY`, sin secreto nuevo.
12. **Consumo.** 10 peticiones/min y 60 ejecuciones/24 h por titular, 2 llamadas concurrentes, 60 s de espera con un solo reintento dentro del mismo presupuesto, 3 intentos de lectura por documento (los fallos del proveedor no consumen intento).
13. **Procesamiento síncrono** y disparado por el titular. n8n (WF1) y el correo quedan pendientes.
14. **Esquema.** `document_processing_jobs` pasa a unicidad `(document_id, job_type)`. `extracted_clauses` solo referencia versiones de póliza: las condiciones institucionales se incorporarán cuando exista su lectura.

## Límites

- Actualización 2026-12-07: la API real se ejercitó con datos sintéticos; modelo, consumo y límites se rigen por el ADR 0024 (sustituye el punto 12). Los términos contractuales y jurídicos siguen pendientes (ADR 0001).
- Sin OCR, embeddings, RAG avanzado, MCP ni streaming.
- La exportación de datos personales (`/api/privacy/export`) aún no incluye cláusulas ni conversaciones.
- No hay retención automática; el titular puede borrar conversaciones.
