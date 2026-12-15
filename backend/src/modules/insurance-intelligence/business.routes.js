// Lecturas y solicitudes de negocio de los resultados de agentes (ADR 0034, doc 28 §7).
// Solo el asegurado titular; recurso ajeno -> 404. Los GET nunca llaman al modelo ni encolan nada.
// Cada router se monta ANTES del router de su dominio y autentica por ruta (no con router.use), para
// no bloquear las rutas de otros roles del mismo prefijo (p. ej. documentos del gestor).
const express = require('express');
const { rateLimit } = require('express-rate-limit');
const requireAuth = require('../../middlewares/require-auth');
const { requireRole } = require('../../middlewares/require-role');
const { attachAccessContext } = require('../../shared/access/access-context');
const claims = require('../claims-tracking/claims.service');
const policies = require('../insurance-policies/policy.service');
const { consumption } = require('./consumption-limit');
const schema = require('./business.schema');
const service = require('./business.service');
const costs = require('./cost-estimate.service');
const explanations = require('./cost-explanation.service');
const preanalysis = require('./preanalysis.service');

const insured = [requireAuth(), requireRole('insured'), attachAccessContext()];
const handle =
  (fn, status = 200) =>
  async (req, res, next) => {
    res.set('Cache-Control', 'no-store');
    try {
      return res.status(status).json(await fn(req.accessContext, req));
    } catch (error) {
      return next(error);
    }
  };

const policyIds = (req) => [schema.parseId(req.params.policyId), schema.parseId(req.params.versionId)];
const ownClaim = async (ctx, req) => {
  const id = schema.parseId(req.params.claimId);
  const { policyId } = await claims.get(ctx, id); // ajeno -> 404
  return [id, policyId];
};

const policyInsightsRouter = express.Router();
const version = '/:policyId/versions/:versionId/insights';
policyInsightsRouter.get(
  version,
  insured,
  handle(async (ctx, req) => {
    const [policyId, versionId] = policyIds(req);
    await policies.getOwnVersion(ctx, policyId, versionId);
    return service.policyInsights(ctx, policyId, versionId);
  }),
);
policyInsightsRouter.post(
  `${version}/refresh`,
  insured,
  consumption,
  handle(async (ctx, req) => service.requestPolicyRefresh(ctx, ...policyIds(req)), 202),
);
policyInsightsRouter.post(
  '/:policyId/cost-estimate',
  insured,
  consumption,
  handle(async (ctx, req) =>
    service.estimateCost(ctx, schema.parseId(req.params.policyId), schema.parse('costEstimate', req.body)),
  ),
);
policyInsightsRouter.get(
  '/:policyId/cost-estimates',
  insured,
  handle(async (ctx, req) => ({
    estimates: await service.listCostEstimates(ctx, schema.parseId(req.params.policyId)),
  })),
);

// Estimar costos (determinista, sin modelo): lectura local del PDF; límite propio por usuario.
const costReads = rateLimit({
  windowMs: 60_000,
  limit: 60,
  keyGenerator: (req) => req.auth.userId,
  standardHeaders: 'draft-8',
  legacyHeaders: false,
  handler: (req, res) => res.status(429).json({ error: 'RATE_LIMITED', message: 'Demasiadas consultas' }),
});
const policyId = (req) => schema.parseId(req.params.policyId);
policyInsightsRouter.get(
  '/:policyId/cost-setup',
  insured,
  costReads,
  handle(async (ctx, req) => costs.setup(ctx, policyId(req), schema.parse('costSetup', req.query).versionId)),
);
policyInsightsRouter.post(
  '/:policyId/cost-conditions',
  insured,
  costReads,
  handle(async (ctx, req) => costs.conditions(ctx, policyId(req), schema.parse('costConditions', req.body))),
);
policyInsightsRouter.post(
  '/:policyId/cost-calculations',
  insured,
  costReads,
  handle(
    async (ctx, req) => costs.calculateAndRecord(ctx, policyId(req), schema.parse('costCalculation', req.body)),
    201,
  ),
);
policyInsightsRouter.get(
  '/:policyId/cost-calculations',
  insured,
  handle(async (ctx, req) => costs.history(ctx, policyId(req))),
);

// Explicación opcional con IA de un cálculo propio: acción explícita, con consentimiento y cuota.
policyInsightsRouter.post(
  '/:policyId/cost-calculations/:calculationId/explanation',
  insured,
  consumption,
  handle(async (ctx, req) => {
    schema.parse('costExplanation', req.body ?? {});
    return explanations.explain(ctx, schema.parseId(req.params.policyId), schema.parseId(req.params.calculationId));
  }, 201),
);

// Preanálisis de cobertura (determinista, sin modelo ni persistencia).
policyInsightsRouter.get(
  '/:policyId/preanalysis-setup',
  insured,
  costReads,
  handle(async (ctx, req) => preanalysis.setup(ctx, policyId(req), schema.parse('costSetup', req.query).versionId)),
);
policyInsightsRouter.post(
  '/:policyId/preanalysis',
  insured,
  costReads,
  handle(async (ctx, req) => preanalysis.run(ctx, policyId(req), schema.parse('preanalysis', req.body))),
);

const claimInsightsRouter = express.Router();
claimInsightsRouter.get(
  '/:claimId/insights',
  insured,
  handle(async (ctx, req) => service.claimInsights(ctx, ...(await ownClaim(ctx, req)))),
);
claimInsightsRouter.post(
  '/:claimId/insights/refresh',
  insured,
  consumption,
  handle(async (ctx, req) => service.requestClaimRefresh(ctx, ...(await ownClaim(ctx, req))), 202),
);

const documentInsightsRouter = express.Router();
documentInsightsRouter.get(
  '/insights',
  insured,
  handle(async (ctx) => {
    const [items, claimRequirements] = await Promise.all([
      service.documentInsights(ctx),
      service.claimRequirements(ctx),
    ]);
    return { items, claimRequirements };
  }),
);

const financeInsightsRouter = express.Router();
const ownPolicyFilter = async (ctx, filters) => {
  if (filters.policyId) await policies.getOwnPolicyReference(ctx, filters.policyId); // ajeno -> 404
  return filters;
};
financeInsightsRouter.get(
  '/insights',
  insured,
  handle(async (ctx, req) => {
    const filters = await ownPolicyFilter(ctx, schema.parse('financeFilters', req.query));
    return { filters, insights: await service.financeInsights(ctx, filters) };
  }),
);
financeInsightsRouter.post(
  '/insights',
  insured,
  consumption,
  handle(async (ctx, req) =>
    service.requestFinanceInsights(ctx, await ownPolicyFilter(ctx, schema.parse('financeFilters', req.body))),
  ),
);

module.exports = { claimInsightsRouter, documentInsightsRouter, financeInsightsRouter, policyInsightsRouter };
