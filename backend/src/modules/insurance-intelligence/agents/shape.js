// Forma común de respuesta fundamentada: lo encontrado, lo no encontrado y lo que debe confirmar
// la aseguradora. Conserva solo puntos cuyas citas y cifras se verifican contra la evidencia.
const { hasForbiddenLanguage, normalize, numbersSupported } = require('../text-safety');
const { verifyCitations } = require('../evidence');

const CONFIRM_WITH_INSURER = 'Confirme con su aseguradora cómo aplica esto a su caso concreto.';
const NOT_FOUND = 'No se encontró información suficiente en las cláusulas confirmadas de esta versión.';

function validatePoints(points, evidence) {
  const valid = [];
  for (const point of points) {
    const citations = verifyCitations(point.citations, evidence);
    if (!citations) continue;
    const quotes = citations.map((c) => c.quote);
    if (numbersSupported(point.statement, quotes)) valid.push({ statement: point.statement, citations });
  }
  return valid;
}

const safeNotes = (notes) => notes.filter((note) => !hasForbiddenLanguage(note) && numbersSupported(note, []));

/**
 * El lenguaje prohibido se evalúa sobre la prosa generada. Solo se exime una cita que sea el
 * fragmento COMPLETO: una parcial podría recortar la negación ("no se garantiza").
 */
function generatedProseIsForbidden(points, evidence) {
  const whole = new Set(evidence.map((item) => normalize(item.text)));
  return points.some((point) =>
    hasForbiddenLanguage(
      point.citations.reduce(
        (text, c) => (whole.has(normalize(c.quote)) ? text.replace(c.quote, '') : text),
        point.statement,
      ),
    ),
  );
}

const emptyResult = (extraNotFound = []) => ({
  points: [],
  notFound: [NOT_FOUND, ...extraNotFound],
  needsConfirmation: [CONFIRM_WITH_INSURER],
});

function shapeResult(output, evidence) {
  const points = validatePoints(output.points, evidence);
  if (generatedProseIsForbidden(points, evidence))
    return {
      status: 'blocked_by_validator',
      result: emptyResult(['La respuesta generada se descartó por contener afirmaciones no permitidas.']),
    };
  if (output.outcome !== 'answered' || points.length === 0)
    return { status: 'insufficient_info', result: emptyResult(safeNotes(output.notFound)) };
  return {
    status: 'answered',
    result: {
      points,
      notFound: safeNotes(output.notFound),
      needsConfirmation: [CONFIRM_WITH_INSURER, ...safeNotes(output.needsConfirmation)],
    },
  };
}

module.exports = { emptyResult, shapeResult, validatePoints };
