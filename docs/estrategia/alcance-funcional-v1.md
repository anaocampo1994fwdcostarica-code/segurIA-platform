# SegurIA · Marco estratégico y alcance funcional de la primera versión

**Base:** recomendación estratégica de la responsable, recibida el 11 de diciembre de 2026, y anteproyecto original. Este documento ordena el alcance para su aplicación en el repositorio; no sustituye ni altera el PDF del anteproyecto.

## Concepto y propuesta de valor

SegurIA es una plataforma web de autoservicio inteligente para que las personas aseguradas en Costa Rica comprendan sus pólizas, consulten coberturas y beneficios, organicen su información y reciban orientación para actuar ante situaciones relacionadas con sus seguros. Su propuesta de valor es ayudarles a entender qué tienen y cómo usarlo, con información referenciada y seguimiento personal.

El asegurado es el usuario principal. El modelo es B2C con proyección B2B2C: el portal institucional permite a aseguradoras gestionar información de productos y consultar datos agregados; no permite consultar documentos privados ni expedientes personales. El administrador opera SegurIA con permisos y auditoría. La correduría puede ser un segmento comercial futuro, sin crear un cuarto perfil obligatorio en esta primera versión.

## Perfiles y alcance

| Perfil | Responsabilidad y capacidades del alcance |
|---|---|
| Asegurado | Panel personal; pólizas y versiones; análisis, coberturas y beneficios citados; SeguroChat; catálogo/acceso M05 a ocho agentes; asistencia para cinco ramos; registro y seguimiento manual de trámites externos; finanzas personales; documentos privados; Knowledge; proveedores y contactos; notificaciones. |
| Gestor de aseguradora | Información institucional de productos, condiciones, directorios, contactos y guías; consulta de estadísticas agregadas. Sin acceso a documentos ni expedientes privados de los asegurados. |
| Administrador de SegurIA | Usuarios, organizaciones, roles, auditoría, estado de proveedor y correo, workflows, configuración y métricas operativas. Sin acceso indiscriminado al contenido privado. |

Los cinco ramos son médico, automóvil, vida, viaje y hogar. La demostración usa únicamente datos, pólizas, usuarios y organizaciones ficticios.

## Módulos base y organización de la implementación

Los módulos funcionales base del anteproyecto son M01–M12. La arquitectura del repositorio tiene además M13–M16, que organizan capacidades necesarias para los perfiles y operación del sistema; su presencia no cambia el concepto B2C/B2B2C ni convierte SegurIA en una plataforma de operaciones empresariales para corredurías.

| Grupo en la implementación | Módulos | Relación con el alcance |
|---|---|---|
| Módulos base del anteproyecto | M01–M12 | Experiencia del asegurado, productos institucionales, administración, asistencia, trámites, finanzas, documentos, Knowledge, red y notificaciones, conforme al catálogo del anteproyecto. |
| Privacidad transversal | M13 Seguridad y privacidad | Reglas compartidas por los tres perfiles; no crea un nuevo perfil ni acceso a expedientes. |
| Portal institucional | M14 SegurIA Business | Da soporte al gestor y sus datos agregados; no expone registros personales. |
| Operación de SegurIA | M15 Administración | Herramientas del perfil administrador y supervisión de la plataforma. |
| Integraciones técnicas | M16 Integraciones | Soporte para Resend y los tres workflows n8n; no es un módulo comercial para el asegurado. |

La matriz técnica y su evidencia están en `docs/arquitectura/08-arquitectura.md` y `docs/arquitectura/10-plan-implementacion.md`. «Implementado» localmente no significa desplegado ni validado institucionalmente; README y cronograma conservan esas diferencias.

## Ocho agentes

Se mantienen PolicyReader, CoverageAI, ExclusionAI, CostAdvisor, ClaimAssistant, DocumentCheck, FinancialInsights y SeguroChat con los objetivos de RF-29–RF-36. El modelo de interacción de dos grupos se entiende así:

- **Interacción directa o guiada:** CostAdvisor y ClaimAssistant reciben contexto mediante una acción guiada; SeguroChat recibe mensajes conversacionales.
- **Procesamiento interno:** PolicyReader, CoverageAI, ExclusionAI, DocumentCheck y FinancialInsights procesan eventos o datos propios del flujo de póliza, trámite o finanzas y entregan sus resultados a las pantallas correspondientes.

Esta división de dos grupos es compatible con las tres clases funcionales de ADR 0038: los híbridos guiados son acciones directas guiadas; SeguroChat es conversacional; los cinco restantes son internos. M05 presenta el catálogo y enlaza acciones sin reemplazar disparadores automáticos ni duplicar reglas de negocio. La ficha completa de entrada, salida, proveedor y protección está en `docs/agentes/catalogo-funcional-ocho-agentes.md`.

Los agentes orientan y procesan información. No inventan condiciones, no toman decisiones oficiales de cobertura y no aprueban ni presentan reclamos. El contenido documental se trata como datos, con citas verificables o abstención cuando falten fuentes.

## Decisiones y límites de la versión actual

- Se conserva DeepSeek como único proveedor de modelo; configuración deshabilitada/simulada sigue respetándose y no se afirma validación real de la versión actual.
- Resend y los tres workflows n8n se mantienen dentro del alcance, sujetos a la configuración y pruebas ya documentadas.
- El análisis usa PDF con texto extraíble. **OCR queda para una versión futura**, conforme a la decisión de la responsable del 11 de diciembre y ADR 0013; no se instala ni implementa por esta alineación.
- SegurIA no emite, vende, modifica o renueva seguros; no tramita, aprueba ni paga reclamaciones; no diagnostica; no coordina asistencia real; no se integra directamente con bancos o aseguradoras ni garantiza cobertura.
- Se mantienen como evolución comercial futura las operaciones empresariales avanzadas para corredurías, gestión de clientes/empleados, procesamiento de reembolsos, aprobaciones, pagos, integraciones con aseguradoras, comparación comercial, WhatsApp y voz.

## Estado de evidencia

Este marco fija dirección de producto; no declara completos los módulos. El estado real por módulo, las pruebas y brechas se consultan en README, el plan de implementación y el cronograma con corte 2026-12-11. La aprobación académica de cambios al texto de RF/HU sigue pendiente; el anteproyecto original no se modifica.
