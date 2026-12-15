// Registro de manejadores por agente y por clave funcional (`kind`) del InsightView.
const handlers = Object.freeze({
  policy_reader: require('./policy-reader.handler'),
  coverage_ai: require('./coverage.handler'),
  exclusion_ai: require('./exclusion.handler'),
  document_check: require('./document-check.handler'),
  claim_assistant: require('./claim-assistant.handler'),
  financial_insights: require('./financial.handler'),
  cost_advisor: require('./cost.handler'),
});

module.exports = { handlers };
