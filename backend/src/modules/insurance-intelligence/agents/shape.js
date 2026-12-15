// Forma común de respuesta fundamentada: lo encontrado, lo no encontrado y lo que debe confirmar
// la aseguradora. Conserva solo puntos cuyas citas y cifras se verifican contra la evidencia.
const { hasForbiddenLanguage, normalize, numbersSupported } = require('../text-safety');
const { verifyCitations } = require('../evidence');

const CONFIRM_WITH_INSURER = 'Confirme con su aseguradora cómo aplica esto a su caso concreto.';
const NOT_FOUND = 'No se encontró información suficiente en las cláusulas confirmadas de esta versión.';

/** Puntos con citas literales y cifras respaldadas, y cuántos se descartaron por cada motivo. */
function checkPoints(points, evidence) {
  const accepted = [];
  const dropped = { citation_not_verified: 0, number_unsupported: 0 };
  for (const point of points) {
    const citations = verifyCitations(point.citations, evidence);
    if (!citations) {
      dropped.citation_not_verified += 1;
      continue;
    }
    const quotes = citations.map((c) => c.quote);
    if (numbersSupported(point.statement, quotes)) accepted.push({ statement: point.statement, citations });
    else dropped.number_unsupported += 1;
  }
  return { accepted, dropped };
}

const validatePoints = (points, evidence) => checkPoints(points, evidence).accepted;

const safeNotes = (notes) => notes.filter((note) => !hasForbiddenLanguage(note) && numbersSupported(note, []));

/**
 * El lenguaje prohibido se evalúa sobre la prosa generada de CADA punto. Solo se exime una cita que sea
 * el fragmento COMPLETO: una parcial podría recortar la negación ("no se garantiza").
 */
function proseIsForbidden(point, whole) {
  return hasForbiddenLanguage(
    point.citations.reduce(
      (text, c) => (whole.has(normalize(c.quote)) ? text.replace(c.quote, ' [cita] ') : text),
      point.statement,
    ),
  );
}

const emptyResult = (extraNotFound = []) => ({
  points: [],
  notFound: [NOT_FOUND, ...extraNotFound],
  needsConfirmation: [CONFIRM_WITH_INSURER],
});

/**
 * Revisión de la salida del modelo: puntos que sobreviven y recuento de lo descartado por motivo.
 * El recuento nunca incluye textos ni citas: solo cantidades y el desenlace declarado por el modelo.
 */
function reviewOutput(output, evidence) {
  const { accepted, dropped } = checkPoints(output.points, evidence);
  const whole = new Set(evidence.map((item) => normalize(item.text)));
  const points = accepted.filter((point) => !proseIsForbidden(point, whole));
  return {
    points,
    counts: {
      outcome: output.outcome,
      received: output.points.length,
      kept: points.length,
      ...dropped,
      forbidden_language: accepted.length - points.length,
    },
  };
}

const OMITTED_NOTE = 'Se omitió un punto de la respuesta por no poder presentarse con seguridad.';

function shapeResult(output, evidence) {
  const { points, counts } = reviewOutput(output, evidence);
  // Un punto con una promesa se descarta solo; si todos los verificables la contenían, se bloquea.
  if (points.length === 0 && counts.forbidden_language > 0)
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
      notFound: [...safeNotes(output.notFound), ...(counts.forbidden_language > 0 ? [OMITTED_NOTE] : [])],
      needsConfirmation: [CONFIRM_WITH_INSURER, ...safeNotes(output.needsConfirmation)],
    },
  };
}

module.exports = { checkPoints, emptyResult, reviewOutput, shapeResult, validatePoints };
