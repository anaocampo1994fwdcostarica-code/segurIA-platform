const crypto = require('node:crypto');
const storage = require('../../src/modules/document-management/document-storage.service');
const schema = require('../../src/modules/claims-tracking/claims.schema');
const { createSyntheticPdf } = require('../support/synthetic-pdf');
const { createSyntheticJpeg, createSyntheticPng } = require('../support/synthetic-image');

describe('validación sintética de entradas de expediente', () => {
  test('acepta PDF e imagen PNG con contenido y dimensiones válidos', () => {
    const pdf = createSyntheticPdf();
    const png = createSyntheticPng(8, 6);
    const jpeg = createSyntheticJpeg();
    expect(storage.validateClaimUpload({ buffer: pdf, size: pdf.length, mimetype: 'application/pdf' })).toMatchObject({
      extension: 'pdf',
      mimeType: 'application/pdf',
      sha256: crypto.createHash('sha256').update(pdf).digest('hex'),
    });
    expect(storage.validateClaimUpload({ buffer: png, size: png.length, mimetype: 'image/png' })).toMatchObject({
      extension: 'png',
      image: { width: 8, height: 6, orientation: 1 },
    });
    expect(storage.validateClaimUpload({ buffer: jpeg, size: jpeg.length, mimetype: 'image/jpeg' })).toMatchObject({
      extension: 'jpg',
      image: { width: 2, height: 2 },
    });
  });

  test.each([
    { buffer: Buffer.from('synthetic text'), size: 14, mimetype: 'image/png' },
    { buffer: createSyntheticPng(), size: createSyntheticPng().length, mimetype: 'image/jpeg' },
    {
      buffer: Buffer.from([
        137, 80, 78, 71, 13, 10, 26, 10, 0, 0, 0, 13, 73, 72, 68, 82, 0, 0, 0x13, 0x88, 0, 0, 0x13, 0x88,
      ]),
      size: 24,
      mimetype: 'image/png',
    },
  ])('rechaza imágenes inválidas, con MIME inconsistente o dimensiones excesivas', (file) => {
    expect(() => storage.validateClaimUpload(file)).toThrow();
  });

  test('rechaza un PNG con un segundo IHDR que ocultaría sus dimensiones reales', () => {
    const real = createSyntheticPng(2, 2);
    const header = createSyntheticPng(5000, 1).subarray(8, 33); // trozo IHDR completo
    const forged = Buffer.concat([real.subarray(0, 33), header, real.subarray(33)]);
    expect(() => storage.validateClaimUpload({ buffer: forged, size: forged.length, mimetype: 'image/png' })).toThrow(
      expect.objectContaining({ code: 'INVALID_IMAGE_CONTENT' }),
    );
  });

  test('no confunde un trozo de tipo falsificado con el final del PNG', () => {
    const real = createSyntheticPng(2, 2);
    const fakeEnd = Buffer.from([0, 0, 0, 0, 0xc9, 0x45, 0x4e, 0x44, 0, 0, 0, 0]);
    const header = createSyntheticPng(5000, 1).subarray(8, 33);
    const forged = Buffer.concat([real.subarray(0, 33), fakeEnd, header, real.subarray(33)]);
    expect(() => storage.validateClaimUpload({ buffer: forged, size: forged.length, mimetype: 'image/png' })).toThrow(
      expect.objectContaining({ code: 'INVALID_IMAGE_CONTENT' }),
    );
  });

  test('rechaza HEIC de forma explícita', () => {
    const heic = Buffer.from('000000186674797068656963');
    expect(() => storage.validateClaimUpload({ buffer: heic, size: heic.length, mimetype: 'image/heic' })).toThrow(
      expect.objectContaining({ code: 'UNSUPPORTED_DOCUMENT_TYPE' }),
    );
  });

  test('el manifiesto exige páginas únicas, giros permitidos y versión conocida', () => {
    const id = crypto.randomUUID();
    expect(
      schema.parse(schema.expedientManifest, {
        schemaVersion: 1,
        documents: [
          { documentId: id, position: 0, pages: [{ sourcePage: 1, position: 0, included: true, rotation: 90 }] },
        ],
      }),
    ).not.toBeNull();
    expect(
      schema.parse(schema.expedientManifest, {
        schemaVersion: 2,
        documents: [
          { documentId: id, position: 0, pages: [{ sourcePage: 1, position: 0, included: true, rotation: 45 }] },
        ],
      }),
    ).toBeNull();
  });
});
