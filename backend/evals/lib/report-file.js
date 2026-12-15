// Escritura de informes de evaluación sin sobrescribir: marca hasta milisegundos y creación exclusiva.
// En modo real tampoco se pisa un --out existente: es evidencia de consumo.
const fs = require('node:fs');
const path = require('node:path');

function writeReport({ root, out, mode, generatedAt, live }, content) {
  const stamp = generatedAt.replace(/[-:.]/g, '').replace('Z', '');
  const base = path.resolve(root, out ?? `evals/reports/${mode}-${stamp}.json`);
  fs.mkdirSync(path.dirname(base), { recursive: true });
  // Un --out explícito en simulado puede regenerarse (p. ej. la estimación del protocolo).
  if (out && !live) {
    fs.writeFileSync(base, content);
    return base;
  }
  const extension = path.extname(base);
  const stem = base.slice(0, base.length - extension.length);
  for (let index = 1; index <= 100; index += 1) {
    const file = index === 1 ? base : `${stem}-${index}${extension}`;
    try {
      fs.writeFileSync(file, content, { flag: 'wx' });
      return file;
    } catch (error) {
      if (error.code !== 'EEXIST') throw error;
    }
  }
  throw new Error('No se pudo crear el informe sin sobrescribir otro');
}

module.exports = { writeReport };
