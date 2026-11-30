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

## Refinamiento DS-001 a DS-012

| Hallazgo | Estado | Resolución o pendiente |
| --- | --- | --- |
| DS-001 Contraste | Corregido | Cian y celeste usan texto `#07075C`; el borde usa `#7D8C9C`. |
| DS-002 Tipografías | Pendiente autorizado | No hay archivos locales ni `@font-face`; se mantienen respaldos del sistema. |
| DS-003 Formularios | Corregido | Borde visible, asociaciones ARIA, foco y estado deshabilitado. |
| DS-004 Alertas y estados | Corregido | Fondos semánticos, roles `status`/`alert` y texto contrastado. |
| DS-005 Isotipo | Verificado | Activo oficial conservado sin modificarlo. |
| DS-006/DS-007 Encabezado y etiquetas | Corregido | Distribución flexible sin desbordamiento. |
| DS-008 Iconografía | Verificado | Sin bibliotecas nuevas; nombres accesibles y spinner consistente. |
| DS-009 Accesibilidad | Corregido parcialmente | Pruebas y semántica mejoradas; no es auditoría WCAG completa. |
| DS-010 Responsive | Corregido | Tres columnas, dos hasta `64rem` y una hasta `40rem`. |
| DS-011 Catálogo | Corregido | Producción no genera el chunk `DesignSystemPage`. |
| DS-012 CI | Pendiente externo | GitHub no fue accesible; workflow sin cambios. |

### Contraste, tipografías y validación

Las relaciones WCAG calculadas fueron: blanco sobre `#00B4D4`, `2.48:1`;
blanco sobre `#90E0EF`, `1.49:1`; azul profundo sobre esos fondos, `7.10:1` y
`11.80:1`; `#0077AA` sobre blanco, `4.98:1`; azul profundo sobre blanco,
`17.59:1`; y borde `#7D8C9C` sobre blanco, `3.44:1`.

No se encontraron WOFF, WOFF2, TTF u OTF, declaraciones `@font-face` ni
solicitudes externas. La propuesta pendiente es alojar Manrope e Inter en
WOFF2, pesos 400, 500, 600 y 700, con licencias oficiales, cobertura de
español, `font-display: swap` y carga selectiva. Requiere autorización; no se
usó Google Fonts ni CDN.

La validación responsive fue estática y automatizada; no hubo navegador para
capturas en 320, 375, 768, 796, 1024 y 1440 px. El build final no generó
`DesignSystemPage`, por lo que el catálogo no está en el bundle productivo.
Pasaron ESLint, Prettier, TypeScript, 5 suites y 22 pruebas. Cobertura global:
85.60% statements, 83.87% branches, 91.66% functions y 87.70% lines.
