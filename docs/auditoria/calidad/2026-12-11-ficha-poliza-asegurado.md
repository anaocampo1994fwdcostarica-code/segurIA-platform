# Calidad — ficha de póliza del asegurado

Fecha: 2026-12-11  
Fase: simplificación de la ficha `/asegurado/polizas/:id`

## Cambios

- Se muestran aseguradora, producto, número enmascarado y vigencia; los campos faltantes se completan desde los datos guardados del análisis vigente. Si faltan en ambos lugares, se indica “No consta en el documento”.
- Se añadió el acceso principal “Ver resumen de mi póliza” y un botón “Agregar documento” que abre las opciones avanzadas y lleva al expediente documental.
- Versiones, SHA-256, clasificación, expediente, cláusulas, beneficios y formularios quedaron dentro de “Opciones avanzadas”, cerrado al entrar. La confirmación aparece en un aviso accionable cuando la versión actual está pendiente.
- Se conservaron las rutas y acciones existentes. No se cambiaron configuración de IA, base de datos ni migraciones.

## Verificación

- Pruebas focalizadas de ficha y cláusulas: 16 pasaron.
- Suite frontend: 67 suites pasaron y 1 falló; 667 pruebas pasaron y 1 falló. El fallo está en `tests/phase-7-8-dashboards.test.tsx`, caso “M06 presenta fuentes, pólizas, contactos y filtros del directorio”: esperaba una llamada con un argumento y recibió además `{ service: undefined }`. No corresponde a los archivos de esta fase; no se verificó contra la rama previa para atribuirlo como preexistente.
- Lint: pasó.
- Typecheck: pasó.
- Build: pasó; Vite advierte que algunos chunks superan 500 kB.

## No verificado

- No se hizo una prueba manual en navegador ni se comprobó con una póliza real. La prueba de fallback usa datos sintéticos.
- La suite completa queda con el fallo aislado de directorio descrito arriba.
