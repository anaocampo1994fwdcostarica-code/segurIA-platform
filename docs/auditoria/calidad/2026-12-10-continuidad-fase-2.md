# Continuidad y control de alcance de Fase 2

Fecha: 2026-12-10. Rama `Ana`. Este registro consolida el estado verificable; no declara cerradas capacidades por tener solo endpoint, prompt o modelo.

## Estado de las fases

| Fase | Estado actual | Evidencia / trabajo pendiente |
| --- | --- | --- |
| 2A — evidencia documental de trámites | Parcial | Relaciones requisito–documento y controles explícitos ya descritos en el informe de integración. La revisión semántica y la suficiencia siguen pendientes. |
| 2B — expediente contractual multidocumento | Parcial, con lectura coordinada añadida | Documentos propios tipados, confirmación, propiedad y ahora una ejecución explícita de PolicyReader sobre páginas de varias fuentes confirmadas. Pendientes clasificación automática asistida, expedientes por encima del límite y verificación semántica ampliada. |
| 2C — vigencia, beneficios y evidencia | Parcial | Resolución determinista por fecha, conflictos, opciones ofrecidas frente a contratadas, cláusulas citadas y propuestas pendientes de confirmación. La extracción de beneficios no se transforma automáticamente en registros de beneficio. |
| 2D — integración de agentes con evidencia contractual | Parcial | Herramientas de fuentes por fecha, restricciones por agente y memoria temporal; siguen faltando matrices completas por ramo y proceso para los ocho agentes. |
| 2E | Sin definición verificable en los documentos de planificación consultados | El plan de Fase 2 disponible desglosa 2A–2D. Se conserva como pendiente de mapeo, sin atribuirle un alcance inventado. |
| 2F | Sin definición verificable en los documentos de planificación consultados | Se requiere localizar o acordar su descomposición antes de reportar avance por nombre. |

La división 2A–2F no aparece completa en la planificación arquitectónica disponible. Las filas 2E y 2F registran esa falta de trazabilidad; no implican que esas tareas estén terminadas ni autorizan a redefinirlas.

## Matriz de los ocho agentes

La arquitectura mantiene cinco motores internos, dos agentes híbridos y un agente conversacional principal. No se crean chats separados para los especialistas.

| Agente | Tipo | Integración observada | Pendiente para considerarlo completo |
| --- | --- | --- | --- |
| PolicyReader | Motor interno | Lectura explícita individual y coordinada; citas ligadas a documento/página; propuestas `needs_review`; confirmación humana; sin OCR. | Clasificación documental asistida, beneficios estructurados revisables, mayor volumen, precedencia semántica y evaluación por ramo. |
| CoverageAI | Motor interno | Consulta de cláusulas y beneficios documentados por fecha; reglas de no garantía. | Consumidos, frecuencias, espera, requisitos, beneficios restantes y escenarios por ramo comprobados. |
| ExclusionAI | Motor interno | Consulta de exclusiones, excepciones y límites con memoria dependiente de fecha. | Territorio, condiciones especiales y aplicabilidad orientativa cubiertos con pruebas por ramo. |
| DocumentCheck | Motor interno | Relaciones requisito–documento explícitas; faltantes deterministas; consulta de requisitos contractuales. | Suficiencia, vigencia e inconsistencias semánticas sin confundir asociación con aceptación. |
| FinancialInsights | Motor interno | Indicadores deterministas por moneda y explicación acotada en el runtime. | Integrar consumos/reembolsos/deducibles/copagos/beneficios restantes sin duplicidad y validar casos multi-moneda. |
| CostAdvisor | Híbrido | Herramienta de estimación determinista y consulta de parámetros contractuales con fecha. | Estimador interactivo completo y casos de deducible, copago, coaseguro, tarifa reconocida, URA aplicable, límites y gastos propios. |
| ClaimAssistant | Híbrido | Trámite consultado con pasos y documentos; no cambia estado ni promete pago. | Plazos, contactos, asistencias, preautorización, pago directo y reembolso integrados a los flujos guiados. |
| SeguroChat | Conversacional | Puede consultar fuentes propias y delegar dentro de límites compartidos. | Delegación y reutilización persistida comprobadas en procesos de los cinco ramos; abstención y aislamiento en una matriz integral. |

## Matriz de agentes por ramo

`Parcial` indica que existe lógica compartida o integración inicial, no una validación específica suficiente del ramo. No se presume que enum, prompt genérico o prueba unitaria equivalgan a cobertura completa.

| Agente | Médico | Automóvil | Vida | Viajes | Hogar |
| --- | --- | --- | --- | --- | --- |
| PolicyReader | Parcial; expedientes y fechas | Parcial; falta escenario auto | Parcial; falta escenario vida | Parcial; falta escenario viaje | Parcial; falta escenario hogar |
| CoverageAI | Parcial; faltan consumos y espera | Parcial; límites y frecuencia por probar | Parcial; producto aplicable por probar | Parcial; asistencias y periodos por probar | Parcial; eventos y sublímites por probar |
| ExclusionAI | Parcial; condición y territorio | Parcial; uso y territorio | Parcial; condiciones especiales | Parcial; territorio y vigencia | Parcial; eventos y bienes por probar |
| DocumentCheck | Parcial; relaciones y faltantes | Parcial; requisitos de siniestro por probar | Parcial; beneficiarios y requisitos por probar | Parcial; documentos de viaje por probar | Parcial; inventario y evidencia por probar |
| FinancialInsights | Parcial; CRC/USD compartidos | Parcial; costo/reembolso por probar | Parcial; pagos/reembolsos por probar | Parcial; moneda y reembolso por probar | Parcial; gastos/reparaciones por probar |
| CostAdvisor | Parcial; costos de servicio por probar | Parcial; deducible/coaseguro por probar | Parcial; pertinencia según producto | Parcial; moneda y límite por probar | Parcial; deducible y reparación por probar |
| ClaimAssistant | Parcial; trámites documentados | Parcial; siniestro y asistencia por probar | Parcial; reclamo y beneficiarios por probar | Parcial; asistencia y reembolso por probar | Parcial; siniestro y proveedores por probar |
| SeguroChat | Parcial; consulta y delegación | Parcial; escenario automotor por probar | Parcial; escenario de vida por probar | Parcial; escenario de viaje por probar | Parcial; escenario de hogar por probar |

La cobertura de una celda queda acreditada solo tras escenario de negocio con datos sintéticos, evidencia apropiada, reglas de abstención, prueba HTTP/integración y límites del agente verificados. La matriz completa sigue pendiente.

## Matriz funcional de perfiles

| Perfil técnico / nombre visible | Base comprobada | Estado frente al alcance solicitado |
| --- | --- | --- |
| `insured` / Asegurado | Módulos privados de pólizas, trámites, documentos, finanzas, SeguroChat y privacidad, con controles de propiedad en API. | Parcial. Falta cerrar todas las funcionalidades enumeradas y validarlas como recorridos integrados. |
| `insurer_manager` / Administrador de aseguradora | Portal institucional y recursos delimitados por organización en servicios existentes. | Parcial. Falta recorrer todos los productos, tarifas/URA, requisitos, formularios, contactos, conocimiento y reportes agregados con aislamiento. |
| `platform_admin` / Superadministrador | Backoffice privado y comprobaciones de rol existentes; el registro público no asigna este rol. | Parcial. Falta validar la matriz íntegra de agentes, trabajos/reintentos, presupuestos, integraciones, automatizaciones, auditoría, seguridad y salud. |

Los roles técnicos se conservan. Ninguna matriz autoriza acceso del administrador a documentos privados de asegurados ni datos personales fuera de su alcance.

## Unidad comprobada: lectura coordinada de PolicyReader

La pantalla de pólizas ofrece una acción explícita para analizar en una ejecución los documentos contractuales propios tipados y confirmados. El texto se concatena mediante páginas virtuales y el resultado conserva el mapeo a documento y número de página original. Cada propuesta se coteja con el texto sin redacción del PDF original y se persiste como pendiente, en una sola transacción para todas las fuentes. El resolvedor sigue excluyendo `needs_review` hasta confirmación humana.

Los límites acumulados son 30 páginas y 60 000 caracteres. Si una fuente elegible carece de texto o el conjunto excede los límites, la operación termina antes de llamar al agente. No se recortan silenciosamente documentos, no se ejecuta al abrir la pantalla y no se usa OCR. Los documentos sin confirmar o sin tipo se excluyen. La lectura conjunta permite detectar evidencia contradictoria para revisión, pero no inventa jerarquía legal ni decide beneficios contratados automáticamente.

Pruebas de esta unidad: backend unitario PolicyReader/OpenAPI 11/11; integración HTTP `policies-documents` 5/5; frontend contractual 3/3; TypeScript y ESLint focal aprobados. Además, suite backend completa: 115 suites y 1512 pruebas aprobadas; frontend: 65 suites y 616 pruebas aprobadas; ESLint completo backend/frontend y build de frontend aprobados. El build advierte un chunk JavaScript mayor a 500 kB. La suite completa de integración se interrumpió tras quedar sin progreso y sin resultado verificable, por lo que no se atribuye aprobación. La ejecución de IA está simulada; no hubo migración ni llamada a proveedor real.

## Guardas de ejecución y Git

- Rama `Ana`; commits locales autorizados por unidad funcional; sin push, merge, cambio de rama ni despliegue.
- `AI_REAL_EXECUTION=off`, `RECOVERY_LIMIT=3`; sin DeepSeek, gasto, cambios del ledger ni datos reales.
- Migraciones previamente autorizadas limitadas a `seguria_test`; esta unidad no requirió migración.
- Los archivos `.agents/`, `.claude/` y las imágenes excluidas permanecen fuera del versionado.

## Pendientes reales

1. Automatizar extracción de beneficios manteniendo estados de oferta/contrato/no confirmado y revisión humana.
2. Añadir escenarios funcionales por ramo para los ocho agentes y pruebas de los recorridos de los tres perfiles.
3. Cerrar la especialización de FinancialInsights, CostAdvisor, DocumentCheck y ClaimAssistant, integrar sus interfaces guiadas y completar SeguroChat como coordinador.
4. Mapear fases 2E y 2F desde una fuente de planificación aprobada; hoy no aparecen definidas en los documentos consultados.
5. Verificar las integraciones PostgreSQL/Supabase, DeepSeek, Resend, n8n, Swagger y GitHub Actions sin atribuir funcionamiento por mera configuración. DeepSeek permanece desactivado.
6. Completar las validaciones de seguridad, privacidad, inyección documental y regresión; mantener separadas la validación simulada y la semántica real no autorizada.
