// ADR 0034 retiró de HTTP las rutas POST /api/ai/{coverage,exclusions,cost-advisor,document-check},
// POST /api/ai/claims/:id/{assistant,document-check} y GET /api/ai/financial-insights. Los agentes
// siguen existiendo como servicios (los activan los manejadores de orchestration), así que las pruebas
// de su comportamiento los invocan directamente con el mismo contrato de entrada/salida de antes.
// Devuelve { status, body } o null si la ruta no es una de las retiradas.
const { z } = require('zod');
const AppError = require('../../src/shared/errors/AppError');

const target = { policyId: z.uuid(), versionId: z.uuid() };
const money = z.string().regex(/^\d{1,10}(\.\d{1,2})?$/);
const items = z
  .array(z.strictObject({ requirementClauseId: z.uuid(), documentId: z.uuid().nullable() }))
  .max(20)
  .default([]);
const schemas = {
  coverage: z.strictObject({ ...target, question: z.string().trim().min(5).max(500) }),
  exclusions: z.strictObject({ ...target, question: z.string().trim().min(5).max(800) }),
  cost: z.strictObject({
    ...target,
    currency: z.enum(['CRC', 'USD']),
    amount: money,
    deductible: money,
    copayPercent: z.number().min(0).max(100).default(0),
    copayFixed: money.default('0'),
    limit: money.nullable().default(null),
    clauseIds: z.array(z.uuid()).max(6).default([]),
  }),
  documentCheck: z.strictObject({ ...target, procedureType: z.enum(['reimbursement', 'indemnity']), items }),
  claimAssistant: z.strictObject({ question: z.string().trim().min(5).max(800) }),
  claimDocumentCheck: z.strictObject({ items }),
  financialInsights: z
    .strictObject({
      currency: z.enum(['CRC', 'USD']).optional(),
      expenseType: z.enum(['premium', 'deductible', 'copay', 'out_of_pocket', 'other']).optional(),
      policyId: z.uuid().optional(),
      from: z.iso.date().optional(),
      to: z.iso.date().optional(),
    })
    .refine(({ from, to }) => !from || !to || from <= to),
};
const parse = (name, value) => {
  const result = schemas[name].safeParse(value ?? {});
  if (!result.success) throw new AppError(400, 'VALIDATION_ERROR', 'La solicitud no es válida');
  return result.data;
};

const ROUTES = [
  ['post', /^\/api\/ai\/coverage$/, 'coverage', (m, ctx, input) => m.answers.askCoverage(ctx, input)],
  ['post', /^\/api\/ai\/exclusions$/, 'exclusions', (m, ctx, input) => m.answers.askExclusions(ctx, input)],
  ['post', /^\/api\/ai\/cost-advisor$/, 'cost', (m, ctx, input) => m.advisor.explainCost(ctx, input)],
  ['post', /^\/api\/ai\/document-check$/, 'documentCheck', (m, ctx, input) => m.advisor.checkDocuments(ctx, input)],
  [
    'get',
    /^\/api\/ai\/financial-insights$/,
    'financialInsights',
    (m, ctx, input) => m.advisor.financialInsights(ctx, input),
  ],
  [
    'post',
    /^\/api\/ai\/claims\/([^/]+)\/assistant$/,
    'claimAssistant',
    async (m, ctx, input, [claimId]) => {
      const claim = await m.claims.get(ctx, claimId);
      const policy = await m.policies.getOwnPolicyReference(ctx, claim.policyId);
      if (!policy.activeVersionId)
        throw new AppError(409, 'POLICY_VERSION_UNAVAILABLE', 'La póliza no tiene una versión vigente');
      return m.answers.askClaimAssistant(ctx, { claimId, versionId: policy.activeVersionId, ...input });
    },
  ],
  [
    'post',
    /^\/api\/ai\/claims\/([^/]+)\/document-check$/,
    'claimDocumentCheck',
    (m, ctx, input, [claimId]) => m.advisor.checkClaimDocuments(ctx, claimId, input.items),
  ],
];

function isLegacyAgentRoute(method, url) {
  const path = url.split('?')[0];
  return ROUTES.some(([verb, pattern]) => verb === method && pattern.test(path));
}

async function legacyAgentCall(ctx, method, url, body) {
  const [path, search = ''] = url.split('?');
  const route = ROUTES.find(([verb, pattern]) => verb === method && pattern.test(path));
  if (!route) return null;
  const [, pattern, schema, run] = route;
  const services = {
    answers: require('../../src/modules/insurance-intelligence/answer.service'),
    advisor: require('../../src/modules/insurance-intelligence/advisor.service'),
    claims: require('../../src/modules/claims-tracking/claims.service'),
    policies: require('../../src/modules/insurance-policies/policy.service'),
  };
  try {
    if (ctx.role !== 'insured') return { status: 403, body: { error: 'FORBIDDEN' } };
    const input = parse(schema, method === 'get' ? Object.fromEntries(new URLSearchParams(search)) : body);
    return { status: 200, body: await run(services, ctx, input, pattern.exec(path).slice(1)) };
  } catch (error) {
    // Como el manejador de errores HTTP: lo inesperado es un 500 sin detalles, no una excepción.
    if (!(error instanceof AppError)) return { status: 500, body: { error: 'INTERNAL_ERROR' } };
    return { status: error.status, body: { error: error.code, message: error.message } };
  }
}

/** Contexto de acceso a partir de un token de acceso de prueba (sub = usuario, role). */
function contextFromToken(token) {
  const claims = JSON.parse(Buffer.from(token.split('.')[1], 'base64url').toString('utf8'));
  return Object.freeze({ userId: claims.sub, sessionId: claims.sid, role: claims.role, organizationId: null });
}

module.exports = { contextFromToken, isLegacyAgentRoute, legacyAgentCall };
