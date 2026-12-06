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

## Incorporación tipográfica definitiva

Se incorporaron fuentes WOFF2 variables locales desde la distribución oficial
de Google Fonts: Manrope web `v23` (eje 200–800) e Inter web `v20` (eje
100–900). Se descargaron los subconjuntos `latin` y `latin-ext` para cubrir
español, signos monetarios y el símbolo `₡`. Las licencias SIL Open Font
License 1.1 se conservan junto a cada familia en `frontend/src/assets/fonts/`.

Archivos y hashes SHA-256:

| Archivo | Bytes | SHA-256 |
| --- | ---: | --- |
| `manrope/manrope-latin.woff2` | 24532 | `8C2DEF024C1BF31AACF3624AE3C4D701269B4EC3DC765C04830839F0D36B2D9E` |
| `manrope/manrope-latin-ext.woff2` | 15160 | `2F7335119075B2079F1D882530BBC18728461612BF90743203D73A74A48F4D9B` |
| `inter/inter-latin.woff2` | 48256 | `3100E775E8616CD2611BEECFA23A4263D7037586789B43F035236A2E6FBD4C62` |
| `inter/inter-latin-ext.woff2` | 85068 | `34B9C504CAB7A73E37B746343A449132E56CF7B5481AF2CB81DC74DCFF25C956` |

El hash completo de `manrope/manrope-latin.woff2` y los hashes de las licencias
se conservan en el informe de auditoría de calidad de esta ejecución. La hoja
`frontend/src/styles/fonts.css` declara `font-display: swap`, los rangos
efectivamente soportados y `unicode-range`; los tokens existentes continúan
centralizando Manrope para títulos e Inter para contenido y controles.

La verificación de archivos descargados fue exitosa: los cuatro archivos son
WOFF2 y Vite los procesa como activos locales. No se pudo realizar una
inspección de DevTools/FontFaceSet en este entorno, por lo que queda pendiente
la confirmación visual manual de fuente renderizada, pesos y solicitudes de
red. El build confirma que los activos están disponibles en producción.

La evidencia manual proporcionada por la responsable confirma en Chrome la
carga HTTP 200 de las fuentes locales, la ausencia de solicitudes externas,
Manrope renderizada en encabezado e Inter en el eslogan, y la revisión del
catálogo en escritorio, tablet y móvil. También se informan 12 ejecuciones
exitosas de GitHub Actions, incluidas #10, #11 y #12. No se afirma inspección
directa de esas capturas, logs o artefactos desde este entorno.

## Cierre definitivo de la tarea 1.1

La tarea 1.1 queda **COMPLETADA** con línea base `c0cef37`. La evidencia
externa proporcionada por la responsable confirma en Chrome las fuentes locales
HTTP 200, el renderizado efectivo de Manrope e Inter, la ausencia de solicitudes
tipográficas externas, el responsive, el contraste corregido y la etiqueta
«Solo desarrollo» en una línea a 796 px. También confirma la ejecución remota
CI #13 y trece ejecuciones consecutivas exitosas. Esta evidencia no fue
inspeccionada directamente desde este entorno.

La incorporación tipográfica y el refinamiento final sustituyen los pendientes
históricos de DS-002 y DS-012. Se mantienen las limitaciones: no constituye
certificación integral WCAG ni cierre de riesgos generales del proyecto.

Estado definitivo de hallazgos: DS-001, DS-002, DS-003, DS-004, DS-005,
DS-006, DS-007, DS-008, DS-009, DS-010, DS-011 y DS-012 quedan atendidos para
el alcance de la tarea 1.1. DS-009 conserva la limitación de no ser una
certificación WCAG integral; DS-012 se sustenta en evidencia remota aportada
por la responsable, no inspeccionada directamente en este entorno.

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

## Cierre visual y técnico de accesibilidad (Tarea 1.3.1, 2026-12-06)

La responsable aprobó visualmente el widget flotante, su comportamiento adaptable y las adaptaciones cromáticas finales. La implementación ofrece texto hasta 200 %, temas claro/oscuro sin opción Sistema, alto contraste, adaptación de paleta, voces locales para lectura, persistencia y restablecimiento. Se corrigieron el desbordamiento de Beneficios y el contraste informativo.

La validación automatizada terminó con 22 suites y 201 pruebas aprobadas; cobertura frontend: 92,71 % statements, 87,21 % branches, 91,54 % functions y 94,68 % lines. ESLint, Prettier, TypeScript y build también quedaron aprobados. Las pruebas automatizadas, las comprobaciones de navegador y la aprobación visual son evidencias separadas.

Limitaciones: no se validó con NVDA, VoiceOver ni dispositivos reales; no existe validación con personas usuarias con daltonismo; las adaptaciones cromáticas no corrigen ni simulan clínicamente el daltonismo; el widget se limita actualmente a páginas públicas; no se afirma conformidad integral con WCAG AA. El acento decorativo de 2,48:1 solo puede conservarse cuando no transmite información necesaria.

## Accesibilidad: widget y tokens de preferencias (Tarea 1.3.1, 2026-12-04)

- **Tokens semánticos nuevos** (`tokens.css`, sin cambiar los existentes): `--color-heading`,
  `--color-accent-text`, `--color-accent-surface`, `--color-navy`, `--color-action`, `--color-action-text`,
  `--color-border-soft`, `--color-border-strong`, `--overlay-rgb`. Los componentes deben usarlos, no hex ni
  primitivos, para respetar tema oscuro y alto contraste.
- **Redefiniciones** solo en `accessibility.css` bajo `html[data-a11y-theme="dark"]`, `[data-a11y-contrast="high"]`
  y `[data-a11y-color-vision]`. Capas: oscuro, adaptación de color, alto contraste (esta última prevalece).
  Fotografías y logotipos no se alteran; el logotipo se muestra sobre un contenedor claro en el tema oscuro.
- **Contraste verificado por prueba** (`frontend/tests/accessibility-contrast.test.ts`): texto >= 4,5:1,
  borde y foco >= 3:1 en oscuro, alto contraste y paletas de color; texto del alto contraste >= 7:1.
- **Estados sin depender del color:** con una adaptación de color activa, `Alert` y `Badge` añaden
  etiqueta/icono por CSS y distinto trazo de borde. Los interruptores del widget usan texto
  "Activado/Desactivado", marca ✓ y `aria-pressed`.
- **Widget:** botón flotante circular de 56 px (48 px en móvil), `#0077aa` con símbolo blanco (4,98:1),
  esquina inferior derecha con `safe-area`. Cualquier página nueva que use el widget debe envolverse en
  `AccessibilityProvider`. Limitaciones: ver `10-plan-implementacion.md`, Tarea 1.3.1.
