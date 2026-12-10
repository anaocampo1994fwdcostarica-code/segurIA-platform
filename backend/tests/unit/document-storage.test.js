const crypto = require('node:crypto');
const fs = require('node:fs/promises');
const os = require('node:os');
const path = require('node:path');
const { createSyntheticPdf } = require('../support/synthetic-pdf');

const previousStoragePath = process.env.DOCUMENT_STORAGE_PATH;
const storageRoot = path.join(os.tmpdir(), `seguria-document-unit-${crypto.randomUUID()}`);
process.env.DOCUMENT_STORAGE_PATH = storageRoot;
jest.resetModules();
const storage = require('../../src/modules/document-management/document-storage.service');

afterAll(async () => {
  await fs.rm(storageRoot, { recursive: true, force: true });
  if (previousStoragePath === undefined) delete process.env.DOCUMENT_STORAGE_PATH;
  else process.env.DOCUMENT_STORAGE_PATH = previousStoragePath;
});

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
    { buffer: 'not a buffer', size: 10, mimetype: 'application/pdf' },
    { buffer: Buffer.from('%PDF-1.7'), size: 7, mimetype: 'application/pdf' },
    { buffer: Buffer.from('%PDF-1.7'), size: storage.MAX_BYTES + 1, mimetype: 'application/pdf' },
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
    await expect(storage.remove('..\\private.pdf')).rejects.toMatchObject({ code: 'NOT_FOUND' });
  });
  test('PDF con estructura truncada no se acepta como legible', async () => {
    await expect(
      storage.inspectPdf({ buffer: Buffer.from('%PDF-1.7\ntruncated'), size: 18, mimetype: 'application/pdf' }),
    ).rejects.toMatchObject({ code: 'INVALID_PDF_CONTENT' });
  });

  test('acepta una firma PDF precedida por datos binarios permitidos', () => {
    const buffer = Buffer.concat([Buffer.alloc(64, 0), Buffer.from('%PDF-1.7 synthetic')]);
    expect(storage.validatePdfUpload({ buffer, size: buffer.length, mimetype: 'application/pdf' }).size).toBe(
      buffer.length,
    );
  });

  test('extrae texto PDF, deja sin texto en revisión y limita páginas y caracteres', async () => {
    const withText = createSyntheticPdf('Synthetic coverage text');
    await expect(
      storage.inspectPdf({ buffer: withText, size: withText.length, mimetype: 'application/pdf' }),
    ).resolves.toMatchObject({ pageCount: 1, status: 'succeeded' });

    const withoutText = createSyntheticPdf('');
    await expect(
      storage.inspectPdf({ buffer: withoutText, size: withoutText.length, mimetype: 'application/pdf' }),
    ).resolves.toMatchObject({ pageCount: 1, status: 'needs_review' });

    const manyPages = createSyntheticPdf('page', 201);
    await expect(
      storage.inspectPdf({ buffer: manyPages, size: manyPages.length, mimetype: 'application/pdf' }),
    ).rejects.toMatchObject({ code: 'PDF_LIMIT_EXCEEDED' });

    const longText = createSyntheticPdf('A'.repeat(50_001), 20);
    await expect(
      storage.inspectPdf({ buffer: longText, size: longText.length, mimetype: 'application/pdf' }),
    ).rejects.toMatchObject({ code: 'PDF_LIMIT_EXCEEDED' });
  }, 30000);

  test('put, read y remove usan claves aleatorias privadas; demo falla cerrado', async () => {
    const file = { buffer: createSyntheticPdf(), mimetype: 'application/pdf' };
    const key = await storage.put(file);
    expect(key).toMatch(/^[a-f0-9-]{36}\.pdf$/i);
    await expect(storage.read(key)).resolves.toEqual(file.buffer);
    await storage.remove(key);
    await expect(storage.read(key)).rejects.toMatchObject({ code: 'NOT_FOUND' });
    await expect(storage.remove(key)).resolves.toBeUndefined();

    process.env.APP_ENV = 'demo';
    await expect(storage.put(file)).rejects.toMatchObject({ code: 'DOCUMENT_STORAGE_UNAVAILABLE' });
    process.env.APP_ENV = 'test';
  });

  test('un fallo creando el directorio no deja un archivo parcial', async () => {
    await fs.rm(storageRoot, { recursive: true, force: true });
    await fs.writeFile(storageRoot, 'synthetic obstruction');
    await expect(storage.put({ buffer: Buffer.from('%PDF-1.7') })).rejects.toMatchObject({
      code: 'DOCUMENT_STORAGE_UNAVAILABLE',
    });
    await fs.rm(storageRoot, { force: true });
  });

  test('verifyStorage comprueba la escritura local con la identidad del proceso y falla al arrancar si no puede', async () => {
    await expect(storage.verifyStorage()).resolves.toBeUndefined();
    expect(await fs.readdir(storageRoot)).toEqual([]);
    await fs.rm(storageRoot, { recursive: true, force: true });
    await fs.writeFile(storageRoot, 'synthetic obstruction');
    await expect(storage.verifyStorage()).rejects.toThrow(/no es escribible para este proceso/);
    await fs.rm(storageRoot, { force: true });
  });

  test('un fallo de escritura se registra solo con el código del sistema, sin rutas', async () => {
    const spy = jest.spyOn(console, 'error').mockImplementation(() => {});
    await fs.rm(storageRoot, { recursive: true, force: true });
    await fs.writeFile(storageRoot, 'synthetic obstruction');
    await expect(storage.put({ buffer: Buffer.from('%PDF-1.7') })).rejects.toMatchObject({
      code: 'DOCUMENT_STORAGE_UNAVAILABLE',
    });
    const logged = spy.mock.calls.flat().join(' ');
    expect(logged).toMatch(/escritura local/);
    expect(logged).not.toContain(storageRoot);
    spy.mockRestore();
    await fs.rm(storageRoot, { force: true });
  });
});
