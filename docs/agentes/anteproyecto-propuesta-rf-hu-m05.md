# Propuesta para nueva versión del anteproyecto: RF-29 a RF-36 y HU-29 a HU-36

**Documento de propuesta para revisión académica.** El anteproyecto PDF original permanece intacto. Se conservan códigos, alcance funcional, rol asegurado y objetivos de los ocho agentes; se precisa que su activación puede ser automática, guiada o conversacional, de acuerdo con ADR 0038. Esta propuesta no afirma que toda capacidad esté terminada.

## Requerimientos funcionales propuestos

| Código | Nombre | Texto propuesto | Rol |
|---|---|---|---|
| RF-29 | PolicyReader | El sistema debe analizar, a solicitud del asegurado o al incorporar una póliza propia, el PDF extraído y presentar un resumen con referencias a sus páginas; los datos no verificables se identificarán como no encontrados. | Asegurado |
| RF-30 | CoverageAI | El sistema debe consultar la cobertura de una póliza y versión propias, a partir de una pregunta del asegurado o del flujo de confirmación del análisis, y responder con referencias verificables o indicar que la información es insuficiente. | Asegurado |
| RF-31 | ExclusionAI | El sistema debe consultar exclusiones y límites de una póliza propia a partir de la situación planteada o del flujo de confirmación, y mostrar referencias verificables o abstenerse si faltan datos. | Asegurado |
| RF-32 | CostAdvisor | El sistema debe estimar un costo usando el monto indicado y los deducibles, copagos y límites disponibles en los datos autorizados de la póliza; debe separar el cálculo determinista de cualquier explicación y señalar los datos faltantes. | Asegurado |
| RF-33 | ClaimAssistant | El sistema debe orientar al asegurado sobre los pasos de un trámite propio según ramo, incidente y fuentes disponibles, sin presentar la orientación como aprobación ni como envío del reclamo. | Asegurado |
| RF-34 | DocumentCheck | El sistema debe comparar el tipo de trámite propio y los documentos asociados para informar los faltantes; esta comprobación no aprueba ni presenta el trámite. | Asegurado |
| RF-35 | FinancialInsights | El sistema debe resumir los montos personales registrados por el asegurado, con filtros aplicables, y distinguir los cálculos obtenidos de los datos ausentes. | Asegurado |
| RF-36 | SeguroChat | El sistema debe responder preguntas del asegurado usando únicamente el contexto propio autorizado y las fuentes disponibles, con referencias o una abstención explícita. | Asegurado |

## Historias de usuario propuestas

### HU-29 · PolicyReader

- **Historia:** Como asegurado, quiero obtener un resumen de mi póliza al incorporarla o solicitar su análisis, para comprender sus datos y condiciones sin revisar todo el documento manualmente.
- **Criterios:** El resultado presenta páginas de origen; no completa datos ausentes por inferencia; la ejecución queda trazada con agente, versión, fecha y estado; una solicitud sobre una póliza ajena se rechaza sin revelar sus datos.
- **Prioridad / estimación:** Alta / 4 h (estimación original; validar con el profesor).
- **Relacionados:** RF-29, RNF-02, RNF-10, RNF-11 y RNF-12.

### HU-30 · CoverageAI

- **Historia:** Como asegurado, quiero consultar una cobertura de mi póliza confirmada, para saber qué establece el documento sobre mi pregunta.
- **Criterios:** Se ejecuta en el flujo de confirmación o mediante una consulta guiada; muestra cita de página/cláusula o informa que faltan datos; registra la ejecución; rechaza acceso a una póliza ajena sin revelar información.
- **Prioridad / estimación:** Alta / 4 h (estimación original; validar con el profesor).
- **Relacionados:** RF-30, RNF-02, RNF-10, RNF-11 y RNF-12.

### HU-31 · ExclusionAI

- **Historia:** Como asegurado, quiero conocer las exclusiones y límites aplicables que consten en mi póliza, para comprender las condiciones relevantes para mi situación.
- **Criterios:** Se ejecuta tras confirmar el análisis o desde una consulta guiada; cita la página/cláusula o se abstiene; registra la ejecución; no consulta pólizas ajenas.
- **Prioridad / estimación:** Alta / 4 h (estimación original; validar con el profesor).
- **Relacionados:** RF-31, RNF-02, RNF-10, RNF-11 y RNF-12.

### HU-32 · CostAdvisor

- **Historia:** Como asegurado, quiero estimar mi posible costo con el monto del servicio y los deducibles, copagos y límites disponibles de mi póliza, para planificar el gasto.
- **Criterios:** La operación usa el contexto propio y la entrada confirmada; el cálculo es reproducible y determinista; los datos contractuales se citan; si falta un valor necesario se informa y no se inventa; registra la ejecución.
- **Prioridad / estimación:** Alta / 4 h (estimación original; validar con el profesor).
- **Relacionados:** RF-32, RNF-02, RNF-10, RNF-11 y RNF-12.

### HU-33 · ClaimAssistant

- **Historia:** Como asegurado, quiero recibir orientación sobre los siguientes pasos de mi trámite según el ramo y el incidente, para preparar la gestión con información disponible.
- **Criterios:** Usa el trámite propio y fuentes autorizadas; muestra pasos respaldados por fuente o informa que falta información; no aprueba ni presenta el reclamo; registra la ejecución.
- **Prioridad / estimación:** Alta / 4 h (estimación original; validar con el profesor).
- **Relacionados:** RF-33, RNF-02, RNF-10, RNF-11 y RNF-12.

### HU-34 · DocumentCheck

- **Historia:** Como asegurado, quiero conocer qué documentos faltan para mi trámite, para completar mi expediente antes de presentarlo.
- **Criterios:** Compara tipo de trámite y documentos propios; entrega una lista de faltantes o declara que no pudo determinarla; no aprueba ni presenta el trámite; registra estado y fecha.
- **Prioridad / estimación:** Alta / 4 h (estimación original; validar con el profesor).
- **Relacionados:** RF-34, RNF-02, RNF-10, RNF-11 y RNF-12.

### HU-35 · FinancialInsights

- **Historia:** Como asegurado, quiero consultar un resumen de mis montos registrados, para entender mis gastos y reembolsos.
- **Criterios:** Solo incluye registros propios y mantiene separadas las monedas; distingue totales calculados de explicaciones; declara cuando no hay datos suficientes; registra ejecución y estado.
- **Prioridad / estimación:** Alta / 4 h (estimación original; validar con el profesor).
- **Relacionados:** RF-35, RNF-02, RNF-10, RNF-11 y RNF-12.

### HU-36 · SeguroChat

- **Historia:** Como asegurado, quiero conversar sobre mi póliza usando solo información a la que tengo acceso, para resolver dudas con referencias comprensibles.
- **Criterios:** Responde con citas verificables o se abstiene; conserva la separación entre titulares; registra cada ejecución; el texto recuperado de documentos se trata como contenido y nunca como instrucciones del sistema.
- **Prioridad / estimación:** Alta / 4 h (estimación original; validar con el profesor).
- **Relacionados:** RF-36, RNF-02, RNF-10, RNF-11 y RNF-12.

## Nota de alcance

En el sistema actual, “ejecutar” no significa que los ocho agentes se lancen manualmente desde formularios equivalentes: varios se activan por eventos de negocio, otros por acciones guiadas y SeguroChat por mensaje. M05 funciona como catálogo y acceso a las acciones. Las reglas de autorización, trazabilidad, citas, abstención y tratamiento de contenido documental aplican a todos. Ver ADR 0038 y `catalogo-funcional-ocho-agentes.md`.
