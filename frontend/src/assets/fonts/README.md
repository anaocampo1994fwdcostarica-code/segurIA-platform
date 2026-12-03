# Tipografías locales de SegurIA

Las fuentes se descargaron el 29 de noviembre de 2026 desde la distribución
oficial de Google Fonts, sin usar CDN durante la ejecución de SegurIA.

## Manrope

- Procedencia: Google Fonts, familia Manrope, versión web `v23`.
- URL CSS de origen: <https://fonts.googleapis.com/css2?family=Manrope:wght@200..800&display=swap>
- Archivos originales: subconjuntos `latin` y `latin-ext`, WOFF2 variable.
- Pesos: 200–800; SegurIA utiliza 400, 500, 600, 700 y 800.
- Licencia: SIL Open Font License 1.1, conservada en `manrope/OFL.txt`.
- Cobertura: latina y latina extendida, incluidos caracteres españoles y `₡`.
- Fuente de licencia: <https://raw.githubusercontent.com/google/fonts/main/ofl/manrope/OFL.txt>

## Inter

- Procedencia: distribución oficial del proyecto Inter, Google Fonts web `v20`.
- URL CSS de origen: <https://fonts.googleapis.com/css2?family=Inter:wght@100..900&display=swap>
- Archivos originales: subconjuntos `latin` y `latin-ext`, WOFF2 variable.
- Pesos: 100–900; SegurIA utiliza 400, 500, 600 y 700.
- Licencia: SIL Open Font License 1.1, conservada en `inter/OFL.txt`.
- Cobertura: latina y latina extendida, incluidos caracteres españoles y `₡`.
- Fuente de licencia: <https://raw.githubusercontent.com/rsms/inter/master/LICENSE.txt>

## Integridad y alojamiento

Los archivos se sirven desde `frontend/src/assets/fonts/` mediante
`frontend/src/styles/fonts.css`. No se cargan fuentes remotas, no se usan
paquetes npm ni variantes cursivas. Los hashes SHA-256 y tamaños se registran
en la documentación arquitectónica.
