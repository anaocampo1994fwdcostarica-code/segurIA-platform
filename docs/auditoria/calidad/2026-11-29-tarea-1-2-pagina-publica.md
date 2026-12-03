# Auditoría de calidad — Tarea 1.2

Fecha: 2026-11-29

## Alcance verificado

Página pública informativa en `/`, navegación móvil, contenido sintético,
identidad SegurIA y ruta independiente `/system-status`. No se habilitaron
registro, autenticación, formularios de captación, carga documental ni IA.

## Evidencia de referencias

Se revisaron ST-021 y ST-042, con sus pantallas, HTML y DESIGN.md. Se adaptó
la composición a React/TypeScript y al sistema de diseño local, sin copiar HTML
ni ejecutar scripts originales.

## Validación

La validación automatizada se ejecuta con ESLint, Prettier, TypeScript, Jest,
cobertura y build. La inspección visual mediante navegador en los viewports
320, 375, 390, 768, 796, 1024 y 1440 px debe registrarse como evidencia manual
si no está disponible en el entorno de ejecución.

## LP-009 a LP-019

Se corrigieron la protección y altura del encabezado, la distribución Grid del
hero, el espaciado móvil, los márgenes de contenedor, la brújula SVG, la
agrupación de pasos, los CTA, el pie, el `scroll-margin-top` y la gestión de
foco del menú móvil. Se añadieron regresiones para Escape, retorno de foco,
contenido de tarjetas y navegación técnica discreta.

La ausencia de superposición, el desbordamiento horizontal y la validación de
los nueve viewports requieren navegador real. Este entorno no dispone de uno;
no se declaran comprobaciones visuales ejecutadas.

## Cierre definitivo

La tarea 1.2 queda **COMPLETADA dentro de su alcance aprobado** con línea base
`4f1571d`. La responsable aprobó mediante Chrome el logotipo, protección,
responsive, hero, tarjetas a 320 × 780 px, iconografía, brújula, menú móvil,
pasos en 768 px, CTA, pie y ausencia de desbordamiento visible.

También reportó CI #17 exitoso, 17 ejecuciones consecutivas exitosas y push
manual exitoso. Se registra como evidencia externa aportada; no se afirma
inspección directa de capturas, logs o artefactos.

Se mantienen abiertos los riesgos generales de privacidad, seguridad,
autenticación, autorización, accesibilidad integral y validación jurídica. La
siguiente actividad es 1.3, sin iniciar.

## Riesgos residuales

## Refinamiento visual

LP-001 fue causado por tarjetas absolutamente posicionadas dentro del hero;
se sustituyeron por Grid en flujo normal. LP-002 se resolvió eliminando la
altura mínima visual en móvil. LP-003 y LP-004 se atendieron con un encabezado
más compacto, `white-space: nowrap` y cierre Escape. LP-005 dejó el diagnóstico
como enlace discreto del pie. LP-006 unificó enlaces CTA con estilos del sistema
y LP-007 sustituyó el símbolo repetido por SVG lineal local. LP-008 consolidó
la jerarquía y el espaciado sin cambiar el alcance.

Las pruebas automatizadas no permiten demostrar ausencia de superposición real;
esa validación requiere navegador. No se declara aprobación visual de viewport
alguno sin evidencia directa del entorno.

No se cierran riesgos generales de privacidad, seguridad, autenticación,
autorización, validación jurídica ni tratamiento de datos reales. No se declara
conformidad integral WCAG ni resultados de Lighthouse sin evidencia.
