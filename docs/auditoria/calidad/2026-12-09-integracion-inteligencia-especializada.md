# Integración de inteligencia especializada — Fase 2

## Estado inicial

Rama `Ana`, checkpoint `3a78c63`. El motor interno conserva ocho agentes y cola persistente. La primera brecha comprobada fue `DocumentCheck`: `claimItems` asignaba por posición documentos de un trámite a requisitos marcados por el titular. Un adjunto no probaba que correspondiera al requisito.

La Fase 2 incluye ampliaciones profesionales autorizadas por la responsable del proyecto. Su autorización no constituye aprobación académica del profesor. Se conservan RF-29 a RF-36, M05 y la arquitectura compartida. La tensión entre el catálogo explícito solicitado y ADR 0034 se resolverá sin duplicar motores; la confirmación académica sigue pendiente.

## Fase 2A — Corrección documental

Se creó `claim_requirement_evidence` con relación explícita entre trámite, requisito, documento y titular; estado, nota, fechas y restricciones de propiedad. La migración no asigna documentos históricos. Los vínculos admiten varios documentos por requisito y un documento para varios requisitos. El titular puede asociar o retirar vínculos, pero no emitir una revisión orientativa ni aprobación oficial. Retirar un archivo del expediente marca sus vínculos como retirados y conserva el documento original.

`DocumentCheck` solo considera vínculos explícitos activos y registra sus cambios en la huella de invalidación. La pantalla de trámites muestra los archivos asociados y permite asociar o retirar cada vínculo. El contrato OpenAPI declara el nuevo endpoint.

| Capacidad | Agente | Ramo | Perfil | Tipo | Inicial | Final | Evidencia |
| --- | --- | --- | --- | --- | --- | --- | --- |
| Relación requisito–documento verificable | DocumentCheck | Todos | Asegurado | Ampliación profesional | Parcial | Implementado sin validación integral | Migración, servicio, endpoint y pruebas HTTP sintéticas |
| Asociación histórica sin inferencia | DocumentCheck | Todos | Asegurado | Ampliación profesional | Ausente | Cumplido y comprobado | Prueba unitaria sin vínculo explícito |
| Revisión semántica del contenido | DocumentCheck | Todos | Asegurado | Ampliación profesional | Ausente | Ausente | Requiere flujo de revisión y texto extraíble autorizado |

### Límites de esta fase

El estado `associated` solo acredita la asociación declarada. No prueba autenticidad, suficiencia ni aceptación de la aseguradora. Los estados de revisión más avanzados están modelados pero requieren un flujo autorizado con evidencia; no están expuestos al titular como decisiones. El expediente contractual multidocumento, vigencia, precedencia, beneficios contratados y especialización integral de agentes corresponden a las fases siguientes.

## Validación y migraciones

Migración `20261220000001-claim-requirement-evidence.js` aplicada únicamente a `seguria_test` tras la guarda de identidad. `seguria_dev`, `seguria_manual` y entornos remotos permanecen sin migrar. Se utilizaron solo datos sintéticos y `AI_REAL_EXECUTION=off`; no se llamó a proveedores reales.

Pruebas focales: `agent-handlers`, `api-exposure`, `claims-finance`, `openapi`, `claim-expedient`, `insights-routes`, pantallas de trámites y expediente; lint backend/frontend y build frontend. La suite completa se ejecuta antes del checkpoint. La calidad semántica con proveedor real sigue pendiente de autorización independiente.
