# ADR 0002 · Qué decide la IA

- Estado: Aceptado · Fecha: 2026-11-27 · Responsable: Ana María Ocampo Esquivel

## Contexto

SegurIA no es aseguradora, intermediario ni asesor. Una respuesta incorrecta sobre coberturas puede llevar a una persona a tomar malas decisiones de salud o financieras.

## Decisión

La IA **extrae, explica, resume y orienta**. **Nunca**:

- aprueba ni rechaza coberturas, reclamos o indemnizaciones;
- garantiza coberturas;
- realiza diagnósticos médicos;
- calcula montos (los calcula `insurance-finance` de forma determinista);
- aprueba documentos o trámites (DocumentCheck solo orienta sobre requisitos);
- modifica pólizas originales;
- inventa números telefónicos, proveedores, coberturas, exclusiones o beneficios;
- vende, cotiza o recomienda productos.

Controles:

1. Ocho agentes como services especializados, por petición, sin herramientas que escriban.
2. Respuestas con citas (sección y página de la póliza, o fuente verificada de Knowledge) o el mensaje de información insuficiente.
3. Validación de citas: existencia, autorización, versión y correspondencia con la evidencia.
4. Bloqueo de lenguaje de aprobación, garantía o diagnóstico y de cifras no provenientes de finance.
5. Resultados de PolicyReader en `needs_review` hasta que el usuario confirma.
6. Avisos fijos en la interfaz; 911 primero ante emergencias en Costa Rica.

**Estos controles reducen el riesgo, pero no garantizan interpretaciones correctas.** La persona responsable final de cualquier decisión es el asegurado junto con su aseguradora.

## Alternativas descartadas

- Respuestas sin citas: imposibles de verificar.
- Cálculos hechos por el modelo: no deterministas.

## Consecuencias

+ Trazabilidad y límites claros, defendibles ante usuarios y evaluadores.
− Algunas respuestas serán "información insuficiente" en lugar de una respuesta especulativa.
