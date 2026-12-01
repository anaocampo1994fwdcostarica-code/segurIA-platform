# Ampliación de experiencia pública y navegación de seguros

## Alcance

Se amplió la página pública sin autenticación, contratación, cotización, formularios ni datos reales. Se conservaron las tareas 1.1, 1.2 y 1.3 como antecedentes; la aprobación visual de esta ampliación queda pendiente de revisión manual.

## Cambios

- Hero fotográfico panorámico con degradado, texto HTML, navegación discreta, pausa explícita, suspensión por visibilidad y `prefers-reduced-motion`.
- Carrusel horizontal reutilizable de las cinco categorías oficiales, con imágenes locales, iconografía SVG, enlaces y desplazamiento táctil.
- Plantilla única para `/seguros/medico`, `/seguros/automovil`, `/seguros/vida`, `/seguros/viaje` y `/seguros/hogar`.
- FAQ reutilizable con una respuesta abierta, `aria-expanded`, `aria-controls` y teclado.
- Footer institucional por columnas con enlaces funcionales y barra inferior sintética.

## Fotografías y procedencia

Se utilizaron fotografías locales aportadas al proyecto: consulta médica, automóvil, vida/familia, viaje y hogar. No se incorporaron recursos externos ni activos de ASSA. La autorización comercial y la licencia de las imágenes locales deben confirmarse documentalmente antes de una publicación productiva; las variantes no seleccionadas permanecen preservadas sin versionar.

## Validación

TypeScript, Jest, ESLint, Prettier, build y `git diff --check` deben conservarse en verde. La revisión visual real en los anchos 320, 375, 390, 768, 796, 1024, 1280, 1440 y 1920 px queda pendiente si no existe navegador disponible en el entorno. No se declara certificación integral WCAG.

## Riesgos y límites

Las páginas son informativas y no representan coberturas garantizadas. Se mantienen abiertos los riesgos generales de privacidad, seguridad, accesibilidad, autorización de imágenes y validación jurídica. La tarea 1.4 no se inicia.

## Corrección posterior

La revisión identificó cuatro causas raíz: el overlay del hero no tenía una capa de contraste uniforme; el caption mezclaba contador, icono y texto dentro de una caja; el autoplay de categorías dependía de `scrollBy` y controles visibles; y el footer conservaba un logotipo y enlaces con contraste insuficiente. Se corrigió con un degradado pseudo-elemento independiente, frases breves sin recuadro, temporizadores autónomos con pausa por foco/hover/movimiento reducido y footer textual con enlaces celestes y estados visibles.

El hero inicia automáticamente cada 5 segundos y el carrusel de categorías avanza continuamente aproximadamente cada 35 ms. La aprobación visual definitiva continúa pendiente de la responsable.

## Refinamiento institucional posterior

Se integraron los mensajes dinámicos de cada diapositiva dentro del contenido principal del hero, con H1 blanco, degradado horizontal, tipografía oficial y CTA estable. Se retiraron captions y controles visualmente invasivos. El carrusel de categorías conserva flechas laterales discretas, pausa accesible y avance automático continuo; el footer mantiene cuatro columnas textuales sin logotipo. La sección de confianza y el CTA final fueron reformulados sin prometer capacidades, certificaciones ni seguridad absoluta. La automatización se validó mediante pruebas y cobertura; la revisión visual de todos los viewports permanece pendiente.

## Corrección definitiva del carrusel y tipografía del hero

La causa de las rayas interiores era la combinación de `-webkit-text-stroke` con el renderizado de las fuentes sobre fotografías en transición. Se eliminó el trazo, se fijó `-webkit-text-fill-color: var(--white)`, `opacity: 1`, `mix-blend-mode: normal` y una sombra exterior discreta.

El carrusel de categorías dejó de depender del desplazamiento nativo: ahora usa una pista transformada, ventana con overflow controlado, tres tarjetas en escritorio, dos en tablet y una en móvil. Avanza cada tres segundos, permite flechas, indicadores y pausa accesible, y respeta movimiento reducido. El aviso inferior del hero fue eliminado por completo. La validación visual definitiva continúa pendiente.

## Decisión posterior: cuadrícula estática

Por solicitud expresa de la responsable, el carrusel de categorías fue eliminado completamente. Las cinco categorías ahora se presentan simultáneamente mediante CSS Grid: tres tarjetas en la primera fila y dos centradas en la segunda en escritorio, dos por fila en tablet y una por fila en móvil. Se retiraron temporizadores, flechas, indicadores, scroll horizontal, pista transformada y controles asociados. El hero conserva su cambio automático independiente.

## Restauración y beneficios puntuales

El rediseño integral posterior fue restaurado desde `72e5121`, inmediatamente anterior a `c7894c9`, conservando el encabezado, banner, categorías, FAQ, páginas informativas, footer, tipografías y logotipo de esa versión. Se añadieron únicamente fondos sólidos blancos/azul grisáceo y una sección estática de Beneficios de SegurIA con fotografía local, cuatro capacidades previstas e iconos de verificación. No se afirma que todas esas capacidades estén operativas. La aprobación visual permanece pendiente.
