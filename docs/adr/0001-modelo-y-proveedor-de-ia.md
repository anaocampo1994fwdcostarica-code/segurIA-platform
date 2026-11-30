# ADR 0001 · Modelo y proveedor de IA

- Estado: Aceptado (con pendientes) · Fecha: 2026-11-27 · Responsable: Ana María Ocampo Esquivel

## Contexto

SegurIA necesita IA para leer pólizas, explicar coberturas y exclusiones, orientar sobre trámites y conversar con el asegurado. El curso (doc 05) exige que la IA viva en el backend, con un único service por proveedor, prompts versionados y salidas validadas.

## Decisión

- **DeepSeek** es el único proveedor de IA implementado.
- Toda comunicación pasa por `backend/src/modules/insurance-intelligence/deepseek.service.js`.
- La llamada se hace con `fetch` nativo de Node.js (sin SDK), salvo que se demuestre que la API HTTP no cubre una necesidad.
- `LLM_PROVIDER` y el modelo se definen como variables de entorno; **no** se implementan proveedores adicionales.
- El service centraliza: timeout, reintentos con backoff ante 429/5xx, `max_tokens`, registro de uso (sin contenido) y errores del proveedor → `502` genérico.
- Se solicita salida JSON y se valida con Zod.
- **Minimización:** se envía texto de cláusulas y la pregunta; nunca nombres, cédulas ni números de póliza.

## Pendiente

- Verificar en la documentación oficial vigente de DeepSeek: modo de salida JSON, modelos disponibles, límites y precios.
- Revisar sus términos de **tratamiento, retención y transferencia internacional** de datos **antes** de usar cualquier dato personal real. Hasta entonces: solo datos sintéticos.

## Alternativas descartadas

- Varios proveedores con selección dinámica: fuera del alcance.
- Modelos locales: fuera del alcance.
- SDK de terceros: innecesario si `fetch` cubre la API.

## Consecuencias

+ Un solo punto de control para costo, seguridad y cambios del proveedor.
− Dependencia de un único proveedor externo y de su disponibilidad.
