# 15 · Página pública de inicio

## Alcance

La tarea 1.2 implementa la página pública informativa de SegurIA en `/`.
Presenta capacidades previstas con lenguaje responsable, datos sintéticos y sin
registro, autenticación, carga de documentos ni procesamiento de IA.

## Referencias utilizadas

Se inspeccionaron `ST-021-landing-cuatro-portales` y `ST-042-landing-variante`
en `docs/mockups/organizados/01-publico/`, incluyendo `screen.png`,
`code.html` y `DESIGN.md`. Se adoptaron la composición institucional, el hero,
la navegación, las secciones de beneficios, categorías, proceso, confianza y
pie. No se copió HTML ni se ejecutaron scripts de Stitch. Se descartaron
formularios de demostración, nombres de aseguradoras, claims operativos,
registro y enlaces externos de los mockups por estar fuera del alcance o no
estar implementados.

## Estructura y rutas

- `/`: `HomePage`, página pública independiente del backend.
- `/system-status`: diagnóstico técnico existente.
- `/design-system`: catálogo exclusivamente de desarrollo.
- Rutas privadas: permanecen bloqueadas.

`HomePage` contiene encabezado responsive con menú móvil, hero, capacidades,
cinco categorías oficiales, proceso, confianza/privacidad, llamada informativa
y pie institucional. Reutiliza `Logo`, `Badge` y `Card`; los enlaces usan los
estilos de `Button` sin incorporar nuevas dependencias.

## Accesibilidad, seguridad y rendimiento

Incluye enlace para saltar al contenido, un único H1, regiones semánticas,
etiquetas de navegación, control móvil con `aria-expanded`/`aria-controls`,
foco visible, objetivos táctiles, `prefers-reduced-motion`, texto alternativo y
sin recopilación de datos. No contiene cookies, analytics, servicios externos,
credenciales ni datos personales.

La página utiliza activos oficiales y fuentes locales existentes. No se afirma
haber ejecutado Lighthouse ni una auditoría WCAG integral.

## Responsive y validación

El CSS define comportamiento para 320, 375, 390, 768, 796, 1024 y 1440 px,
con menú colapsable y distribución de una, dos o cinco columnas según el
espacio. La validación visual manual en esos tamaños queda pendiente si no se
dispone de navegador automatizado en el entorno de ejecución.

## Refinamiento LP-001 a LP-008

- LP-001: las tarjetas del hero pasaron de posicionamiento absoluto a Grid en
  flujo normal; nunca se superponen.
- LP-002: se eliminaron alturas artificiales y se redujo el espacio vertical
  móvil.
- LP-003: el encabezado conserva el logotipo oficial y reduce su altura útil.
- LP-004: el control móvil usa etiqueta sin salto, mantiene ARIA y cierra con
  Escape.
- LP-005: el estado técnico queda como enlace discreto únicamente en el pie;
  `/system-status` permanece operativo.
- LP-006: las llamadas usan las clases visuales del sistema como enlaces
  semánticos, sin subrayado ni funciones no implementadas.
- LP-007: las categorías usan SVG lineal local, consistente y decorativo.
- LP-008: se ajustaron alineación, proporciones, fondos, sombras y espaciado.

## Refinamiento LP-009 a LP-019

- LP-009/LP-010: encabezado compacto con padding de protección y centrado
  vertical del logotipo oficial.
- LP-011/LP-012: tarjetas del hero equilibradas en Grid, con separación del
  sistema y sin alturas artificiales.
- LP-013: contenedores unificados y márgenes laterales adaptables.
- LP-014: la tarjeta de orientación utiliza una brújula SVG lineal decorativa.
- LP-015: cada paso agrupa número, título y descripción en una fila responsive.
- LP-016: los CTA visuales usan tratamiento de botón conservando semántica de
  enlace y foco.
- LP-017: pie alineado, con logotipo protegido, Costa Rica, contenido sintético
  y diagnóstico técnico discreto.
- LP-018: las secciones usan `scroll-margin-top` para no quedar bajo el header.
- LP-019: menú móvil con áreas de 44 px, Escape, retorno de foco y cierre por
  selección; permanece no modal y sin tabulación cuando está cerrado.

## Cierre documental definitivo

La tarea 1.2 queda **COMPLETADA dentro de su alcance aprobado** con línea base
técnica `4f1571d`. La responsable aportó evidencia visual aprobada en Chrome:
logotipo protegido, encabezado responsive, hero sin superposición en escritorio
y tarjetas completas y legibles a 320 × 780 px, iconografía SVG local, brújula,
menú móvil, pasos visibles en tablet de 768 px, CTA consistentes, pie responsive
y ausencia de desbordamiento horizontal visible.

La evidencia técnica consolidada es: 6 suites, 25 pruebas, 87.66% statements,
84.04% branches, 93.61% functions, 89.36% lines, ESLint, Prettier, TypeScript,
build y `git diff --check` aprobados. La responsable reportó CI #17 exitoso y
17 ejecuciones consecutivas exitosas, además de push manual exitoso. No se
afirma inspección directa de capturas, logs o artefactos desde este entorno.

No se declara certificación integral WCAG ni se cierran riesgos generales de
privacidad, seguridad, accesibilidad futura o validación jurídica. La siguiente
actividad es la tarea 1.3 — Componentes públicos reutilizables; no se inicia.

La extracción de componentes institucionales de la tarea 1.3 se documenta en
`docs/arquitectura/16-componentes-publicos-reutilizables.md` y conserva esta
página como referencia visual aprobada.

## Limitaciones y riesgos residuales

La página es informativa: no habilita cuentas, sesiones, seguros reales,
documentos, IA ni integraciones con aseguradoras. Permanecen vigentes los
riesgos generales de privacidad, validación jurídica, autenticación,
autorización, seguridad y tratamiento de datos reales.
# Ampliación visual y navegación pública

La página pública mantiene un hero fotográfico con controles accesibles, carrusel horizontal de categorías, cinco rutas informativas, FAQ y footer institucional. Los datos son sintéticos y las páginas no ofrecen contratación, cotización ni confirmación de coberturas.
