// Lecturas y solicitudes de negocio de los resultados de agentes (ADR 0034, doc 28 §7).
// Solo el asegurado titular; recurso ajeno -> 404. Los GET nunca llaman al modelo ni encolan nada.
// Cada router se monta ANTES del router de su dominio y autentica por ruta (no con router.use), para
// no bloquear las rutas de otros roles del mismo prefijo (p. ej. documentos del gestor).
const express = require('express');
const requireAuth = require('../../middlewares/require-auth');
const { requireRole } = require('../../middlewares/require-role');
const { attachAccessContext } = require('../../shared/access/access-context');
const claims = require('../claims-tracking/claims.service');
const policies = require('../insurance-policies/policy.service');
const { consumption } = require('./consumption-limit');
const schema = require('./business.schema');
const service = require('./business.service');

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
  handle(async (ctx) => ({ items: await service.documentInsights(ctx) })),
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
