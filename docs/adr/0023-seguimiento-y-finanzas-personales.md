# ADR 0023: fuente de verdad para reclamos y finanzas personales

- **Estado:** aceptada para implementación académica.
- **Fecha:** 2026-12-07.
- **Alcance:** fases 5 (M07) y 6 (M08).

## Contexto

El seguimiento de reembolsos debe distinguir lo solicitado, aprobado y efectivamente recibido. Finance debe evitar duplicar los abonos y sumar monedas incompatibles. Las operaciones son privadas de cada titular y se mantienen separadas de las decisiones de una aseguradora.

## Decisión

1. `claim_trackings` conserva montos solicitado/aprobado/recibido y estado personal. `claim_receipts` registra cada abono; es la fuente canónica de los reembolsos recibidos.
2. `personal_expenses` solo registra egresos efectivamente pagados (`premium`, `deductible`, `copay`, `out_of_pocket`, `other`). La prima declarada en la póliza es referencia contractual y no se suma como pago.
3. Montos persisten como `DECIMAL(12,2)` y se agregan por moneda; no se convierten CRC/USD. La aritmética de validación usa unidades menores enteras.
4. Claves foráneas compuestas vinculan titular, póliza, reclamo, documento y moneda. Servicios aplican `AccessContext` y `ownerScope`; los roles de gestor y administración no acceden a estos recursos privados.
5. ClaimAssistant se limita a orientación con requisitos y fuentes confirmados; FinancialInsights explica agregados calculados en servidor. Ambos operan en modo simulado, citan evidencia comprobada o se abstienen y no determinan cobertura ni aprobación.
6. Cambios de esquema son migraciones incrementales. La migración que amplía el catálogo de agentes rechaza el rollback si ya existen interacciones nuevas.

## Consecuencias y límites

Los recordatorios automáticos/n8n quedan pendientes. Los movimientos son registros introducidos por el usuario, no una conciliación contable. No se usa proveedor IA real ni se habilitan datos reales. La retención y eliminación definitiva requieren revisión jurídica; no se realiza borrado automático.

## Evidencia

Flujo sintético y controles IDOR/roles en `backend/tests/integration/claims-finance.test.js`; validaciones monetarias y estados en `backend/tests/unit/claims-finance.test.js`; migraciones `20261209000005` y `20261209000006`.
