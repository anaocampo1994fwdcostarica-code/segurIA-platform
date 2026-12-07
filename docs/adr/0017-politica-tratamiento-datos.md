# ADR 0017 · Política de tratamiento de datos personales y sensibles

- **Estado:** Aceptado como política de gobernanza; implementación y validación jurídica pendientes.
- **Fecha:** 2026-11-28

## Decisión

SegurIA está diseñada para permitir tratamiento legítimo, seguro y responsable de
información personal, contractual, médica y financiera. El tratamiento real queda
condicionado al cumplimiento verificable de la legislación costarricense aplicable,
incluida la Ley N.º 8968, su reglamento y demás disposiciones.

Durante desarrollo, pruebas, CI e interacción académica se usan exclusivamente datos
sintéticos. Datos reales en producción requieren validación jurídica, técnica,
contractual y operativa. Aceptar términos no autoriza por sí solo datos sensibles.

IA y proveedores externos requieren condiciones jurídicas, contractuales y técnicas
verificables. Privacidad, seguridad y derechos prevalecen sobre conveniencia técnica,
comercial u operativa.

## Controles y límites

Se requieren minimización, confidencialidad, autorización, trazabilidad, conservación,
eliminación, consentimiento cuando corresponda y mínimo privilegio. Ningún agente de
programación puede omitir o debilitar controles sin autorización expresa.

Esta decisión no constituye certificación legal, prohibición permanente de datos
reales ni autorización inmediata para producción. El Centro de privacidad se propone
dentro de M13; no crea un módulo 17.

## Consecuencias

Los documentos legales, consentimientos y entidades `legal_documents`,
`legal_document_versions`, `user_consents` y `privacy_requests` permanecen en
propuesta. No se crean modelos, migraciones, endpoints ni pantallas con este ADR.

**Actualización 2026-12-07 (tarea 1.7):** se implementan, como controles técnicos
preliminares, `privacy_requests` y el Centro de Privacidad inicial. Las solicitudes solo se
registran y se atienden manualmente; ninguna ejecuta eliminaciones. Esto **no** constituye
cumplimiento jurídico declarado: plazos, procedimientos y conservación siguen pendientes de
validación.
