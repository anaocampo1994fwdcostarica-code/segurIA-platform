# ADR 0037 · Lectura determinista de pólizas y explicación con modelo

- Estado: **Propuesto**. Implementado en local (rama Ana); la ruta con modelo real no está activada.
- Fecha: 2026-12-11
- Contexto: ADR 0002 (revisión humana), 0032 (motor de agentes), 0035 (autorización de consumo).

## Decisión

1. El texto extraído conserva la disposición **solo con espacios en blanco**: tabulador entre celdas y línea en blanco entre filas o párrafos. La verificación literal de citas no cambia.
2. Un lector sin modelo (`deterministic-reader.js`) obtiene cláusulas de secciones numeradas, filas de tabla e ítems.
3. Con modelo real, el agente **explica** (qué cubre, cuánto paga, topes, cómo usarla) y el servicio **une** a sus cláusulas las del lector determinista. El resultado es híbrido, extiende el punto 8 del ADR 0032 y queda contado en `processing.deterministicClauses`.
4. El modelo se limita a 16 cláusulas de respaldo solo cuando el lector reconoce el segmento; si no, debe entregarlas todas. La lectura contractual no cambia de instrucciones.
5. Todo sigue pendiente hasta que el titular lo revise (ADR 0002).

## Límites

- La verificación comprueba que las citas existan, que las cifras consten en ellas y que no haya lenguaje prohibido. **No comprueba el significado** de la explicación.
- El lector depende del formato: sin secciones reconocibles puede no encontrar nada. No hay OCR.
- No se calcula saldo disponible: el documento da topes, no consumo.

## Nota del 2026-12-11

Al consultar el análisis, el lector determinista aporta además, sin guardar nada ni llamar a un modelo, los datos de portada (aseguradora, producto, número enmascarado y vigencia) y las columnas de las filas de tabla. Lo que el documento no dice queda vacío. El saldo disponible no se calcula.

## Enmienda del 2026-12-14 · Explicación a pedido de una lectura ya hecha

Autorizada por la responsable.

- Una lectura guardada (incluida la de «Actualizar análisis», que no usa modelo) puede explicarse en lenguaje sencillo con `POST …/analysis/explanation`. Es una acción explícita, con consentimiento de IA y cuota.
- El modelo recibe **las cláusulas ya leídas** (con cita y página), no el PDF, y reutiliza la instrucción de explicación del punto 3. Cada frase señala sus cláusulas; se descarta si no lo hace, si trae una cifra que no conste en esas citas o si usa lenguaje prohibido.
- No cambia cláusulas, confirmaciones ni memoria, y no sustituye al análisis vigente (`policy-explanation.v1` queda fuera de la búsqueda del último resultado).
- Se ofrece en la tarjeta PolicyReader de M05 y en «Analizar mi póliza». Con el simulador se rotula como resultado simulado.
- Sigue sin validarse con el proveedor real.
