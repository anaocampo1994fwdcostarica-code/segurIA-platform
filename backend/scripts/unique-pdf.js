// Pruebas y evaluaciones: el backend rechaza (409) un PDF ya cargado por el mismo titular.
// Un comentario PDF final cambia la huella sin alterar páginas ni texto.
const { randomUUID } = require('node:crypto');

const uniquePdf = (pdf) => Buffer.concat([pdf, Buffer.from(`\n% sintetico ${randomUUID()}\n`)]);

module.exports = { uniquePdf };
