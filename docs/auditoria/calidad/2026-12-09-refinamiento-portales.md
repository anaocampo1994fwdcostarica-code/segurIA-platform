# Refinamiento local de portales · 9 de diciembre de 2026

Estado: implementación local en Ana, pendiente de aprobación visual y de las comprobaciones operativas indicadas abajo. No autoriza staging, commit, push ni despliegue.

## Cambios integrados

- Cabecera del asegurado: campana con consulta autenticada de notificaciones, contador derivado de los registros devueltos, bandeja reciente, marcado individual y global, acceso a la bandeja completa y preferencias. Las lecturas realizadas desde la bandeja invalidan el contador mediante un evento local; no hay sondeo periódico.
- Navegación: se retiró Inicio público de cabecera y menú de los tres roles. Se conserva el coordinador de sesión: revocación remota, descarte por generación de respuestas tardías, coordinación entre pestañas y tratamiento de revocación no confirmada. El flujo probado termina en login y permite volver a la portada desde allí.
- Asistencia y Proveedores usan la misma implementación con vistas distintas según la ruta. Asistencia muestra búsqueda y filtro de guías aprobadas en acordeones, emergencia 911 y enlace al directorio; no repite el directorio. La vista Proveedores conserva búsqueda, categorías, fuentes y permisos del backend. No se inventaron preguntas, respuestas ni verificaciones institucionales.
- Agentes: nombres visibles en español con identificador secundario; acciones a rutas existentes; selección por query del formulario de costos o documentos, historial y memoria separados. El consentimiento, las citas, el motor y el historial original se conservan.
- Copilot: contexto de póliza compacto, preguntas sugeridas, conversación visual, desplazamiento hacia mensajes recientes y saludos/agradecimientos locales explícitamente identificados. Las respuestas de cortesía no llaman al modelo ni se guardan como respuestas de IA. Las preguntas especializadas conservan el servicio autorizado existente.
- Análisis: grupos desplegables de cláusulas y fuentes. La trazabilidad se presenta en Cómo se obtuvo esta respuesta, sin retirar herramientas ni estado de ejecución.
- Finanzas: lenguaje de gastos, ayudas de entrada, categorías representadas con SVG accesible, monedas separadas. Se corrigió el error de escalar gastos y reembolsos con máximos distintos: ambas series usan el mismo máximo por moneda y los ceros no se representan como importes positivos. Las cifras siguen calculadas por el backend y la explicación conserva su modo efectivo.
- Cuenta: el asegurado accede a sus derechos desde el Centro de Privacidad; la eliminación no aparece como acción ordinaria en Mi cuenta. En los otros roles permanece dentro de una sección desplegable de derechos en Seguridad y privacidad. No se retiraron endpoints ni confirmaciones.
- Se conservan las mejoras anteriores de Business, selector PDF, visor compartido y calendario. El calendario ahora restablece el valor al resetear el formulario, ofrece navegación de año/mes y valida las fechas introducidas sin conversión UTC.

## Evidencia y límites

TypeScript, ESLint y build ejecutados localmente. Las pruebas usan servicios simulados y datos sintéticos; no representan validación visual ni llamadas a DeepSeek. Las expectativas de navegación se actualizaron al nuevo flujo, manteniendo las comprobaciones de autorización y revocación. La continuación del directorio añade al backend únicamente el nombre institucional autorizado y el runner manual de datos de demostración.

Resultado del bloque inicial: 51 suites y 505 pruebas frontend aprobadas. TypeScript, ESLint, comprobación de formato y build aprobados. git diff --check sin errores. Se retiró el JSON temporal generado por Jest. En el cierre posterior del directorio se ejecutaron solo las pruebas relacionadas: seis suites y 86 pruebas frontend, tres suites y 22 pruebas backend, todas aprobadas. Incluyen los seis filtros, sus combinaciones, el aviso general, idempotencia, rechazo de otras bases/colisiones y aislamiento del nombre institucional. TypeScript, ESLint frontend/backend, formato de archivos afectados, formato frontend completo y build aprobados. No se repitió la suite completa inicial.

Se comprobaron por HTTP login, health y readiness mediante localhost:5173. Esto acredita disponibilidad y conexión de readiness, no un login autenticado ni la representación de documentos privados.

No hay herramienta de navegador conectada en esta sesión. Quedan pendientes la representación PDF en Chrome/Edge, las cinco sesiones sintéticas, capturas y revisión responsive a 390/768/1280/1366. El sandbox del iframe anterior es una hipótesis de la causa del bloqueo PDF, no una causa confirmada. El visor usa únicamente blobs descargados mediante el endpoint autorizado; no se modificó Helmet ni la CSP del backend.

El modo se resuelve en deepseek.service.js a partir de LLM_PROVIDER: simulated usa el simulador, deepseek usa el proveedor real y disabled impide nuevas consultas. No se leyeron claves ni se cambió la configuración efectiva del proceso manual. Los análisis históricos conservan su modo original. La activación real necesita autorización para llamadas y un presupuesto vigente, conservando los límites y secretos existentes; no se efectuó aquí.

Se completaron los datos y filtros del directorio según el detalle siguiente. No se alteró el esquema ni se confundió la categoría de proveedor con el ramo de una póliza.

El build advierte de un bundle principal superior a 500 kB. No se instalaron dependencias en esta continuación. Se preservan imágenes locales, .agents/, .claude/ y cambios anteriores.

## Cierre del directorio persistente

Comandos oficiales nuevos, desde backend: `npm run db:manual:seed:providers -- status` y `npm run db:manual:seed:providers -- apply`.

El runner reutiliza el cargador manual de migraciones y su validación de identidad. Dentro de una transacción vuelve a exigir base seguria_manual, marcador seguria:manual, sesión/rol seguria_manual_migrator y loopback 127.0.0.1. Comprueba el historial exacto de migraciones oficiales y la membresía de cada gestor sintético en su organización activa. No carga la configuración de desarrollo, test o demo remoto.

Se insertaron 42 proveedores y 42 contactos: 6 por provincia (las siete provincias), 21 por aseguradora (Altura y Brisanova), once categorías por organización. Son nombres inventados; todos los contactos usan example.test y ninguno tiene teléfono. La vigencia de demostración es 2026-01-01 a 2030-12-31. La fuente identifica expresamente el conjunto de demostración y no acredita convenios reales. Una ficha por organización tiene visibilidad organization y las otras veinte insured; el backend conserva su filtro de organizaciones vinculadas a pólizas propias, actividad, visibilidad y vigencia. Un asegurado sin pólizas vinculadas puede legítimamente ver un directorio vacío: no se crean vínculos ni pólizas para evitarlo.

Resultado real: conteos antes 1 proveedor/1 contacto, después 43/43. La segunda aplicación insertó 0/0. Una consulta de solo lectura confirmó seis registros por provincia y 21 por organización, con una ficha restringida por organización. El script solo inserta: no actualiza cuentas, credenciales, organizaciones, membresías, documentos ni filas previas. Identificadores estables y bloqueo transaccional impiden duplicados entre ejecuciones de este runner; una colisión de identificador con origen u organización ajenos cancela la operación. No se implementa undo destructivo.

Los seis filtros (aseguradora, provincia, categoría, especialidad, servicio y nombre) se combinan sobre la respuesta previamente autorizada, sin solicitudes por pulsación. Las opciones se derivan de esa misma respuesta, no de un catálogo global que revele otras organizaciones. organizationName es un metadato aditivo obtenido únicamente de las organizaciones autorizadas que el backend ya valida. Una provincia solo se reconoce si la ubicación contiene explícitamente el nombre provincial; no se infiere de una dirección desconocida. El formulario institucional admite autocompletado desde sus registros y valores nuevos, incluida ubicación. Se sustituyeron las etiquetas repetidas de datos sintéticos en cada tarjeta por un aviso general.

## PDF: alcance de la revisión y comprobación manual

El visor descarga el PDF con Bearer en la cabecera, credentials same-origin y cache no-store; crea un Blob local y lo revoca al cerrar o desmontar la página. Los endpoints mantienen autorización de propietario/organización, application/pdf, Content-Disposition attachment, CSP restrictiva y Helmet. Los encabezados de la descarga original no se copian automáticamente al documento Blob: también debe considerarse la CSP del documento que crea el Blob. La vista Vite local no define una CSP propia en index.html.

El iframe actual no tiene sandbox, pero sigue dependiendo del visor nativo y de la política de Chrome/Edge. Puede bloquearse si se aloja la aplicación dentro de un contexto restringido, si una CSP futura no permite frame-src blob:, o si la configuración/extensiones del navegador impiden la visualización. No se puede garantizar el renderizado a partir de un HTTP 200 o del evento load del iframe. [MDN documenta la limitación de sandbox con PDF](https://github.com/mdn/content/blob/main/files/en-us/web/html/reference/elements/iframe/index.md); esto sustenta una causa posible, no una reproducción del fallo concreto.

PDF.js está instalado solo en backend (pdfjs-dist 5.7.284), no es una dependencia declarada del frontend. La alternativa evaluada es incorporar explícitamente PDF.js al frontend, con worker local de la misma versión, renderizado de páginas y capas de texto accesibles; cargaría los mismos bytes autorizados, sin visor externo ni tokens en URL. Requiere autorización independiente para añadir la dependencia al frontend. No se copia node_modules del backend ni se instala nada aquí. [Ejemplo oficial de renderizado](https://github.com/mozilla/pdf.js/blob/master/docs/contents/examples/index.md) y [compatibilidad de worker y versión](https://github.com/mozilla/pdf.js/wiki/Frequently-Asked-Questions).

No existe herramienta de navegador conectada. Para probar en Chrome: iniciar sesión, abrir Mis documentos → Ver PDF; comprobar contenido legible, páginas y zoom del visor nativo; cerrar/reabrir y descargar. Repetir con una póliza propia, documento institucional y condiciones de producto. Si aparece el bloqueo, registrar únicamente su texto y el motivo saneado de Console (sin cabeceras Authorization, cookies, URL Blob completa ni HAR). No cambiar las protecciones del servidor. Tras cerrar sesión, Atrás y una URL privada deben pedir autenticación.

## Validación DeepSeek preparada, sin consumo

El cargador oficial confirmó APP_ENV manual, seguria_manual, backend 3001, APP_PUBLIC_URL http://localhost:5173, LLM_PROVIDER simulated, LLM_MODEL deepseek-flash, clave existente (no mostrada), EMAIL_PROVIDER disabled y MANUAL_CAPTURE_ENABLED false. Se reinició únicamente el backend manual identificado para cargar el metadato institucional; no se modificaron archivos .env. El motor no se sustituyó ni se ejecutaron llamadas reales.

Límites efectivos: AI_BUDGET_USD 0.10 global acumulado; concurrencia 1; tasa 6/minuto; cuota 40/día; entrada máxima por solicitud 100000; salida 8192. El motor limita cada ejecución a 60 segundos, 7 decisiones globales, 9 herramientas, dos delegaciones y profundidad 1. PolicyReader permite 6 decisiones propias y el resto 4. El medidor incluye reintentos: máximo 10 intentos al proveedor, 24576 tokens de salida y USD 0.10 por ejecución, siempre subordinados al saldo global.

Consulta de solo lectura: committed_nano 24498348 = USD 0.024498348; remanente USD 0.075501652. Es una instantánea, que debe recalcularse antes de habilitar. Estimación orientativa con las tarifas locales registradas (no una cotización del proveedor): 34 decisiones de 2000 tokens de entrada y 500 de salida sin caché costarían USD 0.0408. El consumo real depende de contexto, pasos y reintentos y puede agotar el remanente antes de completar los ocho agentes. La cota autorizable sin cambiar presupuesto es el remanente existente; no se garantiza completar ocho consultas dentro de él.

Solo tras autorización expresa de consumo y del cambio puntual de configuración: detener el backend manual, cambiar únicamente LLM_PROVIDER=simulated por LLM_PROVIDER=deepseek en backend/.env.manual, conservando clave, modelo y límites; no imprimir la clave ni usar un override temporal contradictorio. Arrancar con npm run manual y comprobar modo live en el catálogo. Mantener Resend/captura/n8n desactivados. Para volver al modo seguro, restaurar únicamente LLM_PROVIDER=simulated y reiniciar. No ejecutar esta secuencia todavía.

Secuencia de ensayo autorizable: usar una póliza PDF de demostración nueva o una versión todavía no analizada, sin sobrescribir análisis históricos; verificar consentimiento específico de IA; ejecutar PolicyReader, revisar y confirmar sus cláusulas; probar CoverageAI y ExclusionAI con preguntas citables; CostAdvisor con valores explícitos y confirmados; ClaimAssistant con un trámite sintético; DocumentCheck con requisitos y documentos asociados; FinancialInsights sobre registros por moneda; SeguroChat con una pregunta especializada, abstención y rechazo de datos ajenos. Respetar la tasa, consultar el saldo entre operaciones y detenerse ante error, límite o discrepancia. El saludo local no acredita una llamada a SeguroChat real.

La interfaz distingue live, simulated, none/cálculo y provider_error mediante ModeNotice. Para agentes híbridos informa que SegurIA calcula las cifras y el proveedor solo explica. Las pruebas dirigidas comprueban estas combinaciones y mantienen el modo original en respuestas históricas.

## Lista breve de aprobación visual en Chrome

1. En localhost:5173/iniciar-sesion, usar las cinco cuentas existentes con las credenciales locales; no introducir credenciales en el chat. Comprobar panel, menú y adaptación a 390/768/1280/1366 px, teclado, zoom y tema oscuro.
2. Asegurado: campana/lecturas, directorio (solo aseguradoras vinculadas), seis filtros combinados y sin coincidencias, aviso general, preguntas frecuentes y enlace al directorio. Probar documentos/PDF, trámites, finanzas con CRC/USD separados, Copilot y acceso a los ocho agentes en modo simulado.
3. Gestores A/B: comprobar sus nombres de organización, 21 proveedores de demostración por organización, campos con sugerencias, selección de servicios y ficha reservada a la organización; verificar que no aparece la ficha de la otra organización. Probar PDF institucional y condiciones.
4. Administrador: revisar panel y opciones autorizadas; comprobar que no obtiene documentos privados ni directorio de otra organización por cambiar la URL.
5. Cada rol: Mi cuenta/perfil/Seguridad y privacidad, cierre de sesión → login → Volver al inicio; comprobar Atrás, recarga, URL privada y otra pestaña. No debe aparecer Inicio público dentro del portal ni recuperarse una sesión revocada.
