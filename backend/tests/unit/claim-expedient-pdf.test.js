const { PDFDocument } = require('pdf-lib');
const { createSyntheticPdf } = require('../support/synthetic-pdf');
const { createSyntheticPng } = require('../support/synthetic-image');

jest.mock('../../src/modules/document-management/document.service', () => ({ download: jest.fn() }));

const documents = require('../../src/modules/document-management/document.service');
const { compose, exifTransform } = require('../../src/modules/claims-tracking/expedient-pdf.service');

describe('composición local de expedientes PDF', () => {
  const ctx = { role: 'insured', userId: 'user-synthetic' };
  const pdf = createSyntheticPdf('Synthetic source', 2);
  const png = createSyntheticPng();

  beforeEach(() => {
    documents.download.mockImplementation(async (_context, id) => ({
      buffer: id === 'image' ? png : pdf,
      mimeType: id === 'image' ? 'image/png' : 'application/pdf',
    }));
  });

  test('combina PNG y páginas PDF reordenadas sin depender de proveedores externos', async () => {
    const result = await compose(
      ctx,
      new Map([
        ['image', { documentId: 'image', mimeType: 'image/png' }],
        ['pdf', { documentId: 'pdf', mimeType: 'application/pdf' }],
      ]),
      {
        documents: [
          {
            documentId: 'image',
            position: 0,
            pages: [{ sourcePage: 1, position: 0, included: true, rotation: 0 }],
          },
          {
            documentId: 'pdf',
            position: 1,
            pages: [
              { sourcePage: 2, position: 0, included: true, rotation: 90 },
              { sourcePage: 1, position: 1, included: false, rotation: 0 },
            ],
          },
        ],
      },
    );
    const generated = await PDFDocument.load(result.buffer);
    expect(result.pageCount).toBe(2);
    expect(generated.getPageCount()).toBe(2);
    expect(documents.download).toHaveBeenCalledTimes(2);
  });

  test('rechaza una composición vacía y referencias ajenas al conjunto autorizado', async () => {
    await expect(compose(ctx, new Map(), { documents: [] })).rejects.toMatchObject({ code: 'EMPTY_EXPEDIENT' });
    await expect(
      compose(ctx, new Map(), {
        documents: [
          { documentId: 'foreign', position: 0, pages: [{ sourcePage: 1, position: 0, included: true, rotation: 0 }] },
        ],
      }),
    ).rejects.toMatchObject({ code: 'INVALID_EXPEDIENT_SOURCE' });
  });

  test.each([
    [1, { rotation: 0, flipX: false, flipY: false }],
    [2, { rotation: 0, flipX: true, flipY: false }],
    [3, { rotation: 180, flipX: false, flipY: false }],
    [4, { rotation: 0, flipX: false, flipY: true }],
    [5, { rotation: 270, flipX: true, flipY: false }],
    [6, { rotation: 90, flipX: false, flipY: false }],
    [7, { rotation: 90, flipX: true, flipY: false }],
    [8, { rotation: 270, flipX: false, flipY: false }],
  ])('interpreta la orientación EXIF %i', (orientation, expected) => {
    expect(exifTransform(orientation)).toEqual(expected);
  });
});
