// /api/ai: solo el asegurado titular. Gestor y administrador no tienen acceso.
// Los agentes de trabajo ya no se invocan desde aquí (ADR 0034): se activan por eventos de negocio y
// sus resultados se leen en /api/policies, /api/claims, /api/finance y /api/documents. Aquí quedan el
// Asistente conversacional, la memoria, el historial y el flujo de análisis de póliza.
const express = require('express');
const { rateLimit } = require('express-rate-limit');
const requireAuth = require('../../middlewares/require-auth');
const { requireRole } = require('../../middlewares/require-role');
const { attachAccessContext } = require('../../shared/access/access-context');
const schema = require('./intelligence.schema');
const reader = require('./policy-reader.service');
const explanation = require('./policy-explanation.service');
const chat = require('./chat.service');
const playbook = require('./assistance-playbook.service');
const interactions = require('./interaction.service');
const memory = require('./agent-memory.service');
const answers = require('./answer.service');
const jobs = require('./orchestration/agent-jobs.service');
const { consumption, consumptionChat } = require('./consumption-limit');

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
  '/interactions',
  handle(async (ctx, req, res) => res.json({ interactions: await interactions.list(ctx) })),
);
/** Toda respuesta de análisis al titular lleva la verificación de sus citas. */
const sendAnalysis = async (ctx, req, res, analysis) =>
  res.json(await reader.withCitationCheck(ctx, ...ids(req), analysis));
router.get(
  `${version}/analysis`,
  handle(async (ctx, req, res) => sendAnalysis(ctx, req, res, await reader.getAnalysis(ctx, ...ids(req)))),
);
router.post(
  `${version}/analysis`,
  consumption,
  handle(async (ctx, req, res) =>
    sendAnalysis(ctx, req, res, await reader.analyze(ctx, ...ids(req), schema.parse('analyze', req.body))),
  ),
);
// Explicación opcional con IA de la lectura ya hecha (ADR 0037): acción explícita.
router.post(
  `${version}/analysis/explanation`,
  consumption,
  handle(async (ctx, req, res) => res.status(201).json(await explanation.explain(ctx, ...ids(req)))),
);
// Â«Actualizar anÃ¡lisisÂ»: nuevo parseo local del PDF, sin pasar por el motor ni consumir cuota IA.
router.post(
  `${version}/analysis/refresh`,
  pageReads,
  handle(async (ctx, req, res) => sendAnalysis(ctx, req, res, await reader.refreshDeterministic(ctx, ...ids(req)))),
);
router.post(
  `${version}/coverage`,
  consumption,
  handle(async (ctx, req, res) => {
    const [policyId, versionId] = ids(req);
    const reply = await answers.askCoverage(ctx, { policyId, versionId, ...schema.parse('agentQuestion', req.body) });
    return res.json(reply);
  }),
);
router.post(
  `${version}/exclusions`,
  consumption,
  handle(async (ctx, req, res) => {
    const [policyId, versionId] = ids(req);
    const reply = await answers.askExclusions(ctx, { policyId, versionId, ...schema.parse('agentQuestion', req.body) });
    return res.json(reply);
  }),
);
router.post(
  `${version}/analysis/confirm`,
  handle(async (ctx, req, res) => {
    const [policyId, versionId] = ids(req);
    const confirmed = await reader.confirm(ctx, policyId, versionId, schema.parse('confirmAnalysis', req.body ?? {}));
    // Tras confirmar: perfil de coberturas y exclusiones. Nunca revierte ni retrasa la confirmación.
    await jobs.emitSafely(ctx, 'analysis_confirmed', { policyId, versionId });
    return sendAnalysis(ctx, req, res, confirmed);
  }),
);
// Lectura local del PDF vigente (sin modelo ni persistencia): beneficios, límites y coaseguro.
router.get(
  `${version}/benefits`,
  pageReads,
  handle(async (ctx, req, res) => res.json(await reader.getBenefitOverview(ctx, ...ids(req)))),
);
router.get(
  `${version}/pages/:pageNumber`,
  pageReads,
  handle(async (ctx, req, res) =>
    res.json(await reader.getPage(ctx, ...ids(req), schema.parsePage(req.params.pageNumber))),
  ),
);
// Emergencias sin póliza, sin consentimiento de IA y sin cuota (ADR 0041): no crea conversación y
// no pasa por `consumption`. Devuelve `reply: null` si el mensaje no es una emergencia.
// Límite propio y holgado: no es el de IA, pero evita inflar el registro.
const emergencyLimit = rateLimit({
  windowMs: 60_000,
  limit: 60,
  keyGenerator: (req) => req.auth.userId,
  standardHeaders: 'draft-8',
  legacyHeaders: false,
  handler: (req, res) => res.status(429).json({ error: 'RATE_LIMITED', message: 'Demasiadas consultas' }),
});
router.post(
  '/emergency-triage',
  emergencyLimit,
  handle(async (ctx, req, res) => {
    const found = await playbook.answer(ctx, schema.parse('message', req.body).message);
    return res.json({ reply: found?.reply ?? null });
  }),
);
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
  consumptionChat,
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
