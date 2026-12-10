// Regresión: dónde y cómo queda cada imagen dentro del PDF consolidado. Mide la matriz real de
// dibujo (no el número de páginas): una foto girada llegó a quedar fuera de la hoja.
const { createSyntheticJpeg, createSyntheticPng } = require('../support/synthetic-image');

jest.mock('../../src/modules/document-management/document.service', () => ({ download: jest.fn() }));

const documents = require('../../src/modules/document-management/document.service');
const { compose } = require('../../src/modules/claims-tracking/expedient-pdf.service');

const [PAGE_WIDTH, PAGE_HEIGHT] = [595.28, 841.89];
const ctx = { role: 'insured', userId: 'usuario-sintetico' };

function withExifOrientation(jpeg, orientation) {
  const tiff = Buffer.alloc(26);
  tiff.write('MM', 0, 'ascii');
  tiff.writeUInt16BE(42, 2);
  tiff.writeUInt32BE(8, 4);
  tiff.writeUInt16BE(1, 8); // una entrada
  tiff.writeUInt16BE(0x0112, 10); // Orientation
  tiff.writeUInt16BE(3, 12); // SHORT
  tiff.writeUInt32BE(1, 14);
  tiff.writeUInt16BE(orientation, 18);
  const body = Buffer.concat([Buffer.from('Exif\0\0', 'binary'), tiff]);
  const header = Buffer.from([0xff, 0xe1, 0, 0]);
  header.writeUInt16BE(body.length + 2, 2);
  return Buffer.concat([jpeg.subarray(0, 2), header, body, jpeg.subarray(2)]);
}

const multiply = (m, n) => [
  m[0] * n[0] + m[2] * n[1],
  m[1] * n[0] + m[3] * n[1],
  m[0] * n[2] + m[2] * n[3],
  m[1] * n[2] + m[3] * n[3],
  m[0] * n[4] + m[2] * n[5] + m[4],
  m[1] * n[4] + m[3] * n[5] + m[5],
];

/** Posición final de las esquinas de la imagen original y su caja en la hoja. */
async function placement(buffer, mimeType, rotation = 0) {
  documents.download.mockResolvedValue({ buffer, mimeType });
  const result = await compose(ctx, new Map([['img', { documentId: 'img', mimeType }]]), {
    documents: [{ documentId: 'img', position: 0, pages: [{ sourcePage: 1, position: 0, included: true, rotation }] }],
  });
  const pdfjs = await import('pdfjs-dist/legacy/build/pdf.mjs');
  const task = pdfjs.getDocument({ data: new Uint8Array(result.buffer), isEvalSupported: false });
  const page = await (await task.promise).getPage(1);
  const { fnArray, argsArray } = await page.getOperatorList();
  let matrix = [1, 0, 0, 1, 0, 0];
  const stack = [];
  let painted = null;
  fnArray.forEach((fn, index) => {
    if (fn === pdfjs.OPS.save) stack.push(matrix);
    else if (fn === pdfjs.OPS.restore) matrix = stack.pop();
    else if (fn === pdfjs.OPS.transform) matrix = multiply(matrix, Array.from(argsArray[index]));
    else if (fn === pdfjs.OPS.paintImageXObject) painted = matrix;
  });
  await task.destroy();
  const at = (x, y) => [painted[0] * x + painted[2] * y + painted[4], painted[1] * x + painted[3] * y + painted[5]];
  const corners = [at(0, 0), at(1, 0), at(0, 1), at(1, 1)];
  const xs = corners.map(([x]) => x);
  const ys = corners.map(([, y]) => y);
  const box = { left: Math.min(...xs), right: Math.max(...xs), bottom: Math.min(...ys), top: Math.max(...ys) };
  const name = ([x, y]) => `${y > (box.top + box.bottom) / 2 ? 'T' : 'B'}${x > (box.left + box.right) / 2 ? 'R' : 'L'}`;
  // En el espacio de la imagen, (0,1) es su esquina superior izquierda y (1,1) la superior derecha.
  return { box, topLeft: name(at(0, 1)), topRight: name(at(1, 1)) };
}

function expectCentredOnPage({ box }) {
  expect(box.left).toBeGreaterThanOrEqual(0);
  expect(box.bottom).toBeGreaterThanOrEqual(0);
  expect(box.right).toBeLessThanOrEqual(PAGE_WIDTH);
  expect(box.top).toBeLessThanOrEqual(PAGE_HEIGHT);
  expect((box.left + box.right) / 2).toBeCloseTo(PAGE_WIDTH / 2, 1);
  expect((box.bottom + box.top) / 2).toBeCloseTo(PAGE_HEIGHT / 2, 1);
}

describe('colocación de imágenes en el expediente', () => {
  const wide = createSyntheticPng(40, 20);

  test('admite un JPEG que no empieza al inicio de su ArrayBuffer (pool de Node)', async () => {
    const jpeg = createSyntheticJpeg();
    const shifted = Buffer.from(new ArrayBuffer(jpeg.length + 64), 64, jpeg.length);
    jpeg.copy(shifted);
    expectCentredOnPage(await placement(shifted, 'image/jpeg'));
  });

  test.each([
    [0, 'TL', 'TR', 2],
    [90, 'TR', 'BR', 0.5],
    [180, 'BR', 'BL', 2],
    [270, 'BL', 'TL', 0.5],
  ])('giro de %i° en sentido horario, dentro de la hoja', async (rotation, topLeft, topRight, ratio) => {
    const result = await placement(wide, 'image/png', rotation);
    expectCentredOnPage(result);
    expect(result).toMatchObject({ topLeft, topRight });
    expect((result.box.right - result.box.left) / (result.box.top - result.box.bottom)).toBeCloseTo(ratio, 3);
  });

  test.each([
    [1, 'TL', 'TR'],
    [2, 'TR', 'TL'],
    [3, 'BR', 'BL'],
    [4, 'BL', 'BR'],
    [5, 'TL', 'BL'],
    [6, 'TR', 'BR'],
    [7, 'BR', 'TR'],
    [8, 'BL', 'TL'],
  ])('orientación EXIF %i aplicada como la ve el navegador', async (orientation, topLeft, topRight) => {
    const result = await placement(withExifOrientation(createSyntheticJpeg(), orientation), 'image/jpeg');
    expectCentredOnPage(result);
    expect(result).toMatchObject({ topLeft, topRight });
  });
});
