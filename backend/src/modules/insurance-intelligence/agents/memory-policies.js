// Qué recuerda cada agente y contra qué fuentes actuales se comprueba antes de reutilizarlo.
// Si la huella de las fuentes cambia (versión, documentos, datos), el recuerdo se invalida.
const memory = require('../agent-memory.service');
const finance = require('../../insurance-finance/finance.service');
const documents = require('../../document-management/document.service');
const sources = require('./sources');

const citedSources = async (env, content) => {
  const items = await sources.liveSources(env.ctx, env.scope.version, content);
  return items && sources.signature(items);
};

const allOfTypes = async (env, types) =>
  sources.signature(await sources.searchClauses(env.ctx, env.scope.version, { types, limit: 40 }));

const POLICIES = Object.freeze({
  default: {
    matches: (env, content) => !content.contractAsOf || env.shared?.userText?.includes(content.contractAsOf),
    source: citedSources,
  },
  // Parámetros contractuales vigentes: se verifican de nuevo antes de reutilizar un escenario.
  cost_advisor: { source: (env) => allOfTypes(env, ['deductible', 'copay', 'limit', 'coverage']) },
  document_check: {
    matches: (env, content) => content.data.procedureType === env.input.procedureType,
    source: async (env) => {
      const items = env.input.items ?? [];
      const ids = [...new Set(items.map((item) => item.documentId).filter(Boolean))];
      if (ids.length) await documents.getOwnDocumentMetadata(env.ctx, ids);
      return {
        requirements: await allOfTypes(env, ['requirement']),
        items: items
          .filter((item) => item.documentId)
          .map((item) => `${item.requirementClauseId}:${item.documentId}`)
          .sort(),
      };
    },
  },
  // Los indicadores se recalculan: si cambiaron los movimientos, el recuerdo deja de valer.
  financial_insights: {
    matches: (env, content) => (content.data.filters.policyId ?? null) === (env.input.filters?.policyId ?? null),
    source: async (env, content) => {
      const { currencies, monthly } = await finance.summary(env.ctx, content.data.filters);
      return { currencies, monthly };
    },
  },
  policy_reader: { source: async (env) => ({ documentId: env.scope.version.documentId }) },
});

const policyOf = (agentId) => POLICIES[agentId] ?? POLICIES.default;

/** Guarda un episodio con la huella de sus fuentes actuales. */
async function remember(agentId, env, content, runId) {
  try {
    const source = await policyOf(agentId).source(env, content);
    if (source !== null) await memory.remember(env.ctx, agentId, { scope: env.scope, content, source, runId });
  } catch {
    // La consulta ya se resolvió y se registró: sin recuerdo, pero sin error para el titular.
  }
}

/** Episodios todavía válidos para el agente que consulta. */
const recall = (agentId, env) =>
  memory.recall(env.ctx, agentId, env.scope, {
    matches: (content, row) => policyOf(row.agent).matches?.(env, content) ?? true,
    validate: (content, row) => policyOf(row.agent).source(env, content),
  });

module.exports = { recall, remember };
