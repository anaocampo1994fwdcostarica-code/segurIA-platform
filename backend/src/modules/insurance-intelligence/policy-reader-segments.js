const AppError = require('../../shared/errors/AppError');

// Presupuesto operativo por análisis: cinco segmentos, 25 000 caracteres por segmento,
// con una cola de página anterior para que una cláusula partida conserve contexto.
const SEGMENT_CHARS = 25_000;
const SEGMENT_PAGES = 20;
const MAX_SEGMENTS = 5;
const BOUNDARY_CONTEXT_CHARS = 1_500;

function segmentPages(pages) {
  if (!Array.isArray(pages) || pages.length === 0)
    throw new AppError(422, 'DOCUMENT_WITHOUT_TEXT', 'El PDF no contiene páginas legibles para analizar');
  if (pages.length > SEGMENT_PAGES * MAX_SEGMENTS)
    throw tooLarge();

  const segments = [];
  let current = [];
  let uniqueCount = 0;
  let characterCount = 0;

  const finish = () => {
    if (!current.length) return;
    segments.push({ index: segments.length + 1, pages: current, characterCount });
    current = [];
    uniqueCount = 0;
    characterCount = 0;
  };

  for (const page of pages) {
    if (!Number.isInteger(page.pageNumber) || page.pageNumber < 1 || typeof page.text !== 'string')
      throw new AppError(422, 'INVALID_DOCUMENT_TEXT', 'No se pudo conservar la referencia de las páginas');
    if (page.text.length > SEGMENT_CHARS) throw tooLarge();
    const previous = current.at(-1);
    const needsNew =
      current.length > 0 &&
      (uniqueCount >= SEGMENT_PAGES || characterCount + page.text.length > SEGMENT_CHARS);
    if (needsNew) {
      finish();
      const contextLength = Math.min(BOUNDARY_CONTEXT_CHARS, SEGMENT_CHARS - page.text.length);
      if (previous && contextLength > 0) {
        const contextText = previous.text.slice(-contextLength);
        current.push({ pageNumber: previous.pageNumber, text: contextText, boundaryContext: true });
        characterCount += contextText.length;
      }
    }
    current.push({ pageNumber: page.pageNumber, text: page.text });
    characterCount += page.text.length;
    uniqueCount += 1;
  }
  finish();

  if (segments.length > MAX_SEGMENTS) throw tooLarge();
  return segments;
}

function tooLarge() {
  return new AppError(
    422,
    'AI_INPUT_TOO_LARGE',
    `El documento supera la capacidad segura de ${MAX_SEGMENTS} segmentos; no se inicia el análisis`,
  );
}

module.exports = { BOUNDARY_CONTEXT_CHARS, MAX_SEGMENTS, SEGMENT_CHARS, SEGMENT_PAGES, segmentPages };
