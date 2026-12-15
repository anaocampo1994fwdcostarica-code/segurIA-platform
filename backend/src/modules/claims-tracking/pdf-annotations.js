// Las anotaciones de un original no viajan al expediente (enlaces, adjuntos, comentarios), pero lo
// que se VE en ellas sí es parte del documento: campos rellenados, sellos y firmas visibles. Antes de
// quitarlas se dibuja su apariencia en el contenido de la página.
const {
  PDFArray,
  PDFBool,
  PDFDict,
  PDFDropdown,
  PDFName,
  PDFNumber,
  PDFOptionList,
  PDFStream,
  PDFTextField,
  concatTransformationMatrix,
  drawObject,
  popGraphicsState,
  pushGraphicsState,
} = require('pdf-lib');

const HIDDEN_FLAGS = 2 | 32; // Hidden y NoView
const NOT_PRINTED = new Set(['/Link', '/Popup', '/FileAttachment']);

const numbers = (array, fallback) =>
  array instanceof PDFArray ? array.asArray().map((item, i) => array.lookup(i, PDFNumber).asNumber()) : fallback;

function appearanceRef(context, annotation) {
  const appearances = annotation.lookup(PDFName.of('AP'));
  if (!(appearances instanceof PDFDict)) return null;
  let ref = appearances.get(PDFName.of('N'));
  const normal = context.lookup(ref);
  // Casillas y botones guardan una apariencia por estado: vale la del estado actual.
  if (normal instanceof PDFDict) ref = normal.get(annotation.get(PDFName.of('AS')) ?? PDFName.of('Off'));
  return context.lookup(ref) instanceof PDFStream ? ref : null;
}

// Matriz que lleva la caja de la apariencia (ya con su /Matrix) al rectángulo de la anotación.
function placement(stream, rect) {
  const box = numbers(stream.dict.lookup(PDFName.of('BBox')), null);
  if (!box || !rect) return null;
  const [a, b, c, d, e, f] = numbers(stream.dict.lookup(PDFName.of('Matrix')), [1, 0, 0, 1, 0, 0]);
  const corners = [
    [box[0], box[1]],
    [box[2], box[1]],
    [box[0], box[3]],
    [box[2], box[3]],
  ].map(([x, y]) => [a * x + c * y + e, b * x + d * y + f]);
  const xs = corners.map(([x]) => x);
  const ys = corners.map(([, y]) => y);
  const width = Math.max(...xs) - Math.min(...xs);
  const height = Math.max(...ys) - Math.min(...ys);
  if (!width || !height) return null;
  const scaleX = Math.abs(rect[2] - rect[0]) / width;
  const scaleY = Math.abs(rect[3] - rect[1]) / height;
  return [
    scaleX,
    0,
    0,
    scaleY,
    Math.min(rect[0], rect[2]) - Math.min(...xs) * scaleX,
    Math.min(rect[1], rect[3]) - Math.min(...ys) * scaleY,
  ];
}

function flattenPage(page) {
  const { context } = page.doc;
  const annotations = page.node.Annots();
  if (!annotations) return;
  for (let index = 0; index < annotations.size(); index += 1) {
    const annotation = annotations.lookup(index);
    if (!(annotation instanceof PDFDict)) continue;
    if (NOT_PRINTED.has(String(annotation.get(PDFName.of('Subtype'))))) continue;
    const flags = annotation.lookup(PDFName.of('F'));
    if (flags instanceof PDFNumber && flags.asNumber() & HIDDEN_FLAGS) continue;
    const ref = appearanceRef(context, annotation);
    if (!ref) continue;
    const stream = context.lookup(ref);
    const matrix = placement(stream, numbers(annotation.lookup(PDFName.of('Rect')), null));
    if (!matrix) continue;
    stream.dict.set(PDFName.of('Subtype'), PDFName.of('Form'));
    const name = page.node.newXObject('Anot', ref);
    page.pushOperators(
      pushGraphicsState(),
      concatTransformationMatrix(...matrix),
      drawObject(name),
      popGraphicsState(),
    );
  }
  page.node.delete(PDFName.of('Annots'));
}

// Con NeedAppearances el valor vigente es /V y la apariencia guardada puede estar vacía o antigua.
function refreshFields(input) {
  // Solo si hay formulario: getForm() crearía uno vacío en cualquier otro documento.
  const acroForm = input.catalog.lookup(PDFName.of('AcroForm'));
  if (!acroForm) return;
  const stale = acroForm.lookup(PDFName.of('NeedAppearances')) === PDFBool.True;
  const form = input.getForm();
  if (stale)
    for (const field of form.getFields())
      if (field instanceof PDFTextField || field instanceof PDFDropdown || field instanceof PDFOptionList)
        form.markFieldAsDirty(field.ref);
  // Si un valor no se puede dibujar, falla: es preferible a entregar el campo en blanco.
  form.updateFieldAppearances();
}

/** Deja el documento de origen sin anotaciones, conservando su aspecto visible. */
async function flattenAnnotations(input) {
  refreshFields(input);
  for (const page of input.getPages()) flattenPage(page);
  // Escribe en el contexto las fuentes recién generadas antes de copiar las páginas.
  await input.flush();
}

module.exports = { flattenAnnotations };
