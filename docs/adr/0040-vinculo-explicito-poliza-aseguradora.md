# ADR 0040 · Vínculo explícito de la póliza con una aseguradora

- Estado: **Aceptado** (2026-12-15). Aplica la regla 6 de `CLAUDE.md` (aceptar términos no equivale a autorización general) y la regla 1 (privacidad).
- Complementa: ADR 0008 (clasificación documental) y ADR 0034 (el gestor no accede a `individual_policy`).

## Contexto

`policies.insurer_organization_id` solo se podía fijar al crear la póliza, y la pantalla de carga envía únicamente el ramo. En la demo, la póliza de la asegurada quedó sin aseguradora y la red de atención, las guías restringidas y los catálogos de la aseguradora no se mostraban. Vincular por coincidencia del nombre leído del PDF se descartó: compartiría un vínculo con una organización sin que la titular lo decida.

## Qué ve la aseguradora de una póliza vinculada (verificado en el código)

- **Solo un conteo agregado:** `business.service.js` cuenta asegurados y pólizas por `insurer_organization_id` y lo publica únicamente si el grupo llega a `AGGREGATE_MIN_COHORT` (5). Por debajo no hay cifra.
- **Nada individual:** no se exponen pólizas, documentos, conversaciones, reembolsos ni datos médicos o financieros (`privacy` del mismo servicio; ADR 0034, punto 11).
- **Límite del agregado:** con un conteo exacto, una diferencia entre dos lecturas (de 5 a 6) permite inferir que alguien se vinculó o desvinculó. Es la limitación inherente a un umbral simple de anonimato; el ADR no la elimina.
- La titular recibe, a cambio, el directorio de proveedores, las guías restringidas y los catálogos de esa aseguradora.

## Decisión

1. **Vínculo solo por acción explícita de la titular**, nunca automático ni por coincidencia de nombre, ni al confirmar el análisis.
2. **`PUT /api/policies/:id/insurer`** (aseguradora, producto y `consent: true` literal; sin él, `400 INVALID_POLICY_INSURER`) y **`DELETE`** para revocar. Solo rol `insured` y póliza propia; una ajena responde `404`.
3. Se valida que la aseguradora esté activa y que el producto esté activo, sea de esa aseguradora y del mismo ramo (`400 INVALID_INSURANCE_PRODUCT`).
4. **Auditoría** `policy.insurer_linked` / `policy.insurer_unlinked` en la misma transacción, con `resourceType=policy`, `resourceId` y `organizationId`; sin número de póliza ni datos personales. Desvincular una póliza sin vínculo no audita; cambiar de aseguradora audita la revocación de la anterior y el vínculo nuevo, y repetir el mismo vínculo no hace nada. La fila de la póliza se bloquea durante la operación.
5. **Interfaz:** botón «Vincular con mi aseguradora» y «Desvincular» solo en el detalle de la póliza. El diálogo muestra lo que se comparte y lo que no, y exige marcar el consentimiento. El enlace desde «Sin aseguradora vinculada» de Red de atención queda para una tarea posterior.

## Consecuencias

- Sin migración: se usan las columnas existentes.
- Desvincular vuelve a ocultar el directorio, las guías restringidas y los catálogos de esa aseguradora y la excluye del conteo agregado.
- **Limitación:** no hay registro de qué versión del texto de consentimiento aceptó la titular; si el texto cambia sustancialmente habrá que versionarlo.
