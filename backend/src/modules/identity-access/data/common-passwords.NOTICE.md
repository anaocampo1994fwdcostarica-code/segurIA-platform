# Lista de contraseñas comunes — procedencia y licencia

`common-passwords.txt` (65 entradas, una por línea, en minúsculas) se deriva de
[SecLists](https://github.com/danielmiessler/SecLists), publicado bajo licencia MIT.

| Fuente                                       | Ruta en SecLists                                                 | SHA-256 del archivo descargado                                     |
| -------------------------------------------- | ---------------------------------------------------------------- | ------------------------------------------------------------------ |
| Top 100k del NCSC del Reino Unido            | `Passwords/Common-Credentials/100k-most-used-passwords-NCSC.txt` | `c2e5696882c603b76bb67a47ee970897e5a76fc4c3f5547abe3d0ca340c576e0` |
| Top 10k (solo como diccionario para filtrar) | `Passwords/Common-Credentials/10k-most-common.txt`               | `68782d6a4a19a4768d5f15dd66bd534e7a33055cc755411e33f16d18c50fdcce` |

- Commit de SecLists consultado: `081acf4308a0822a92d90fbb044f8393985f00ee` (2026-12-03).
- Derivación reproducible: `backend/scripts/build-common-passwords.js`.
- SHA-256 de la lista resultante: `cb1746120a39d626cb35352647d29854a88bcd64a7dfa5f1bc3bd369a0492ac1`.

## Criterios de derivación

1. Solo se conservan entradas que la política vigente admitiría por longitud
   (15–64 caracteres y ≤72 bytes UTF-8); las más cortas ya se rechazan por longitud.
2. Se descartan URL, correos, rutas y restos de volcados.
3. **Privacidad:** se descartan las entradas con forma de nombre y apellido o de
   palabra seguida de una fecha, que podrían identificar a una persona.
4. Solo se conservan entradas formadas íntegramente por palabras frecuentes,
   dígitos o símbolos (secuencias de teclado, repeticiones y frases comunes).

**Limitación:** con un mínimo de 15 caracteres, pocas contraseñas comunes
publicadas sobreviven al filtrado. La política se complementa con el rechazo de
contraseñas formadas por la repetición de un mismo bloque (NIST SP 800-63B-4,
«caracteres repetitivos»). No sustituye una consulta a un corpus de
filtraciones completo.

## Licencia de la fuente

```
MIT License

Copyright (c) 2018 Daniel Miessler

Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the "Software"), to deal
in the Software without restriction, including without limitation the rights
to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
copies of the Software, and to permit persons to whom the Software is
furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all
copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
SOFTWARE.
```
