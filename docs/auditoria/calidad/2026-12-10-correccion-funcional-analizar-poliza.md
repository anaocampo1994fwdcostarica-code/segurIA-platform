# Corrección funcional de Analizar mi póliza

## Entorno y causa observada

La rama es `Ana`. El frontend en `localhost:5173` reenviaba `/api` al puerto 3000, mientras la instancia manual indicada por el usuario escucha en `127.0.0.1:3001`. El commit `72241f8` cambió el proxy a 3001 y simplificó la pantalla. No se capturó la solicitud fallida original de Valeria, por lo que no se puede atribuir su código HTTP ni confirmar que el desvío del proxy fuera su única causa. No se modificaron sus datos ni se aplicaron migraciones a `seguria_manual`.

## Comprobación sintética

Una cuenta sintética autenticada envió `multipart/form-data` al endpoint real `POST /api/policies` en la aplicación de integración conectada a `seguria_test`. El PDF válido tiene 39 páginas y más de 13 MiB (aproximadamente 13,66 MiB), con contenido adicional dentro de la estructura PDF. La respuesta fue HTTP 201. Se comprobó que el borrador carece de número inventado, que el trabajo documental registra 39 páginas y que el archivo privado leído de almacenamiento coincide byte a byte con el enviado. La primera variante del fixture, con relleno después de `%%EOF`, produjo `ECONNRESET`; se descartó por no representar un PDF válido de ese tamaño.

La prueba existente de PolicyReader de 39 páginas pasó por separado: procesa 39/39, conserva las referencias a las páginas 31, 35 y 39 y recupera los resultados persistidos. Esta prueba usa un PDF pequeño, por lo que todavía falta una prueba única que combine tamaño de 13,66 MiB y ejecución completa de los agentes. No se usó DeepSeek; el proveedor de las pruebas es simulado.

## Estado y límites

El menú y título muestran «Analizar mi póliza»; la lista previa está en «Consultar análisis anteriores». La carga y el procesamiento siguen siendo pasos distintos. No se ha verificado en un navegador autenticado la presentación de los resultados de Valeria, ni la integración completa CoverageAI/ExclusionAI para el PDF grande. No se declara terminado ese flujo. El build de frontend, lint de backend y formato del nuevo test pasaron. La suite `intelligence.test.js` tuvo 13 pruebas aprobadas y dos fallos en gestión de Knowledge (respuesta administrativa sin `articles` y diferencia 403/404); la prueba aislada de 39 páginas pasó.

Para repetir la prueba manual: iniciar la instancia manual en 3001 con `npm run manual:watch` desde `backend`, iniciar Vite en 5173 con `npm run dev` desde `frontend`, abrir `http://localhost:5173/asegurado/polizas`, iniciar sesión, seleccionar el PDF y revisar en DevTools la respuesta de `POST /api/policies`. No iniciar dos servidores en el mismo puerto. Si la instancia manual ya está activa, reiniciarla con su mismo comando para cargar el código actualizado.

La ejecución real de DeepSeek requiere autorización expresa y configuración de `AI_REAL_EXECUTION`, proveedor, credencial y presupuesto según la guía de IA del proyecto. No se estiman llamadas ni consumo sin fijar el documento y la política de segmentación. Mantener `AI_REAL_EXECUTION=off` hasta aprobar una prueba controlada.
