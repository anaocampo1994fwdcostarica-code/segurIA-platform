// /api/ai: solo el asegurado titular. Gestor y administrador no tienen acceso.
const express = require('express');
const { rateLimit } = require('express-rate-limit');
const env = require('../../config/env');
const requireAuth = require('../../middlewares/require-auth');
const { requireRole } = require('../../middlewares/require-role');
const { attachAccessContext } = require('../../shared/access/access-context');
const schema = require('./intelligence.schema');
const reader = require('./policy-reader.service');
const answers = require('./answer.service');
const advisor = require('./advisor.service');
const chat = require('./chat.service');
const interactions = require('./interaction.service');
const provider = require('./deepseek.service');
const memory = require('./agent-memory.service');
const budget = require('./budget.service');
const claims = require('../claims-tracking/claims.service');
const policies = require('../insurance-policies/policy.service');

// kind 'calculation': el código calcula el resultado y el modelo solo lo explica.
const AGENTS = Object.freeze(
  [
    ['policy_reader', 'PolicyReader', 'model'],
    ['coverage_ai', 'CoverageAI', 'model'],
    ['exclusion_ai', 'ExclusionAI', 'model'],
    ['cost_advisor', 'CostAdvisor', 'calculation'],
    ['document_check', 'DocumentCheck', 'calculation'],
    ['seguro_chat', 'SeguroChat', 'model'],
    ['claim_assistant', 'ClaimAssistant', 'model'],
    ['financial_insights', 'FinancialInsights', 'calculation'],
  ].map(([id, name, kind]) => Object.freeze({ id, name, available: true, kind })),
);

const handle = (fn) => async (req, res, next) => {
  res.set('Cache-Control', 'no-store');
  try {
    return await fn(req.accessContext, req, res);
  } catch (error) {
    return next(error);
  }
};

const router = express.Router();
router.use(requireAuth(), requireRole('insured'), attachAccessContext());

// Límite por titular para toda operación que puede consumir el proveedor.
const consumption = rateLimit({
  windowMs: 60_000,
  limit: env.AI_RATE_LIMIT_PER_MINUTE,
  keyGenerator: (req) => req.auth.userId,
  standardHeaders: 'draft-8',
  legacyHeaders: false,
  handler: (req, res) => res.status(429).json({ error: 'RATE_LIMITED', message: 'Demasiadas consultas de IA' }),
});

// Verificar citas vuelve a extraer el PDF: límite propio para acotar el costo de CPU.
const pageReads = rateLimit({
  windowMs: 60_000,
  limit: 30,
  keyGenerator: (req) => req.auth.userId,
  standardHeaders: 'draft-8',
  legacyHeaders: false,
  handler: (req, res) => res.status(429).json({ error: 'RATE_LIMITED', message: 'Demasiadas consultas' }),
});

const version = '/policies/:policyId/versions/:versionId';
const ids = (req) => [schema.parseId(req.params.policyId), schema.parseId(req.params.versionId)];
const conversationId = (req) => schema.parseId(req.params.conversationId);

router.get(
  '/agents',
  handle(async (ctx, req, res) => {
    const effective = provider.describeProvider();
    const budgetAvailable = effective.mode !== 'live' || (await budget.hasFunds());
    return res.json({ ...effective, budgetAvailable, agents: AGENTS });
  }),
);
router.get(
  '/financial-insights',
  consumption,
  handle(async (ctx, req, res) =>
    res.json(await advisor.financialInsights(ctx, schema.parse('financialInsights', req.query))),
  ),
);
router.post(
  '/claims/:claimId/assistant',
  consumption,
  handle(async (ctx, req, res) => {
    const claimId = schema.parseId(req.params.claimId);
    const claim = await claims.get(ctx, claimId);
    const policy = await policies.getOwnPolicyReference(ctx, claim.policyId);
    if (!policy.activeVersionId) {
      const AppError = require('../../shared/errors/AppError');
      throw new AppError(409, 'POLICY_VERSION_UNAVAILABLE', 'La póliza no tiene una versión vigente para consultar');
    }
    return res.json(
      await answers.askClaimAssistant(ctx, {
        claimId,
        versionId: policy.activeVersionId,
        ...schema.parse('claimAssistant', req.body),
      }),
    );
  }),
);
router.post(
  '/claims/:claimId/document-check',
  consumption,
  handle(async (ctx, req, res) =>
    res.json(
      await advisor.checkClaimDocuments(
        ctx,
        schema.parseId(req.params.claimId),
        schema.parse('claimDocumentCheck', req.body).items,
      ),
    ),
  ),
);
router.get(
  '/interactions',
  handle(async (ctx, req, res) => res.json({ interactions: await interactions.list(ctx) })),
);
router.get(
  `${version}/analysis`,
  handle(async (ctx, req, res) => res.json(await reader.getAnalysis(ctx, ...ids(req)))),
);
router.post(
  `${version}/analysis`,
  consumption,
  handle(async (ctx, req, res) => res.json(await reader.analyze(ctx, ...ids(req), schema.parse('analyze', req.body)))),
);
router.post(
  `${version}/analysis/confirm`,
  handle(async (ctx, req, res) => res.json(await reader.confirm(ctx, ...ids(req)))),
);
router.get(
  `${version}/pages/:pageNumber`,
  pageReads,
  handle(async (ctx, req, res) =>
    res.json(await reader.getPage(ctx, ...ids(req), schema.parsePage(req.params.pageNumber))),
  ),
);
for (const [path, name, run] of [
  ['/coverage', 'coverage', answers.askCoverage],
  ['/exclusions', 'exclusions', answers.askExclusions],
  ['/cost-advisor', 'cost', advisor.explainCost],
  ['/document-check', 'documentCheck', advisor.checkDocuments],
]) {
  router.post(
    path,
    consumption,
    handle(async (ctx, req, res) => res.json(await run(ctx, schema.parse(name, req.body)))),
  );
}
router.get(
  '/conversations',
  handle(async (ctx, req, res) => res.json({ conversations: await chat.list(ctx) })),
);
router.post(
  '/conversations',
  handle(async (ctx, req, res) =>
    res.status(201).json({ conversation: await chat.create(ctx, schema.parse('conversation', req.body)) }),
  ),
);
router.get(
  '/conversations/:conversationId',
  handle(async (ctx, req, res) => res.json({ conversation: await chat.get(ctx, conversationId(req)) })),
);
router.post(
  '/conversations/:conversationId/messages',
  consumption,
  handle(async (ctx, req, res) => {
    const id = conversationId(req);
    return res.json({ reply: await chat.send(ctx, id, schema.parse('message', req.body).message) });
  }),
);
router.delete(
  '/conversations/:conversationId',
  handle(async (ctx, req, res) => {
    await chat.remove(ctx, conversationId(req));
    return res.status(204).end();
  }),
);

// ADR 0032: el titular consulta y elimina la memoria que los agentes guardan sobre él.
router.get(
  '/memory',
  handle(async (ctx, req, res) => res.json({ memories: await memory.listOwn(ctx) })),
);
router.delete(
  '/memory/:memoryId',
  handle(async (ctx, req, res) => {
    await memory.removeOwn(ctx, schema.parseId(req.params.memoryId));
    return res.status(204).end();
  }),
);
router.delete(
  '/memory',
  handle(async (ctx, req, res) => {
    await memory.forgetOwn(ctx);
    return res.status(204).end();
  }),
);

module.exports = router;
