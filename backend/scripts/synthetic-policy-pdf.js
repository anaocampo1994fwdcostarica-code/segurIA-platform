// Genera una póliza FICTICIA en PDF para pruebas y demostraciones (sin datos reales).
// Uso: node scripts/synthetic-policy-pdf.js <ruta-de-salida.pdf>
const fs = require('node:fs');

const SYNTHETIC_PAGES = [
  [
    'POLIZA SINTETICA DE DEMOSTRACION - DOCUMENTO FICTICIO SIN VALIDEZ',
    'Aseguradora Ficticia de Pruebas. Ramo medico.',
    'COBERTURA: Hospitalización por accidente hasta CRC 5000000 por año póliza.',
    'COBERTURA: Consulta médica ambulatoria en la red de proveedores ficticia.',
    'DEDUCIBLE: Deducible anual de CRC 100000 por persona asegurada.',
    'COPAGO: Copago del 20 por ciento en consultas ambulatorias.',
    'LIMITE: Límite máximo anual de CRC 10000000 por persona asegurada.',
  ],
  [
    'CONDICIONES SINTETICAS - PAGINA 2',
    'EXCLUSION: No se cubren cirugías estéticas ni tratamientos cosméticos.',
    'EXCLUSION: No se cubren lesiones por competencias deportivas profesionales.',
    'PERIODO DE ESPERA: Treinta días desde el inicio para enfermedades no accidentales.',
    'REQUISITO: Factura original del proveedor médico para solicitar reembolso.',
    'REQUISITO: Informe médico firmado que describa la atención recibida.',
  ],
];

const escape = (line) => line.replace(/[\\()]/g, '\\$&');

/** @param {string[][]} pages líneas por página (caracteres Latin-1). */
function createPolicyPdf(pages = SYNTHETIC_PAGES) {
  const objects = ['<< /Type /Catalog /Pages 2 0 R >>'];
  const kids = pages.map((_, index) => `${3 + index * 2} 0 R`).join(' ');
  objects.push(`<< /Type /Pages /Kids [${kids}] /Count ${pages.length} >>`);
  pages.forEach((lines, index) => {
    // Una línea con tabuladores se coloca en celdas (columnas) para simular tablas del PDF.
    const stream = lines
      .map((line, row) =>
        line
          .split('\t')
          .map((cell, column) => `BT /F1 10 Tf ${30 + column * 190} ${760 - row * 22} Td (${escape(cell)}) Tj ET`)
          .join('\n'),
      )
      .join('\n');
    objects.push(
      `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Resources << /Font << /F1 ${3 + pages.length * 2} 0 R >> >> /Contents ${4 + index * 2} 0 R >>`,
      `<< /Length ${Buffer.byteLength(stream, 'latin1')} >>\nstream\n${stream}\nendstream`,
    );
  });
  objects.push('<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>');
  let content = '%PDF-1.4\n';
  const offsets = [];
  objects.forEach((object, index) => {
    offsets.push(Buffer.byteLength(content, 'latin1'));
    content += `${index + 1} 0 obj\n${object}\nendobj\n`;
  });
  const xref = Buffer.byteLength(content, 'latin1');
  content += `xref\n0 ${objects.length + 1}\n0000000000 65535 f \n`;
  offsets.forEach((offset) => {
    content += `${String(offset).padStart(10, '0')} 00000 n \n`;
  });
  content += `trailer\n<< /Size ${objects.length + 1} /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF`;
  return Buffer.from(content, 'latin1');
}

if (require.main === module) {
  const target = process.argv[2];
  if (!target) {
    process.stderr.write('Uso: node scripts/synthetic-policy-pdf.js <ruta-de-salida.pdf>\n');
    process.exitCode = 1;
  } else {
    fs.writeFileSync(target, createPolicyPdf());
  }
}

module.exports = { SYNTHETIC_PAGES, createPolicyPdf };
