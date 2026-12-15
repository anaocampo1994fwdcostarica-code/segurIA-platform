# SEGURIA — REDISEÑO VISUAL INTEGRAL DEL PORTAL DEL ASEGURADO E INTEGRACIÓN DE LOS OCHO AGENTES

## 1. Objetivo principal

Rediseñar las interfaces del portal del asegurado de SegurIA siguiendo fielmente las imágenes de referencia visual adjuntas.

Quiero que SegurIA tenga la apariencia de una plataforma profesional de seguros, moderna, intuitiva, limpia, ordenada y fácil de utilizar por personas que no tienen conocimientos técnicos sobre seguros ni inteligencia artificial.

No quiero una plataforma que parezca un conjunto de fichas, tarjetas independientes o formularios técnicos para ejecutar agentes.

Las imágenes adjuntas constituyen la referencia visual aprobada para la implementación.

No entregar únicamente propuestas, diagnósticos o recomendaciones. Implementar los cambios directamente en el proyecto.

## 2. Identidad visual obligatoria

Conservar la identidad corporativa de SegurIA.

**Paleta Ocean Breeze:**

- Azul principal: #07075C.
- Azul secundario: #0077AA.
- Turquesa: #00B4D4.
- Celeste: #90E0EF.
- Celeste claro: #CAF0F8.
- Blanco: #FFFFFF.

Mantener las tipografías corporativas Manrope e Inter según el sistema de diseño existente.

Conservar el logotipo oficial, menú lateral azul oscuro, encabezado, perfil del usuario y controles de accesibilidad.

Aplicar los siguientes criterios:

- Fondo blanco en el área principal.
- Diseño abierto, continuo y minimalista.
- Eliminar tarjetas y fichas innecesarias.
- Eliminar sombras decorativas excesivas.
- Utilizar líneas divisorias delgadas y discretas.
- Utilizar iconos lineales coherentes.
- Organizar la información mediante tablas, columnas, pestañas y secciones.
- Utilizar celeste claro para elementos seleccionados.
- Reservar los colores de estado para información relevante.
- Mantener tamaños de títulos, botones, campos e iconos consistentes.
- Evitar espacios vacíos excesivos.
- Aprovechar todo el ancho disponible del área de contenido.
- Evitar textos cortados, desbordamientos y desplazamientos horizontales generales.
- Mantener una jerarquía visual clara.

No eliminar los bordes funcionales de campos, botones, selectores o visores de documentos.

Crear o reutilizar componentes compartidos para garantizar que todos los módulos mantengan el mismo diseño.

## 3. Arquitectura de navegación

Conservar la navegación funcional del portal.

### General

- Inicio.

### Mis seguros

- Analizar mi póliza.
- Mis beneficios.
- Estimar costos.

### Mis trámites

- Preanálisis de cobertura.
- Mis reembolsos.
- Mis documentos.

### Servicios

- Red de atención.
- Mis finanzas.
- Asistencias.

### Orientación

- Agentes IA.
- SeguroChat.
- Centro de ayuda.

### Cuenta

- Mi cuenta.
- Privacidad.

Mantener las funcionalidades existentes de notificaciones, cierre de sesión y contracción del menú.

El apartado Agentes IA debe utilizar un menú desplegable compacto con los ocho agentes y nombres comprensibles en español.

No duplicar funcionalidades que ya existen en otros módulos. Cuando un agente tenga una interfaz funcional existente, reutilizarla o enlazarla conservando el contexto.

## 4. Rediseño del catálogo de agentes

Eliminar el diseño actual basado en tarjetas individuales con explicaciones técnicas de entrada, salida y momento de ejecución.

Sustituirlo por un directorio de herramientas organizado mediante filas horizontales.

Cada fila debe contener:

- Icono representativo.
- Nombre comprensible de la herramienta.
- Nombre técnico del agente en texto secundario.
- Descripción breve de su utilidad.
- Acceso funcional a la herramienta.
- Flecha de navegación.

Agrupar los agentes según su propósito:

**Comprender mi seguro**

- PolicyReader — Analizar mi póliza.
- CoverageAI — Consultar coberturas y beneficios.
- ExclusionAI — Consultar exclusiones.

**Planificar mi atención**

- CostAdvisor — Estimar costos.

**Gestionar mis trámites**

- ClaimAssistant — Orientación de trámites.
- DocumentCheck — Revisar documentos.

**Controlar mis gastos**

- FinancialInsights — Analizar mis finanzas.

**Resolver mis dudas**

- SeguroChat — Asistente de seguros.

El catálogo debe ser sencillo, visualmente ligero y sin fichas.

## 5. Rediseño funcional de los ocho agentes

Los agentes deben funcionar como motores de negocio integrados con las funcionalidades de SegurIA.

No concentrar la ejecución de los ocho agentes exclusivamente dentro de SeguroChat.

Cada agente debe contar con un acceso funcional desde su módulo correspondiente y colaborar con otros agentes cuando el proceso lo requiera.

### 5.1. PolicyReader — Analizar mi póliza

Antes del análisis:

- Mostrar un encabezado sencillo.
- Permitir seleccionar o arrastrar el PDF.
- Mostrar documentos previamente registrados.
- Permitir consultar análisis anteriores.
- Incluir un botón principal «Analizar mi póliza».

Después del análisis, presentar:

- Información general de la póliza.
- Aseguradora.
- Producto contratado.
- Número de póliza.
- Vigencia.
- Estado de confirmación.

Organizar los resultados mediante pestañas:

- Resumen.
- Coberturas y beneficios.
- Límites y costos.
- Exclusiones.
- Cómo usar mi seguro.

Mostrar explicaciones prácticas y comprensibles, fuentes contractuales y accesos a los módulos relacionados.

No volver a procesar el PDF innecesariamente.

Verificar el procesamiento completo de la póliza de demostración de 39 páginas, sin truncamiento silencioso.

### 5.2. CoverageAI — Consultar coberturas y beneficios

Seguir la referencia visual de Mis beneficios.

Mostrar:

- Selector de póliza.
- Buscador de beneficios.
- Filtros por categoría.
- Resumen de beneficios identificados.
- Tabla de coberturas.

Columnas de la tabla:

- Beneficio.
- Descripción.
- Límite.
- Porcentaje de cobertura.
- Ver detalle.

Al seleccionar un beneficio, mostrar un panel de detalle con:

- Qué cubre.
- Cómo utilizarlo.
- Condiciones aplicables.
- Cantidad de sesiones, cuando corresponda.
- Saldo confirmado o estimado, cuando exista información suficiente.
- Proveedores relacionados.
- Fuente contractual.
- Acceso a Estimar costos y Preanálisis de cobertura.

Evitar presentar una cobertura general como aplicable a todos los beneficios cuando el contrato establece porcentajes diferentes.

### 5.3. ExclusionAI — Exclusiones de mi seguro

Crear una interfaz coherente con Mis beneficios.

Mostrar un buscador y filtros para:

- Exclusiones.
- Restricciones.
- Periodos de espera.
- Excepciones.
- Condiciones especiales.

Presentar los resultados en una tabla o lista expandible.

Cada resultado debe explicar:

- Qué servicio o situación está restringido.
- En qué circunstancias aplica.
- Si existe alguna excepción documentada.
- Qué debe verificar el asegurado.
- Fuente contractual y página.

Evitar respuestas técnicas como «abstención» en la interfaz del cliente. Utilizar mensajes comprensibles como «No encontramos información suficiente en su póliza».

No presentar una exclusión general como aplicable automáticamente a un caso particular.

### 5.4. CostAdvisor — Estimar costos

Implementar el diseño de la imagen de referencia de Estimar costos.

Organizar la pantalla en dos secciones principales:

**Datos de la estimación**

- Póliza.
- Servicio médico.
- Especialidad.
- Proveedor.
- Modalidad dentro o fuera de la red.
- Costo estimado.
- Fecha de atención, cuando corresponda.

Botón principal: «Calcular estimación».

**Resultado de la estimación**

Mostrar indicadores horizontales sin tarjetas:

- Costo del servicio.
- Monto que podría cubrir el seguro.
- Monto estimado que pagaría el asegurado.
- Deducible, copago o coaseguro aplicable.

Incluir una explicación sencilla del cálculo.

Cuando exista información suficiente, mostrar cuántas consultas o sesiones podría utilizar el asegurado.

Agregar accesos a:

- Red de atención.
- Condiciones de la póliza.
- Nueva estimación.

Utilizar cálculos deterministas. No permitir que el modelo de lenguaje invente montos, tarifas o porcentajes.

### 5.5. ClaimAssistant — Orientación de trámites

Integrar este agente principalmente con Preanálisis de cobertura, Mis reembolsos y Asistencias.

Utilizar un diseño guiado por pasos numerados:

1. Información del servicio.
2. Requisitos y documentos.
3. Resultado y próximos pasos.

Mostrar explicaciones sobre:

- Cómo utilizar el seguro.
- Cuándo solicitar autorización previa.
- Qué documentos necesita.
- Cómo preparar un reembolso.
- Dónde presentar el trámite.
- Qué información debe confirmar con la aseguradora.

El resultado debe ser orientativo.

No presentar un preanálisis como autorización oficial ni simular que un trámite fue enviado a una aseguradora cuando no existe esa integración.

### 5.6. DocumentCheck — Revisar mis documentos

Seguir la referencia visual de Mis documentos.

Organizar el módulo mediante:

- Barra superior de búsqueda y filtros.
- Botón «Cargar documento».
- Tabla de documentos a la izquierda.
- Visor de documentos a la derecha.

Mostrar nombre, tipo, fecha, estado y acciones disponibles.

Conservar las funcionalidades existentes:

- Carga de PDF e imágenes admitidas.
- Selección múltiple.
- Clasificación.
- Asociación con trámites.
- Reordenamiento de documentos y páginas.
- Rotación de páginas.
- Exclusión de páginas del PDF consolidado.
- Vista previa.
- Unificación en un solo PDF.
- Descarga del resultado.
- Conservación de los originales.

Al seleccionar varios documentos, mostrar una barra de acciones contextuales.

La edición de páginas debe abrirse en una sección dedicada o panel expandible, evitando una pantalla excesivamente larga.

DocumentCheck debe verificar los requisitos asociados al trámite y explicar cuáles están pendientes, asociados o necesitan revisión.

No afirmar que la aseguradora ha aceptado oficialmente los documentos.

### 5.7. FinancialInsights — Mis finanzas

Rediseñar este módulo siguiendo la misma línea visual del dashboard aprobado.

Mostrar indicadores horizontales sin tarjetas:

- Gastos médicos registrados.
- Montos solicitados.
- Reembolsos recibidos.
- Montos aprobados pendientes de recibir.
- Gasto personal de bolsillo, cuando pueda calcularse.

Incluir:

- Gráfico de evolución mensual.
- Distribución de gastos por categoría.
- Historial de movimientos.
- Filtros por periodo, póliza y moneda.
- Explicaciones financieras comprensibles.

Permitir seleccionar los indicadores y navegar a los registros correspondientes.

Diferenciar los montos solicitados de los gastos efectivamente pagados.

No inventar movimientos para completar gráficos ni sumar monedas diferentes.

### 5.8. SeguroChat — Asistente de seguros

Mantener SeguroChat como agente conversacional independiente.

Debe contar con una interfaz limpia, similar a una aplicación moderna de mensajería.

En la página completa:

- Historial de conversaciones a la izquierda.
- Conversación en el área principal.
- Selector compacto de póliza.
- Botón de nueva conversación.
- Campo de escritura fijo en la parte inferior.
- Botón de envío.
- Fuentes consultadas en secciones expandibles.

En la versión flotante:

- Mantener el icono de conversación encima del botón de accesibilidad.
- Evitar superposición entre ambos botones.
- Permitir cerrar o minimizar el chat.
- Mantener el campo de escritura siempre visible.
- Evitar que el contenido se desborde.
- Mostrar sugerencias iniciales breves, sin tarjetas grandes.

No utilizar SeguroChat como sustituto de las interfaces funcionales de los otros siete agentes.

Puede consultar resultados previamente almacenados o colaborar con otros agentes mediante el motor existente cuando sea necesario.

Mostrar la autorización de procesamiento con IA de manera compacta después de que el usuario haya otorgado su consentimiento. Mantener la posibilidad de consultarlo y revocarlo.

## 6. Rediseño de los módulos complementarios

### Mis reembolsos

Seguir la imagen de referencia adjunta.

Utilizar una tabla principal con filtros por estado, periodo y servicio.

Al seleccionar un reembolso, abrir un panel lateral con:

- Información del trámite.
- Montos registrados.
- Estado.
- Fechas.
- Documentos asociados.
- Historial.
- Acciones disponibles.

Utilizar «Registrar reembolso» si la plataforma únicamente permite el seguimiento personal y no realiza el envío oficial a la aseguradora.

### Red de atención

Utilizar un directorio profesional con buscador y filtros compactos.

Mostrar proveedores mediante filas o tablas con:

- Nombre.
- Especialidad.
- Provincia.
- Cantón.
- Distrito, cuando esté disponible.
- Modalidad de atención.
- Tarifa publicada, cuando exista.
- Contacto.
- Ver detalle.

No inventar proveedores, tarifas, convenios ni datos de contacto.

### Asistencias

Organizar las asistencias por categoría mediante listas expandibles.

Mostrar qué servicio puede utilizar el asegurado, cómo acceder, condiciones, teléfonos y pasos correspondientes.

### Centro de ayuda

Utilizar categorías, buscador y preguntas frecuentes expandibles.

Evitar tarjetas grandes con información repetitiva.

## 7. Dashboard del asegurado

Conservar el dashboard visual aprobado anteriormente.

No sustituirlo por un directorio de accesos.

Mantener:

- Banner de bienvenida.
- Indicadores horizontales.
- Gráfico de gastos y reembolsos.
- Gráfico circular de estados de reembolsos.
- Pólizas activas.
- Reembolsos recientes.
- Acceso a SeguroChat.

El banner debe ocupar exactamente el ancho disponible del contenido y alinearse con las demás secciones.

Utilizar líneas divisorias discretas, fondo blanco y distribución equilibrada.

Todos los indicadores y estados deben permitir navegar a los módulos correspondientes, aplicando los filtros adecuados.

El nombre del asegurado debe provenir de la sesión autenticada. No escribir nombres directamente en los componentes.

Utilizar la póliza y los registros de demostración existentes, sin copiar valores ilustrativos de las imágenes.

## 8. Integración real de los agentes

Verificar los ocho agentes de manera individual.

Para cada agente identificar:

- Módulo donde se utiliza.
- Evento o acción que lo activa.
- Datos de entrada.
- Fuente de información.
- Herramientas utilizadas.
- Lógica de negocio.
- Resultado estructurado.
- Persistencia.
- Resultado visible para el usuario.
- Colaboración con otros agentes.
- Manejo de errores.
- Registro de ejecución.

Reutilizar el motor de agentes existente.

No crear agentes duplicados, servicios paralelos ni interfaces que únicamente simulen resultados.

No ejecutar IA automáticamente al abrir una página.

Los resultados deben compartir las mismas fuentes contractuales y respetar la vigencia, propiedad de la póliza y permisos del usuario.

Mantener la supervisión técnica de los agentes en el perfil del superadministrador.

## 9. Experiencia de usuario y diseño responsive

Verificar todas las pantallas en resoluciones de:

- 1920 px.
- 1440 px.
- 1366 px.
- 1024 px.
- 768 px.
- 390 px.
- 360 px.

En escritorio, aprovechar el ancho disponible.

En dispositivos móviles, reorganizar columnas, tablas, formularios y paneles sin perder funcionalidades.

Mantener accesibilidad mediante navegación por teclado, etiquetas de campos, contraste adecuado, indicadores de foco y compatibilidad con el control de accesibilidad existente.

No resolver problemas de distribución reduciendo excesivamente el tamaño del texto.

## 10. Validación visual obligatoria

Antes de modificar cada módulo, identificar sus componentes, estilos y funcionalidades existentes.

Después de implementarlo:

1. Abrir la aplicación real en el navegador.
2. Iniciar sesión con el asegurado de demostración.
3. Navegar al módulo.
4. Comparar visualmente el resultado con la imagen adjunta.
5. Corregir diferencias de distribución, tipografía, alineación, colores, tamaños y espaciado.
6. Probar botones, filtros, formularios y navegación.
7. Verificar la persistencia de los resultados.
8. Capturar la pantalla completa.
9. Verificar su comportamiento en móvil.

No declarar completado un módulo únicamente porque compila o porque pasan las pruebas unitarias.

La aprobación requiere evidencia visual del navegador autenticado.

Si una referencia contiene información ilustrativa o una funcionalidad no disponible, conservar su estructura visual y utilizar exclusivamente los datos y capacidades verificadas del sistema.

## 11. Orden de implementación

Trabajar por bloques para evitar regresiones:

**Bloque 1:** sistema visual compartido, encabezados, tablas, botones, formularios y líneas divisorias.

**Bloque 2:** catálogo de agentes, PolicyReader, CoverageAI y ExclusionAI.

**Bloque 3:** CostAdvisor, ClaimAssistant y Preanálisis de cobertura.

**Bloque 4:** DocumentCheck, Mis documentos y Mis reembolsos.

**Bloque 5:** FinancialInsights, Mis finanzas y dashboard.

**Bloque 6:** SeguroChat, Red de atención, Asistencias y Centro de ayuda.

**Bloque 7:** pruebas funcionales, visuales, responsive y validación integral.

Finalizar y verificar cada bloque antes de continuar con el siguiente.

## 12. Restricciones

- Trabajar exclusivamente sobre la rama Ana.
- Conservar los cambios existentes.
- Utilizar frontend local en el puerto 5173 y backend manual en el puerto 3001.
- No modificar innecesariamente el esquema de base de datos.
- No ejecutar migraciones sobre bases no verificadas sin autorización.
- No eliminar funcionalidades existentes para simplificar el diseño.
- No eliminar usuarios, pólizas, documentos ni registros.
- No inventar datos para reproducir las imágenes.
- No modificar condiciones contractuales.
- Mantener AI_REAL_EXECUTION=off durante las pruebas automatizadas.
- No realizar llamadas reales a DeepSeek sin autorización.
- No modificar Supabase remoto.
- No desplegar en Render.
- No realizar push, merge ni cambios de rama.
- No incorporar dependencias nuevas sin justificar su necesidad.
- Mantener los controles de privacidad, autenticación y autorización.

## 13. Commits obligatorios

Realizar commits locales incrementales mediante Conventional Commits.

Separar los cambios visuales, funcionales y de pruebas cuando corresponda.

Ejemplos:

- refactor(ui): unifica el sistema visual del portal asegurado
- feat(agents): rediseña el directorio de herramientas
- feat(policies): mejora la presentación del análisis contractual
- feat(coverage): rediseña coberturas y exclusiones
- feat(costs): mejora la interfaz de estimación
- feat(claims): integra orientación de trámites
- feat(documents): rediseña la gestión documental
- feat(finances): mejora la visualización financiera
- feat(chat): simplifica la experiencia conversacional
- test(e2e): valida los módulos del asegurado
- docs: registra la validación visual y funcional

No crear commits vacíos ni incluir credenciales, archivos privados o cambios ajenos al alcance.

## 14. Entrega final

Entregar:

- Capturas reales de cada módulo implementado.
- Comparación entre la referencia visual y el resultado.
- Estado funcional de los ocho agentes.
- Matriz de integración entre agentes y módulos.
- Funcionalidades comprobadas.
- Resultados de pruebas.
- Validación responsive.
- Archivos modificados.
- Hashes de los commits.
- Limitaciones y pendientes reales.

Clasificar cada módulo como:

- Completado y comprobado.
- Implementado sin validación integral.
- Parcial.
- Pendiente.

No afirmar que el rediseño está terminado si existen diferencias visuales importantes, botones sin funcionamiento o agentes sin integración comprobada.

**Resultado esperado:** un portal de seguros profesional, uniforme, intuitivo y funcional, fiel a las referencias visuales adjuntas, sin fichas innecesarias y con ocho agentes que operen como verdaderos motores de negocio.