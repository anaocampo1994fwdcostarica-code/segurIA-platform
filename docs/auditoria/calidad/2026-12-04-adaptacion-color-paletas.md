# Adaptación de color · paletas por tipo de visión (tarea 1.3.1)

Fecha: 2026-12-04. Rama `Ana`. Colores y contrastes calculados sobre los tokens reales (`tokens.css` + `accessibility.css`) con la fórmula WCAG 2.x; los umbrales exigidos son 4,5:1 (texto) y 3:1 (elementos gráficos).

## Por qué los cambios eran casi imperceptibles

Las paletas anteriores solo redefinían éxito/advertencia/error/información, que la landing **no usa** (0 usos en `public.css`). La landing se pinta con la rampa de marca (`--ocean-*`), el título (`--color-heading`) y los acentos, que no se tocaban; por eso solo cambiaban los controles seleccionados del menú. Ahora cada modo sustituye la rampa de marca y los colores semánticos, y los 2 colores de marca que estaban fijos (`#90e0ef`) pasan a variable.

## Criterio de cada paleta (adaptación, no simulación)

No se usan filtros de daltonismo. Se eligen pares con diferencia de tono en el eje que cada visión conserva y diferencia de luminosidad:

- **Protanopia** (rojo atenuado): azul + amarillo; el rojo no transmite información.
- **Deuteranopia**: azul + naranja; sin el par rojo-verde.
- **Tritanopia** (azul/amarillo confundibles): granate + verde azulado; sin azul-verde ni amarillo-violeta.

Refuerzos no cromáticos: etiquetas e iconos en alertas/insignias, trazos de borde distintos, enlaces subrayados en párrafos y listas, indicador activo del carrusel más ancho. Fotografías y logotipo permanecen sin cambios (solo la escala de grises filtra la imagen). El alto contraste prevalece (`:not([data-a11y-contrast="high"])`).

## Colores y contrastes

## Tema claro

### Original

| Elemento                                                        | Primer plano | Fondo   | Contraste |
| --------------------------------------------------------------- | ------------ | ------- | --------- |
| Títulos / marca (--ocean-900)                                   | #07075c      | #ffffff | 17.59     |
| Enlaces y acentos (--ocean-700)                                 | #0077aa      | #ffffff | 4.98      |
| Texto blanco sobre botón (--ocean-700)                          | #ffffff      | #0077aa | 4.98      |
| Enlace del pie sobre fondo de marca (--ocean-300 / --ocean-900) | #90e0ef      | #07075c | 11.80     |
| Acento decorativo (--ocean-500)                                 | #00b4d4      | #ffffff | 2.48      |
| Éxito                                                           | #176b43      | #e2f4e9 | 5.70      |
| Advertencia                                                     | #7a5000      | #fff2d6 | 6.36      |
| Error                                                           | #a32929      | #fde8e8 | 6.15      |
| Información                                                     | #006b94      | #caf0f8 | 4.91      |

### Protanopia

| Elemento                                                        | Primer plano | Fondo   | Contraste |
| --------------------------------------------------------------- | ------------ | ------- | --------- |
| Títulos / marca (--ocean-900)                                   | #08246b      | #ffffff | 14.24     |
| Enlaces y acentos (--ocean-700)                                 | #0059b3      | #ffffff | 6.82      |
| Texto blanco sobre botón (--ocean-700)                          | #ffffff      | #0059b3 | 6.82      |
| Enlace del pie sobre fondo de marca (--ocean-300 / --ocean-900) | #ffd45e      | #08246b | 10.06     |
| Acento decorativo (--ocean-500)                                 | #b87d00      | #ffffff | 3.52      |
| Éxito                                                           | #004f8c      | #dcecf9 | 6.97      |
| Advertencia                                                     | #6b5100      | #fff1b8 | 6.61      |
| Error                                                           | #8a3300      | #fde1d3 | 6.61      |
| Información                                                     | #3d4a5f      | #dcebff | 7.41      |

### Deuteranopia

| Elemento                                                        | Primer plano | Fondo   | Contraste |
| --------------------------------------------------------------- | ------------ | ------- | --------- |
| Títulos / marca (--ocean-900)                                   | #0c2b66      | #ffffff | 13.52     |
| Enlaces y acentos (--ocean-700)                                 | #0a5fa8      | #ffffff | 6.53      |
| Texto blanco sobre botón (--ocean-700)                          | #ffffff      | #0a5fa8 | 6.53      |
| Enlace del pie sobre fondo de marca (--ocean-300 / --ocean-900) | #ffc78a      | #0c2b66 | 8.88      |
| Acento decorativo (--ocean-500)                                 | #c76a00      | #ffffff | 3.83      |
| Éxito                                                           | #00598f      | #dcecf9 | 6.16      |
| Advertencia                                                     | #7a5200      | #fff1b8 | 6.11      |
| Error                                                           | #a13a00      | #fde1d3 | 5.41      |
| Información                                                     | #435066      | #d6e8fb | 6.51      |

### Tritanopia

| Elemento                                                        | Primer plano | Fondo   | Contraste |
| --------------------------------------------------------------- | ------------ | ------- | --------- |
| Títulos / marca (--ocean-900)                                   | #5b0f33      | #ffffff | 13.45     |
| Enlaces y acentos (--ocean-700)                                 | #a3123a      | #ffffff | 7.76      |
| Texto blanco sobre botón (--ocean-700)                          | #ffffff      | #a3123a | 7.76      |
| Enlace del pie sobre fondo de marca (--ocean-300 / --ocean-900) | #9be8da      | #5b0f33 | 9.58      |
| Acento decorativo (--ocean-500)                                 | #00897b      | #ffffff | 4.32      |
| Éxito                                                           | #176b43      | #e2f4e9 | 5.70      |
| Advertencia                                                     | #8a3d00      | #ffe4cc | 6.27      |
| Error                                                           | #8b0000      | #fbdcdc | 7.80      |
| Información                                                     | #46506a      | #d4f4ee | 6.87      |

## Tema oscuro

### Original

| Elemento                          | Primer plano | Fondo   | Contraste |
| --------------------------------- | ------------ | ------- | --------- |
| Acento de texto                   | #90e0ef      | #0f1829 | 11.91     |
| Acción: texto sobre botón         | #ffffff      | #0077aa | 4.98      |
| Foco                              | #90e0ef      | #0f1829 | 11.91     |
| Título sobre superficie de acento | #f2f8fc      | #17455f | 9.55      |
| Éxito                             | #6fd69c      | #10301f | 8.04      |
| Advertencia                       | #f2c14e      | #33270a | 8.72      |
| Error                             | #ff9c9c      | #3a1616 | 8.03      |
| Información                       | #90e0ef      | #123a52 | 8.04      |

### Protanopia

| Elemento                          | Primer plano | Fondo   | Contraste |
| --------------------------------- | ------------ | ------- | --------- |
| Acento de texto                   | #ffd45e      | #0f1829 | 12.54     |
| Acción: texto sobre botón         | #ffffff      | #0059b3 | 6.82      |
| Foco                              | #ffd45e      | #0f1829 | 12.54     |
| Título sobre superficie de acento | #f2f8fc      | #3a3000 | 12.23     |
| Éxito                             | #7cc4f5      | #0f2c42 | 7.59      |
| Advertencia                       | #f0cf5c      | #33290a | 9.43      |
| Error                             | #ffa069      | #3a1f10 | 7.58      |
| Información                       | #c9d4e6      | #14284d | 9.75      |

### Deuteranopia

| Elemento                          | Primer plano | Fondo   | Contraste |
| --------------------------------- | ------------ | ------- | --------- |
| Acento de texto                   | #ffc78a      | #0f1829 | 11.66     |
| Acción: texto sobre botón         | #ffffff      | #0a5fa8 | 6.53      |
| Foco                              | #ffc78a      | #0f1829 | 11.66     |
| Título sobre superficie de acento | #f2f8fc      | #44270a | 12.73     |
| Éxito                             | #7cc4f5      | #0f2c42 | 7.59      |
| Advertencia                       | #f0cf5c      | #33290a | 9.43      |
| Error                             | #ffa069      | #3a1f10 | 7.58      |
| Información                       | #c9d4e6      | #14284d | 9.75      |

### Tritanopia

| Elemento                          | Primer plano | Fondo   | Contraste |
| --------------------------------- | ------------ | ------- | --------- |
| Acento de texto                   | #9be8da      | #0f1829 | 12.64     |
| Acción: texto sobre botón         | #ffffff      | #a3123a | 7.76      |
| Foco                              | #9be8da      | #0f1829 | 12.64     |
| Título sobre superficie de acento | #f2f8fc      | #0e4a42 | 9.44      |
| Éxito                             | #6fd69c      | #10301f | 8.04      |
| Advertencia                       | #ffb36b      | #3a2008 | 8.57      |
| Error                             | #ff8a8a      | #3a1616 | 7.08      |
| Información                       | #cfd6e2      | #10332f | 9.35      |

## Limitaciones

- Son **adaptaciones de paleta**, no corrección de la visión ni simulación de una condición; no se han validado clínicamente ni con personas usuarias.
- Las diferencias entre protanopia y deuteranopia son deliberadamente sutiles (mismo eje azul-cálido con tonos distintos).
- El logotipo y las fotografías conservan sus colores originales, por lo que esos elementos no se adaptan.
- La rampa decorativa (`--ocean-500`) cumple 3:1; el acento original ya estaba por debajo (2,48:1) y no se modifica en Original.
- Verificado en la landing; no se probó con dispositivos reales.
