// Ayuda de clasificación por palabras clave. NO elige el flujo de SeguroChat (lo decide el
// modelo): sirve de contingencia para las pistas de la interfaz y como criterio del simulador.
const { stripAccents } = require('../text-safety');

const ROUTES = [
  {
    route: 'claim_assistant',
    pattern:
      /como sigo mi reembols|seguimiento (de(l)? )?(tramite|reembols)|estado (del )?(tramite|reembols)|estado de mi (reclam|indemniz)/,
    types: ['requirement', 'waiting_period'],
  },
  {
    route: 'exclusion_ai',
    pattern: /exclu|no cubre|no esta cubiert|no incluye|excepcion/,
    types: ['exclusion', 'limit', 'waiting_period'],
  },
  {
    route: 'cost_advisor',
    pattern: /deducible|copago|cuanto|costo|precio|monto|pagar|limite|tope/,
    types: ['deductible', 'copay', 'limit', 'coverage'],
    hint: 'Para estimar un monto use CostAdvisor en la sección Agentes IA: el chat no calcula.',
  },
  {
    route: 'document_check',
    pattern: /requisito|documento|presentar|adjuntar|tramite|reembolso/,
    types: ['requirement', 'waiting_period'],
    hint: 'Para revisar faltantes use DocumentCheck en la sección Agentes IA.',
  },
  {
    route: 'coverage_ai',
    pattern: /cubr|cobertura|incluye|ampara|protege|indemniz|reclam/,
    types: ['coverage', 'limit', 'deductible', 'copay', 'waiting_period', 'exclusion'],
  },
];

function routeQuestion(question) {
  const plain = stripAccents(question.toLowerCase());
  return ROUTES.find((r) => r.pattern.test(plain)) ?? { route: 'general', types: undefined };
}

const hintFor = (route) => ROUTES.find((r) => r.route === route)?.hint;

module.exports = { hintFor, routeQuestion };
