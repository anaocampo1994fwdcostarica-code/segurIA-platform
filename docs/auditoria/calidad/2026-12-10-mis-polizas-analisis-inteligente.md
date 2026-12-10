# Mis pólizas: análisis inteligente — cierre de validación

Fecha: 10 de diciembre de 2026
Rama: `Ana`
Base automatizada: `seguria_test`
Ejecución real de IA: desactivada; las pruebas usan el proveedor simulado.

## Resultado

El flujo de carga y análisis quedó implementado y validado para documentos sintéticos extensos. El análisis contractual conserva las citas comprobables y requiere revisión del asegurado antes de activar cláusulas para otras funciones. Este cierre no certifica que la extracción automatizada cubra todas las condiciones descritas en un contrato real.

## Estado inicial y componentes reutilizados

- La pantalla pedía número de póliza y fechas antes de conservar el PDF.
- La extracción de PDF admite hasta 200 páginas, pero la lectura del agente tenía límites menores y no procesaba el documento por segmentos.
- Ya existían almacenamiento privado, versiones de documentos, PolicyReader, citas por página, revisión y confirmación de cláusulas, consentimiento de IA y cola de agentes.
- Se conservaron esos servicios y el flujo de confirmación; se adaptaron las partes que impedían el alta documental sin datos contractuales conocidos.

## Implementado y comprobado

- La pantalla principal presenta “Analizar mi póliza”, mantiene los cinco ramos, acepta PDF de hasta 15 MB e informa nombre, tamaño, reemplazo o retiro del archivo y páginas cuando el navegador puede leerlas.
- El asegurado puede conservar el documento sin introducir inicialmente número o vigencias. Los datos administrativos se pueden completar después y se muestran como datos editables, separados de las condiciones contractuales.
- La creación/carga ya no inicia eventos automáticos de análisis. La acción explícita inicia PolicyReader solo cuando ya existe consentimiento; de lo contrario se abre el flujo existente de consentimiento y análisis.
- Se rechaza un PDF duplicado para la misma persona asegurada, según su hash documental.
- El análisis divide el PDF en segmentos de hasta 20 páginas y 25.000 caracteres por segmento, con contexto de continuidad entre segmentos. El máximo del análisis es 5 segmentos (100 páginas); se conserva el máximo de extracción del sistema (200 páginas) y el límite de carga (15 MiB). El runtime comparte los límites de llamadas, presupuesto y tiempo entre segmentos.
- La consolidación conserva páginas originales, valida que las citas correspondan a texto de la página citada y elimina duplicados por tipo, página y cita.
- El resultado persistido informa páginas totales, procesadas, sin texto extraíble, pendientes, números de página pendientes, segmentos y motivo de cobertura parcial. Una página sin texto impide presentar el resultado como completo.
- Los documentos contractuales adjuntos y el análisis de expediente usan la misma segmentación. Una abstención se guarda como información insuficiente; una interrupción o respuesta no final se presenta como parcial.
- Se agregó una migración reversible para permitir que una póliza documental en borrador y su versión existan sin número o vigencia confirmados. La reversión se detiene si ya hay filas que dependen de esos valores nulos.

## Prueba de 39 páginas

La prueba sintética de integración usa el endpoint y runtime real con persistencia en `seguria_test` y proveedor simulado. Verificó las 39 páginas y cláusulas con referencias originales posteriores al antiguo límite, incluidas las páginas 31, 35 y 39; recuperó el análisis persistido sin volver a ejecutarlo. No se utilizaron pólizas reales ni DeepSeek.

## Agentes y persistencia

- **PolicyReader:** integrado en carga, análisis segmentado, citas y confirmación humana.
- **CoverageAI y ExclusionAI:** se conserva el disparador existente tras confirmar el análisis; los cambios no hacen que corran al abrir una página o subir un documento.
- **Otros agentes:** el módulo conserva las cláusulas contractuales confirmadas y la evidencia para los consumidores existentes. No se rediseñaron ni se ejecutaron los ocho agentes en paralelo.
- El PDF original continúa bajo el almacenamiento privado existente; el análisis y sus citas se guardan en interacciones y cláusulas por versión. El servicio continúa verificando propiedad y permisos.

## Validaciones ejecutadas

- Backend: 8 suites, 90 pruebas unitarias y de integración aprobadas; incluye prueba sintética de 39 páginas y prevención de duplicados.
- Frontend: `tests/policies-documents.test.tsx`, 10 pruebas aprobadas.
- Migración: `npm run db:test:migrate:status` confirmó que el destino es el entorno `test`; `npm run db:test:migrate` aplicó la nueva migración solo allí.
- Frontend: typecheck, lint y build aprobados.
- Backend: lint aprobado.
- El build de Vite muestra una advertencia de tamaño de bundles mayores a 500 kB; la compilación finaliza correctamente.
- Servidor frontend de desarrollo disponible en `http://127.0.0.1:5173/` (HTTP 200). No se realizó una revisión visual con navegador automatizado. La API local no se inició como parte de esta validación.

## Parcial o pendiente

- **Estructuración contractual exhaustiva:** parcial. PolicyReader conserva evidencia y resultados comprensibles, pero este cambio no implementa una extracción exhaustiva normalizada de todos los campos generales, beneficios, reglas diferenciadas por servicio, tarifas URA, pasos de reembolso y preautorización solicitados.
- **Condiciones contradictorias y jerarquía contractual:** parcial. Los documentos adjuntos pueden analizarse conjuntamente y conservar citas, pero este trabajo no certifica detección exhaustiva ni resuelve precedencia legal entre documentos.
- **PDF escaneado/OCR:** no disponible. No se añade OCR ni un servicio externo; las páginas sin texto quedan identificadas y no se inventa contenido.
- **Matriz ampliada de fallos:** pendiente de validación integral para PDF inválido/protegido, inyección de instrucciones, documentos contradictorios, errores de proveedor y todos los casos cruzados de permisos/versiones enumerados en la solicitud.
- **Calidad de IA real:** no verificable todavía. La validación se hizo exclusivamente con el simulador; `AI_REAL_EXECUTION=off` se mantuvo y no se llamó a DeepSeek.
- **Validación visual:** pendiente de recorrido manual en navegador con la cuenta sintética autorizada. No se modificaron contraseñas ni usuarios.

## Migración y comandos

La migración nueva es `20261222000001-policy-number-draft.js`; quedó aplicada únicamente en `seguria_test`. No se aplicó en `seguria_manual`.

Para ver la interfaz local:

```powershell
cd C:\Users\HP8D3\OneDrive\Desktop\segurIA\seguria-platform\frontend
npm run dev -- --host 127.0.0.1
```

Abrir `http://127.0.0.1:5173/`. La API no estaba corriendo al cerrar esta validación; el inicio de sesión y operaciones conectadas al backend requieren levantar el servicio local con su configuración autorizada.

## Git

Los cambios están en la rama local `Ana`. No se hizo push, merge, rebase ni despliegue.

- `643a38f` — `fix(policy-reader): procesa pólizas extensas por segmentos`
- `ec532ba` — `feat(policies): incorpora carga antes de confirmar datos`
