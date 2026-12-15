const {
  PDFDocument,
  degrees,
  popGraphicsState,
  pushGraphicsState,
  rotateDegrees,
  scale: scaleAxes,
  translate,
} = require('pdf-lib');
const documents = require('../document-management/document.service');
const storage = require('../document-management/document-storage.service');
const { flattenAnnotations } = require('./pdf-annotations');
const AppError = require('../../shared/errors/AppError');

const PAGE_LIMIT = 200;
const PAGE_SIZE = [595.28, 841.89]; // A4, puntos PDF.
const MARGIN = 24;
const invalid = () =>
  new AppError(400, 'INVALID_EXPEDIENT_SOURCE', 'No se pudo procesar uno de los documentos seleccionados');

// Giros en sentido HORARIO (como /Rotate en PDF y el navegador), aplicados después del reflejo.
function exifTransform(orientation) {
  const transforms = {
    1: { rotation: 0, flipX: false, flipY: false },
    2: { rotation: 0, flipX: true, flipY: false },
    3: { rotation: 180, flipX: false, flipY: false },
    4: { rotation: 0, flipX: false, flipY: true },
    5: { rotation: 270, flipX: true, flipY: false },
    6: { rotation: 90, flipX: false, flipY: false },
    7: { rotation: 90, flipX: true, flipY: false },
    8: { rotation: 270, flipX: false, flipY: false },
  };
  return transforms[orientation] ?? transforms[1];
}

async function sourceBytes(ctx, documentRow) {
  const content = await documents.download(ctx, documentRow.documentId);
  if (content.mimeType !== documentRow.mimeType) throw invalid();
  return content.buffer;
}

async function compose(ctx, sources, manifest, { title = 'Expediente de reembolso SegurIA' } = {}) {
  const output = await PDFDocument.create();
  output.setTitle(title);
  output.setSubject('Copia organizada de documentos aportados por la persona asegurada');
  output.setCreator('SegurIA');
  let pageCount = 0;

  for (const entry of manifest.documents) {
    const source = sources.get(entry.documentId);
    if (!source) throw invalid();
    // Un original sin páginas incluidas ni se abre: no puede bloquear el resto del expediente.
    if (!entry.pages.some((item) => item.included)) continue;
    const bytes = await sourceBytes(ctx, source);
    if (source.mimeType === 'application/pdf') {
      let input;
      try {
        input = await PDFDocument.load(bytes, { updateMetadata: false, throwOnInvalidObject: true });
        await flattenAnnotations(input);
      } catch {
        throw invalid();
      }
      const pages = input.getPages();
      if (pages.length < 1 || pages.length > PAGE_LIMIT) throw invalid();
      for (const item of entry.pages) {
        if (!item.included) continue;
        const page = pages[item.sourcePage - 1];
        if (!page) throw invalid();
        const [copy] = await output.copyPages(input, [item.sourcePage - 1]);
        copy.setRotation(degrees((page.getRotation().angle + item.rotation) % 360));
        output.addPage(copy);
        pageCount += 1;
      }
    } else {
      const imageInfo = storage.inspectClaimImage(bytes, source.mimeType);
      if (entry.pages.length !== 1 || entry.pages[0].sourcePage !== 1) throw invalid();
      // pdf-lib ignora el byteOffset de un Buffer tomado del pool de Node: se le pasa una copia propia.
      const own = new Uint8Array(bytes);
      const image = source.mimeType === 'image/png' ? await output.embedPng(own) : await output.embedJpg(own);
      const exif = exifTransform(imageInfo.orientation);
      const rotation = (exif.rotation + entry.pages[0].rotation) % 360;
      const rotated = rotation === 90 || rotation === 270;
      const naturalWidth = rotated ? image.height : image.width;
      const naturalHeight = rotated ? image.width : image.height;
      const scale = Math.min((PAGE_SIZE[0] - MARGIN * 2) / naturalWidth, (PAGE_SIZE[1] - MARGIN * 2) / naturalHeight);
      const width = image.width * scale;
      const height = image.height * scale;
      const page = output.addPage(PAGE_SIZE);
      // El origen se lleva al centro de la hoja para que girar o reflejar no desplace la imagen.
      // El eje Y de PDF apunta hacia arriba: un giro horario es un ángulo negativo.
      page.pushOperators(
        pushGraphicsState(),
        translate(PAGE_SIZE[0] / 2, PAGE_SIZE[1] / 2),
        rotateDegrees(-rotation),
        scaleAxes(exif.flipX ? -1 : 1, exif.flipY ? -1 : 1),
      );
      page.drawImage(image, { x: -width / 2, y: -height / 2, width, height });
      page.pushOperators(popGraphicsState());
      pageCount += 1;
    }
    if (pageCount > PAGE_LIMIT)
      throw new AppError(400, 'EXPEDIENT_PAGE_LIMIT', 'El expediente puede tener hasta 200 páginas');
  }
  if (pageCount < 1) throw new AppError(400, 'EMPTY_EXPEDIENT', 'Incluya al menos una página en el expediente');
  const bytes = await output.save({ useObjectStreams: true, addDefaultPage: false });
  // El almacenamiento de documentos admite hasta 15 MB: se avisa también en la vista previa.
  if (bytes.length > storage.MAX_BYTES)
    throw new AppError(400, 'EXPEDIENT_TOO_LARGE', 'El PDF consolidado supera 15 MB. Retire o reduzca documentos.');
  return { buffer: Buffer.from(bytes), pageCount };
}

module.exports = { PAGE_LIMIT, compose, exifTransform };
