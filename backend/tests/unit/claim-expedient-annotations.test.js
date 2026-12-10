// Regresión: el consolidado no puede perder lo rellenado o sellado en el original, ni conservar enlaces.
const { PDFBool, PDFDocument, PDFName, PDFString, StandardFonts, rgb } = require('pdf-lib');

jest.mock('../../src/modules/document-management/document.service', () => ({ download: jest.fn() }));

const documents = require('../../src/modules/document-management/document.service');
const { compose } = require('../../src/modules/claims-tracking/expedient-pdf.service');

const ctx = { role: 'insured', userId: 'usuario-sintetico' };

async function sourceWithAnnotations() {
  const pdf = await PDFDocument.create();
  const page = pdf.addPage([400, 400]);
  const field = pdf.getForm().createTextField('nombre');
  field.setText('Persona Sintetica');
  field.addToPage(page, { x: 40, y: 300, width: 220, height: 30 });

  const font = await pdf.embedFont(StandardFonts.Helvetica);
  const stamp = await PDFDocument.create();
  const stampPage = stamp.addPage([120, 40]);
  stampPage.drawText('SELLADO', {
    x: 10,
    y: 15,
    font: await stamp.embedFont(StandardFonts.Helvetica),
    color: rgb(1, 0, 0),
  });
  const embedded = await pdf.embedPage(stampPage);
  await embedded.embed();
  const { context } = pdf;
  page.node.addAnnot(
    context.register(
      context.obj({ Type: 'Annot', Subtype: 'Stamp', Rect: [40, 100, 160, 140], AP: { N: embedded.ref } }),
    ),
  );
  page.node.addAnnot(
    context.register(
      context.obj({
        Type: 'Annot',
        Subtype: 'Link',
        Rect: [0, 0, 50, 50],
        A: { Type: 'Action', S: 'URI', URI: PDFString.of('https://enlace-sintetico.invalid/rastreo') },
      }),
    ),
  );
  page.drawText('Contenido base', { x: 40, y: 360, font });
  return Buffer.from(await pdf.save());
}

async function composeSingle(buffer, included = true) {
  documents.download.mockResolvedValue({ buffer, mimeType: 'application/pdf' });
  return compose(ctx, new Map([['doc', { documentId: 'doc', mimeType: 'application/pdf' }]]), {
    documents: [{ documentId: 'doc', position: 0, pages: [{ sourcePage: 1, position: 0, included, rotation: 0 }] }],
  });
}

async function textOf(buffer) {
  const pdfjs = await import('pdfjs-dist/legacy/build/pdf.mjs');
  const task = pdfjs.getDocument({ data: new Uint8Array(buffer), isEvalSupported: false });
  const page = await (await task.promise).getPage(1);
  const content = await page.getTextContent();
  const annotations = await page.getAnnotations();
  await task.destroy();
  return { text: content.items.map((item) => item.str).join(' '), annotations };
}

test('conserva campos rellenados y sellos como contenido, sin anotaciones', async () => {
  const result = await composeSingle(await sourceWithAnnotations());
  const { text, annotations } = await textOf(result.buffer);
  expect(text).toContain('Contenido base');
  expect(text).toContain('Persona Sintetica');
  expect(text).toContain('SELLADO');
  expect(annotations).toEqual([]);
});

test('con NeedAppearances dibuja el valor del campo aunque la apariencia guardada esté vacía', async () => {
  const pdf = await PDFDocument.create();
  const page = pdf.addPage([400, 400]);
  const field = pdf.getForm().createTextField('monto');
  field.setText('VALOR REAL');
  field.addToPage(page, { x: 40, y: 300, width: 220, height: 30 });
  const [widget] = field.acroField.getWidgets();
  const empty = pdf.context.register(
    pdf.context.stream('', { Type: 'XObject', Subtype: 'Form', BBox: [0, 0, 220, 30] }),
  );
  widget.dict.set(PDFName.of('AP'), pdf.context.obj({ N: empty }));
  pdf.getForm().acroForm.dict.set(PDFName.of('NeedAppearances'), PDFBool.True);
  const result = await composeSingle(Buffer.from(await pdf.save({ updateFieldAppearances: false })));
  expect((await textOf(result.buffer)).text).toContain('VALOR REAL');
});

test('no arrastra la dirección de un enlace dentro del archivo', async () => {
  const result = await composeSingle(await sourceWithAnnotations());
  const output = await PDFDocument.load(result.buffer);
  const objects = output.context.enumerateIndirectObjects().map(([, object]) => String(object));
  expect(objects.some((object) => object.includes('enlace-sintetico'))).toBe(false);
  expect(output.getPage(0).node.get(PDFName.of('Annots'))).toBeUndefined();
});

test('no abre un original sin páginas incluidas', async () => {
  await expect(composeSingle(Buffer.from('no es un PDF'), false)).rejects.toMatchObject({ code: 'EMPTY_EXPEDIENT' });
  expect(documents.download).not.toHaveBeenCalled();
});

test('un original que no se puede abrir responde un error controlado', async () => {
  await expect(composeSingle(Buffer.from('no es un PDF'))).rejects.toMatchObject({ code: 'INVALID_EXPEDIENT_SOURCE' });
});
