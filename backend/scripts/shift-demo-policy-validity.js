// Ajusta la vigencia de la póliza sintética de la demo SIN cambiar montos, cláusulas ni maquetación.
// El PDF es una exportación de Word: el texto está en cadenas de fuentes simples (WinAnsi) partidas
// letra por letra con ajustes de espaciado, así que «01/01/2027» no aparece contiguo. Se lee el texto
// a través de esas divisiones y se sustituyen SOLO las cifras indicadas por otras cifras: en estas
// fuentes todas miden lo mismo, por lo que nada se desplaza.
// Uso: node scripts/shift-demo-policy-validity.js <entrada.pdf> <salida.pdf>
// Datos sintéticos: el documento sigue diciendo FICTICIO.
const fs = require('node:fs');
const { PDFDocument, PDFName, PDFArray, PDFRef, PDFRawStream, decodePDFRawStream } = require('pdf-lib');

// Mismo largo en ambos lados y solo cifras y «/»: así la maquetación no cambia.
const REPLACEMENTS = [
  ['01/01/2027', '01/07/2026'], // inicio de vigencia y fecha de inicio individual
  ['31/12/2027', '30/06/2027'], // finalización de vigencia
];

const bytesOf = (stream) => Buffer.from(decodePDFRawStream(stream).decode());
const PLAIN = /^[0-9/]$/;

/** Caracteres de las cadenas `( … )` en orden de lectura, con su posición exacta en el flujo. */
function readChars(content) {
  const chars = [];
  let font = null;
  const token = /\/([A-Za-z0-9_.#-]+)\s+-?[\d.]+\s+Tf|\(((?:\\[\s\S]|[^\\()])*)\)/g;
  for (const match of content.matchAll(token)) {
    if (match[1] !== undefined) {
      font = match[1];
      continue;
    }
    const body = match[2];
    const base = match.index + 1;
    for (let i = 0; i < body.length; i++) {
      if (body[i] === '\\') {
        const octal = body.slice(i + 1).match(/^[0-7]{1,3}/);
        i += octal ? octal[0].length : 1; // escape: nunca es una cifra ni «/», se salta
        chars.push({ font, ch: '\u0000', at: -1 });
      } else chars.push({ font, ch: body[i], at: base + i });
    }
  }
  return chars;
}

/** Aplica REPLACEMENTS; devuelve el flujo nuevo y cuántas sustituciones hizo. */
function patchContent(content) {
  const chars = readChars(content);
  const out = content.split('');
  let changes = 0;
  for (const [from, to] of REPLACEMENTS) {
    for (let i = 0; i + from.length <= chars.length; i++) {
      const slice = chars.slice(i, i + from.length);
      const same =
        slice.every((c) => c.font === slice[0].font && c.at >= 0) && slice.map((c) => c.ch).join('') === from;
      if (!same) continue;
      slice.forEach((c, j) => {
        if (!PLAIN.test(c.ch) || !PLAIN.test(to[j])) throw new Error('Solo se admiten cifras y «/»');
        out[c.at] = to[j];
        c.ch = to[j];
      });
      changes += 1;
      i += from.length - 1;
    }
  }
  return { content: out.join(''), changes };
}

async function main([input, output]) {
  if (!input || !output) throw new Error('Uso: node scripts/shift-demo-policy-validity.js <entrada.pdf> <salida.pdf>');
  const doc = await PDFDocument.load(fs.readFileSync(input), { updateMetadata: false });
  let total = 0;
  for (const page of doc.getPages()) {
    const contents = page.node.get(PDFName.of('Contents'));
    const refs = contents instanceof PDFArray ? contents.asArray() : [contents];
    for (const ref of refs) {
      if (!(ref instanceof PDFRef)) continue;
      const stream = doc.context.lookup(ref, PDFRawStream);
      const { content, changes } = patchContent(bytesOf(stream).toString('latin1'));
      if (!changes) continue;
      doc.context.assign(ref, doc.context.flateStream(Buffer.from(content, 'latin1')));
      total += changes;
    }
  }
  if (total === 0) throw new Error('No se encontró ninguna fecha que sustituir');
  fs.writeFileSync(output, await doc.save({ useObjectStreams: false }));
  process.stdout.write(`Sustituciones aplicadas: ${total}\n`);
}

if (require.main === module)
  main(process.argv.slice(2)).catch((error) => {
    process.stderr.write(`${error.message}\n`);
    process.exit(1);
  });

module.exports = { REPLACEMENTS, main, patchContent, readChars };
