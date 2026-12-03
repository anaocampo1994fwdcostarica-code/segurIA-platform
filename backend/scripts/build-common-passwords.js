// Deriva src/modules/identity-access/data/common-passwords.txt a partir de SecLists (MIT).
// No forma parte de la aplicación ni de CI: documenta cómo se obtuvo la lista (ver NOTICE).
//
// Uso (fuentes descargadas previamente, fuera del repositorio):
//   node scripts/build-common-passwords.js <10k-most-common.txt> <100k-most-used-passwords-NCSC.txt> <salida>
//
// Criterios:
// 1. Solo entradas que la política vigente aceptaría por longitud (15–64 caracteres, ≤72 bytes).
// 2. Sin caracteres fuera de ASCII imprimible, ni URL, correos, rutas o restos de volcados.
// 3. Privacidad: se descartan las formas nombre.apellido / nombre_apellido y las de
//    palabra + fecha que pueden identificar a una persona.
// 4. Solo se conservan entradas descomponibles por completo en palabras frecuentes del
//    top 10k, dígitos o símbolos (secuencias de teclado, repeticiones y frases comunes).
const fs = require('node:fs');

const [tenK, ncsc, outFile] = process.argv.slice(2);
if (!tenK || !ncsc || !outFile) {
  console.error('Uso: node scripts/build-common-passwords.js <10k> <ncsc> <salida>');
  process.exit(1);
}

const words = new Set(
  fs
    .readFileSync(tenK, 'utf8')
    .split(/\r?\n/)
    .map((word) => word.toLowerCase())
    .filter((word) => /^[a-z]{3,}$/.test(word)),
);

function segmentable(value) {
  const reachable = new Array(value.length + 1).fill(false);
  reachable[0] = true;
  for (let start = 0; start < value.length; start += 1) {
    if (!reachable[start]) continue;
    for (const run of [/[0-9]/, /[^a-z0-9]/]) {
      let end = start;
      while (end < value.length && run.test(value[end])) {
        end += 1;
        reachable[end] = true;
      }
    }
    for (let length = 3; length <= 20 && start + length <= value.length; length += 1) {
      if (words.has(value.slice(start, start + length))) reachable[start + length] = true;
    }
  }
  return reachable[value.length];
}

const KEYBOARD_PREFIX = /^(qwerty|asdf|zxcv|password|admin|qaz|1q2w)/;
const output = new Set();
for (const line of fs.readFileSync(ncsc, 'utf8').split(/\r?\n/)) {
  const value = line.toLowerCase();
  if (value.length < 15 || value.length > 64 || Buffer.byteLength(value) > 72) continue;
  if (/[^\x20-\x7e]/.test(value) || /[@:;&$?]|https?|www|\.txt|\.sql/.test(value)) continue;
  if (/[a-z][._-]|[._-][a-z]/.test(value)) continue;
  const wordWithDate =
    /[a-z]\d{4,}|\d{4,}[a-z]/.test(value) &&
    !/^(\d+[a-z]+|[a-z]+\d+)$/.test(value.replace(/(.+?)\1+/, '$1')) &&
    /[a-z]{4,}/.test(value) &&
    !KEYBOARD_PREFIX.test(value);
  if (wordWithDate) continue;
  if (segmentable(value)) output.add(value);
}

fs.writeFileSync(outFile, `${[...output].sort().join('\n')}\n`);
console.log(`entradas: ${output.size}`);
