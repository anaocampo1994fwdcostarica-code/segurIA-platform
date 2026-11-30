# Auditoría de calidad — incorporación tipográfica de Tarea 1.1

Fecha de ejecución: 2026-11-29

## Alcance

Se verificó la incorporación local de Manrope e Inter sin modificar
dependencias, backend, PostgreSQL, GitHub Actions ni fuentes originales.

## Fuentes y licencia

- Manrope web v23, distribución oficial de Google Fonts, eje 200–800,
  SIL Open Font License 1.1.
- Inter web v20, distribución oficial del proyecto mediante Google Fonts,
  eje 100–900, SIL Open Font License 1.1.
- Se conservaron `OFL.txt` en cada carpeta.
- No se usan CDN, `@import` remotos, paquetes npm ni cursivas.

## Archivos verificados

| Archivo | Bytes | SHA-256 |
| --- | ---: | --- |
| `frontend/src/assets/fonts/manrope/manrope-latin.woff2` | 24532 | `8C2DEF024C1BF31AACF3624AE3C4D701269B4EC3DC765C04830839F0D36B2D9E` |
| `frontend/src/assets/fonts/manrope/manrope-latin-ext.woff2` | 15160 | `2F7335119075B2079F1D882530BBC18728461612BF90743203D73A74A48F4D9B` |
| `frontend/src/assets/fonts/inter/inter-latin.woff2` | 48256 | `3100E775E8616CD2611BEECFA23A4263D7037586789B43F035236A2E6FBD4C62` |
| `frontend/src/assets/fonts/inter/inter-latin-ext.woff2` | 85068 | `34B9C504CAB7A73E37B746343A449132E56CF7B5481AF2CB81DC74DCFF25C956` |

## Refinamiento final

La causa del hallazgo de contraste fue una condición incompleta en
`DesignSystemPage.tsx`: solo `ocean-100` y blanco recibían texto oscuro,
mientras `ocean-500` y `ocean-300` heredaban texto blanco. Se corrigió la
selección para que cian, celeste, azul hielo y blanco utilicen `#07075C`, y se
añadió una prueba de regresión sobre las clases de muestra.

La etiqueta `Solo desarrollo` ahora usa `white-space: nowrap` y no puede
encogerse; en móvil se reorganiza con el encabezado sin ancho fijo.

La responsable proporcionó evidencia externa de Chrome: fuentes locales con
HTTP 200, sin solicitudes externas, Manrope renderizada en encabezado con peso
700 a 24 px, Inter renderizada en el eslogan, revisión responsive y 12
ejecuciones exitosas de GitHub Actions (#10 `deac32c`, #11 `bffd47d`, #12
`b509d5d`). Esta evidencia se registra como proporcionada por la responsable;
no se inspeccionaron directamente capturas, logs ni artefactos.

## Cierre definitivo

La responsable confirmó posteriormente la evidencia manual de Chrome y la
ejecución remota CI #13 para `c0cef37`, además de trece ejecuciones consecutivas
exitosas de GitHub Actions. Por tratarse de evidencia aportada externamente,
no se afirma inspección directa de sus capturas, logs o artefactos.

Con esa evidencia y las validaciones locales consolidadas, la tarea 1.1 queda
**COMPLETADA**. La siguiente actividad es la tarea 1.2, que no se inicia en
este cierre. Los riesgos generales, la certificación WCAG integral y las
validaciones jurídicas/operativas permanecen abiertos.

## Resultado

Los cuatro archivos tienen firma `wOF2` y Vite los incorpora como activos
locales. La verificación de red del navegador, `FontFaceSet` y Rendered Fonts
no fue ejecutable en este entorno; debe confirmarse manualmente en DevTools.
La tarea 1.1 mantiene ese pendiente y la verificación remota de GitHub Actions.
