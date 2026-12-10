# ADR 0036 · Catálogos de negocio persistentes

- Estado: **Propuesto**. Implementado en local (rama Ana) por encargo de la responsable.
- Fecha: 2026-12-09
- Contexto: ADR 0008 (aislamiento), 0028 (roles).

## Decisión

1. **Una tabla `catalog_items`** (migración `20261218000002`) para: categorías de producto y de proveedor, especialidades, servicios, provincias, cantones, distritos, tipos de documento y de trámite, categorías de gasto, métodos de pago, preguntas frecuentes públicas y contactos públicos.
2. `organization_id` nulo = global (administrador de SegurIA). El administrador de aseguradora solo gestiona los de su organización, tomada de la sesión. Sin borrado físico: se desactiva.
3. **Sin inventar datos.** Solo se cargaron los que ya estaban escritos en el código: siete provincias (sin fuente verificada), las preguntas frecuentes y el teléfono comercial. Cantones, distritos y el resto quedan vacíos.
4. **Lo que sigue en código y `CHECK`** son reglas técnicas con lógica asociada: tipo de seguro, tipo y estado de trámite, tipo de gasto, moneda, frecuencia de pago y categoría de acceso documental. Los catálogos no las sustituyen.
5. Procedimientos de asistencia y contactos por aseguradora siguen en `knowledge_articles` y `assistance_providers/contacts`, que ya eran persistentes.
6. HU-33: los contactos de la aseguradora de la póliza propia se adjuntan al **leer** la orientación del trámite; no se envían al modelo ni se guardan en el resultado.

## Límites

- Tipos de documento y trámite, categorías de gasto, métodos de pago, cantones y distritos se administran pero **aún no tienen pantalla consumidora**.
- Falta una fuente oficial de la división territorial.
