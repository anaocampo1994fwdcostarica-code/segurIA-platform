# ADR 0013 · PDF con texto; OCR fuera del alcance inicial

- Estado: Aceptado (sujeto al anteproyecto) · Fecha: 2026-11-27 · Responsable: Ana María Ocampo Esquivel

## Contexto

PolicyReader necesita el texto de las pólizas. Los PDF escaneados requieren OCR, que agrega complejidad y dependencias.

## Decisión

- Evaluar **PDF.js** (`pdfjs-dist`) para extraer texto en el backend y visualizar documentos en el frontend.
- Inicialmente solo se admiten **PDF con texto extraíble**.
- Si un documento no contiene texto extraíble, el job queda en `failed` con un código de error y se informa al usuario.
- El estado del procesamiento vive en `document_processing_jobs`, separado del PDF original inmutable.
- OCR queda fuera del alcance inicial, sujeto a validar el anteproyecto.

## Pendiente

- Verificar la compatibilidad de `pdfjs-dist` con CommonJS en el backend antes de instalarlo (paquete, versión y forma de importación).

## Consecuencias

+ Una sola librería para extraer y visualizar.
− Las pólizas escaneadas no se procesan en esta etapa.
