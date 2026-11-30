# 14 · Sistema de diseño e identidad visual

## Fuentes verificadas

Se consultaron las exportaciones visuales Rev. 3 del libro de marca en
`docs/marca/referencia-visual-rev3/`, especialmente las páginas 13, 17, 18,
19, 20, 21, 22, 23, 24 y 27, además del kit oficial existente en
`docs/marca/`. Las exportaciones y originales permanecen fuera de Git.

## Identidad

- Nombre: SegurIA.
- Eslogan: «Tu guía inteligente en seguros.»
- Concepto: «Inteligencia que genera confianza.»
- Personalidad: profesional, elegante, responsable, confiable, analítica,
  sofisticada y cercana.
- Arquetipos: Sabio y Cuidador.
- Logo principal e isotipo: activos oficiales copiados sin modificación.
- Área de protección: al menos X, donde X es el diámetro del círculo central.
- Tamaños mínimos: logotipo 120 px en pantalla e isotipo 24 px; la legibilidad
  debe verificarse en cada uso real.

## Tokens y tipografía

La paleta Ocean Breeze usa `#07075C`, `#0077AA`, `#00B4D4`, `#90E0EF`,
`#CAF0F8` y `#FFFFFF`. Manrope se usa para títulos; Inter para contenido.
La escala base respeta títulos de 32–40 px, subtítulos de 24 px, contenido de
16 px, etiquetas de 14 px y botones de 16 px según la referencia visual.

Los tokens primitivos y semánticos están en `frontend/src/styles/tokens.css`.
Los componentes base y el catálogo están en `frontend/src/components/design-system/`
y `frontend/src/pages/DesignSystemPage.tsx`.

## Accesibilidad y responsive

Se implementó foco visible, etiquetas asociadas, nombres accesibles, estados
semánticos, controles nativos, `prefers-reduced-motion`, layout mobile-first y
breakpoints de catálogo para 320–1440 px. Se verifican combinaciones de texto
oscuro sobre fondos claros y se evita usar el color como único indicador.
Esto no constituye una certificación WCAG completa.

## Alcance y limitaciones

El catálogo `/design-system` se incluye solo cuando Vite está en desarrollo;
producción no registra la ruta. No se inició la página pública definitiva,
autenticación, dashboard ni tarea 1.2. No se instalaron dependencias ni se
incorporaron fuentes externas. Las familias tipográficas usan respaldo del
sistema hasta disponer de archivos locales con licencia verificada.
