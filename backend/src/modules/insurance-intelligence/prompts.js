// Tope de salida por agente. Las instrucciones versionadas viven en agents/definitions.js e
// agents/instructions.js (ADR 0032).
const AGENT_PROFILES = Object.freeze({
  policy_reader: { maxTokens: 4096 },
  coverage_ai: { maxTokens: 2048 },
  exclusion_ai: { maxTokens: 2048 },
  cost_advisor: { maxTokens: 2048 },
  document_check: { maxTokens: 2048 },
  seguro_chat: { maxTokens: 2048 },
  claim_assistant: { maxTokens: 2048 },
  financial_insights: { maxTokens: 2048 },
});

module.exports = { AGENT_PROFILES };
