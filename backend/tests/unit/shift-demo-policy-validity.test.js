// Ajuste de la vigencia de la póliza sintética de la demo: solo cambian las fechas indicadas.
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { PDFDocument, PDFName, PDFArray, PDFRef, PDFRawStream, decodePDFRawStream } = require('pdf-lib');
const { REPLACEMENTS, main, patchContent, readChars } = require('../../scripts/shift-demo-policy-validity');

const textOf = (content) =>
  readChars(content)
    .map((c) => c.ch)
    .join('');

describe('patchContent', () => {
  test('sustituye una fecha partida letra por letra con ajustes de espaciado', () => {
    const content =
      'BT /F1 10 Tf [(I)-5(nicio)] TJ [(0)4(1)-3(/)4(0)-2(1)4(/)-3(2)4(0)-2(2)4(7)] TJ [( a las 00:00)] TJ ET';
    const { content: patched, changes } = patchContent(content);
    expect(changes).toBe(1);
    expect(textOf(patched)).toBe('Inicio01/07/2026 a las 00:00');
    // Solo cambiaron cifras: el resto del flujo (operadores, ajustes y posiciones) queda idéntico.
    expect(patched.replace(/[0-9]/g, '#')).toBe(content.replace(/[0-9]/g, '#'));
  });

  test('sustituye ambas fechas y cuenta cada una', () => {
    const content = 'BT /F1 10 Tf [(01/01/2027\u2013)] TJ [(31/12/2027)] TJ ET'.replace('\u2013', '-');
    const { content: patched, changes } = patchContent(content);
    expect(changes).toBe(2);
    expect(textOf(patched)).toBe('01/07/2026-30/06/2027');
  });

  test('no toca montos ni otras fechas parecidas', () => {
    const content = 'BT /F1 10 Tf [(\u20A1 12.000.000 | 01/01/2026 | 12/12/2026 | 31/12/2026 | 2027)] TJ ET';
    expect(patchContent(content)).toEqual({ content, changes: 0 });
  });

  test('una fecha con una fuente distinta a mitad de camino no se mezcla', () => {
    const content = 'BT /F1 10 Tf [(01/01/)] TJ /F3 10 Tf [(2027)] TJ ET';
    expect(patchContent(content).changes).toBe(0);
  });

  test('las secuencias de escape no cuentan como cifras', () => {
    const content = 'BT /F1 10 Tf [(01/01/\\0522027)] TJ ET';
    expect(patchContent(content).changes).toBe(0);
  });

  test('solo se admiten sustituciones del mismo largo, de cifras y «/»', () => {
    for (const [from, to] of REPLACEMENTS) {
      expect(to).toHaveLength(from.length);
      expect(from).toMatch(/^[0-9/]+$/);
      expect(to).toMatch(/^[0-9/]+$/);
    }
  });
});

describe('PDF real de la demo', () => {
  const source = path.resolve(
    __dirname,
    '../../../docs/demo/Poliza_SegurVida_Medico_Integral_Empresarial_v1.0_2026-12-12.pdf',
  );
  const pageTexts = async (file) => {
    const doc = await PDFDocument.load(fs.readFileSync(file), { updateMetadata: false });
    return doc.getPages().map((page) => {
      const contents = page.node.get(PDFName.of('Contents'));
      const refs = contents instanceof PDFArray ? contents.asArray() : [contents];
      return refs
        .filter((ref) => ref instanceof PDFRef)
        .map((ref) =>
          textOf(Buffer.from(decodePDFRawStream(doc.context.lookup(ref, PDFRawStream)).decode()).toString('latin1')),
        )
        .join('');
    });
  };

  test('la vigencia pasa a 01/07/2026–30/06/2027 y todo lo demás queda igual', async () => {
    const out = path.join(os.tmpdir(), `vigencia-${process.pid}.pdf`);
    try {
      await main([source, out]);
      const before = (await pageTexts(source)).join('\n');
      const after = (await pageTexts(out)).join('\n');
      expect(before).toMatch(/01\/01\/2027/);
      expect(after).not.toMatch(/01\/01\/2027|31\/12\/2027/);
      expect(after.match(/01\/07\/2026/g)).toHaveLength(3);
      expect(after.match(/30\/06\/2027/g)).toHaveLength(2);
      // Idéntico salvo las cinco fechas: al deshacer la sustitución se obtiene el texto original.
      expect(after.replaceAll('01/07/2026', '01/01/2027').replaceAll('30/06/2027', '31/12/2027')).toBe(before);
      expect(after).toMatch(/FICTICIO/i);
      expect((after.match(/\u20A1/g) ?? []).length).toBe((before.match(/\u20A1/g) ?? []).length);
    } finally {
      fs.rmSync(out, { force: true });
    }
  });
});
