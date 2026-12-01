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
