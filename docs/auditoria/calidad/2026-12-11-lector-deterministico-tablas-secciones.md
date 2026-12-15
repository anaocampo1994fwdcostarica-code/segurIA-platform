# Lector determinístico: secciones, tablas y citas completas (11 de diciembre de 2026)

## Cambios

- Reconstruye filas tabulares y une continuaciones de línea antes de extraer; preserva las palabras con guion de corte.
- Reconoce encabezados numerados y secciones de beneficios, exclusiones, espera, requisitos y procedimiento. Rótulos sin una sección activa y datos del glosario quedan fuera.
- Extrae conceptos económicos por rótulo de tabla y conserva cada fila completa de beneficios con sus columnas y página.
- No recorta citas mayores al límite de almacenamiento para que parezcan verificadas.
- Añade un caso de prueba sintético de siete páginas con 18 beneficios, 13 exclusiones, cuatro períodos de espera, suma máxima, deducible, coaseguro/copago y plazos de 90 días y 3 días hábiles. No se incorpora el PDF de demostración.

## Verificaciones

- Backend unitario relacionado con PolicyReader y citas: 6 suites, 29 pruebas aprobadas.
- ESLint backend: aprobado.
- ESLint frontend: aprobado.
- Build frontend: aprobado; conserva el aviso de bundle superior a 500 kB.

## Límites

La prueba usa texto sintético con la estructura reportada. No se pudo validar el resultado directamente contra `Poliza_Salud_Demo_Vida_Plena.pdf`, que no está en el repositorio de trabajo. No se modificaron proveedor/configuración de IA, `seguria_manual` ni migraciones.
