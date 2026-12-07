const crypto = require('node:crypto');
const storage = require('../../src/modules/document-management/document-storage.service');

describe('validación y almacenamiento de documentos', () => {
  test('acepta solo PDF pequeño con firma y calcula SHA-256', () => {
    const file = { buffer: Buffer.from('%PDF-1.7\nsynthetic'), size: 17, mimetype: 'application/pdf' };
    expect(storage.validatePdfUpload(file)).toEqual({
      size: 17,
      sha256: crypto.createHash('sha256').update(file.buffer).digest('hex'),
    });
  });
  test.each([
    null,
    { buffer: Buffer.from('plain text'), size: 10, mimetype: 'application/pdf' },
    { buffer: Buffer.from('%PDF-1.7'), size: 8, mimetype: 'text/plain' },
  ])('rechaza formato ausente o no PDF', (file) => {
    try {
      storage.validatePdfUpload(file);
      throw new Error('expected failure');
    } catch (error) {
      expect(error.code).toMatch(/^INVALID_PDF_/);
    }
  });
  test('el nombre de clave no puede introducir rutas', async () => {
    await expect(storage.read('..\\private.pdf')).rejects.toMatchObject({ code: 'NOT_FOUND' });
  });
  test('PDF con estructura truncada no se acepta como legible', async () => {
    await expect(
      storage.inspectPdf({ buffer: Buffer.from('%PDF-1.7\ntruncated'), size: 18, mimetype: 'application/pdf' }),
    ).rejects.toMatchObject({ code: 'INVALID_PDF_CONTENT' });
  });
});
