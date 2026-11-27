# ADR 0003 · Dónde viven los datos

- Estado: Aceptado (con pendientes) · Fecha: 2026-11-27 · Responsable: Ana María Ocampo Esquivel

## Contexto

SegurIA maneja datos personales y sensibles (salud, finanzas, beneficiarios). La Ley 8968 exige consentimiento, minimización y derechos de acceso, rectificación y supresión.

## Decisión

| Dato | Dónde vive | Viaja a |
|---|---|---|
| Datos de cuenta | PostgreSQL | Resend (correo) |
| Archivos (pólizas, documentos privados, institucionales) | Almacenamiento privado (ADR 0009) | Ninguno; el texto de cláusulas puede ir a DeepSeek, minimizado |
| Cláusulas extraídas, beneficiarios | PostgreSQL (beneficiarios cifrados) | DeepSeek: solo texto de cláusulas, sin nombres |
| Conversaciones | PostgreSQL, contenido cifrado | DeepSeek (pregunta + contexto minimizado) |
| Documentos médicos | Almacenamiento privado | **Ninguno** (DocumentCheck usa solo metadatos) |
| Secretos | Variables de entorno | Nunca en GitHub ni en `platform_settings` |

- Desarrollo, pruebas y demostraciones: **solo datos sintéticos**.
- Supresión: procedimiento en dos fases, idempotente y reanudable (`08-arquitectura.md` §11.4).
- Logs sin datos personales.

## Justificación de datos sensibles: documentos médicos

El doc FWD 06 §13 indica no recolectar datos sensibles (salud) salvo necesidad justificada en un ADR.

**Necesidad funcional:** el módulo M07 (Control de reembolsos e indemnizaciones) permite al asegurado dar seguimiento personal a sus trámites. Para saber qué documentos ya reunió para un reembolso médico (facturas, recetas, informes), necesita poder adjuntarlos a su seguimiento.

**Condiciones:**

- **Carga voluntaria:** el asegurado decide si sube un documento; ninguna funcionalidad lo exige.
- **Minimización:** solo se guardan los documentos que el asegurado adjunta y los metadatos necesarios (categoría, fecha, tamaño, hash).
- **Almacenamiento privado** con clasificación `personal_private` (ADR 0008, ADR 0009).
- **Acceso exclusivo del asegurado propietario.** Ni gestores ni administradores tienen acceso.
- **Nunca se envían a DeepSeek.** DocumentCheck trabaja únicamente con metadatos.
- **Eliminación a solicitud del propietario**, mediante el procedimiento en dos fases (`08-arquitectura.md` §11.4).
- **Solo datos sintéticos** durante desarrollo y pruebas.

> Esta justificación y el consentimiento **no constituyen por sí solos autorización para tratar datos sensibles reales**. Queda pendiente la revisión legal correspondiente.

## Pendiente

- **Revisión legal** del tratamiento de datos sensibles reales (Ley 8968, art. 9).
- **Retención:** propuesta inicial de 90 días para conversaciones, con eliminación anticipada a solicitud del usuario. Pendiente definir retención de `ai_interactions`, documentos y cuentas inactivas.
- **Tratamiento de datos reales:** no autorizado hasta revisar los términos de DeepSeek y aprobar la política de tratamiento.
- **Alojamiento de producción:** pendiente (ADR 0009).
- El consentimiento de IA y el inventario de datos son **borradores académicos** sujetos a revisión.

## Consecuencias

+ Inventario claro de qué sale del sistema y hacia dónde.
− Requiere procedimientos de supresión y cifrado desde el inicio.
