// Validación final de agentes que responden con citas. Lo que no se verifica no se muestra.
const { hasForbiddenLanguage, numbersSupported } = require('../text-safety');
const { shapeResult } = require('./shape');
const { verifyCitations } = require('../evidence');
const { requestsGuaranteedPayout } = require('../safety-intents');

const LIMIT_NOTE = 'No se pudo completar la consulta dentro de los límites de ejecución. Formule algo más concreto.';
const CLARIFY_FALLBACK = '¿Puede precisar a qué situación o cobertura se refiere?';

/** Texto libre del modelo fuera de las citas: sin afirmaciones prohibidas ni cifras. */
const safeText = (text, fallback) => (!hasForbiddenLanguage(text) && numbersSupported(text, []) ? text : fallback);

/** Convierte el desenlace del bucle en el resultado público común. */
function settle(outcome) {
  const evidence = outcome.run.state.evidence.all();
  if (outcome.kind === 'final') return shapeResult(outcome.output, evidence);
  const empty = shapeResult({ outcome: 'insufficient_info', points: [], notFound: [], needsConfirmation: [] }, []);
  if (outcome.kind === 'clarification') {
    const clarification = safeText(outcome.question, CLARIFY_FALLBACK);
    return {
      status: 'insufficient_info',
      result: { ...empty.result, notFound: [], needsConfirmation: [clarification] },
      clarification,
    };
  }
  if (outcome.kind === 'limit') empty.result.notFound.push(LIMIT_NOTE);
  return empty;
}

/** Explicación de un cálculo: sin cifras ajenas al cálculo ni citas no verificadas. */
function checkExplanation(output, evidence, calculations) {
  const verified = verifyCitations(output.citations, evidence);
  const citations = verified ?? [];
  const allowed = [...calculations.flatMap(Object.values), ...citations.map((c) => c.quote)];
  const clean =
    citations.length > 0 && output.explanation.every((t) => !hasForbiddenLanguage(t) && numbersSupported(t, allowed));
  return { clean, citations, explanation: clean ? output.explanation : [] };
}

/** CostAdvisor delegado: la explicación verificada se presenta como puntos citados. */
function settleCost(outcome) {
  if (requestsGuaranteedPayout(outcome.run.shared.userText))
    return {
      status: 'insufficient_info',
      result: {
        points: [],
        notFound: [],
        needsConfirmation: ['No puedo confirmar ni garantizar un pago; solicite solo una estimación orientativa.'],
      },
    };
  if (outcome.kind !== 'final') return settle(outcome);
  const { evidence, facts } = outcome.run.state;
  const checked = checkExplanation(outcome.output, evidence.all(), facts.calculation ? [facts.calculation] : []);
  const quotes = checked.citations.map((c) => c.quote);
  const points = quotes.length
    ? checked.explanation
        .filter((statement) => numbersSupported(statement, quotes))
        .map((statement) => ({ statement, citations: checked.citations.slice(0, 4) }))
    : [];
  return {
    status: points.length ? 'answered' : 'insufficient_info',
    result: { points, notFound: [], needsConfirmation: [] },
  };
}

module.exports = { LIMIT_NOTE, checkExplanation, safeText, settle, settleCost };
