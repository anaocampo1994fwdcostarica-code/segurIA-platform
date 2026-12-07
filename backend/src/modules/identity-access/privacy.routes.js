// Rutas del Centro de Privacidad (tarea 1.7). Bearer (sin cookies): no aplica CSRF.
// Cadena: requireAuth (identidad, sesión y rol desde la base) → requireRole → AccessContext.
const express = require('express');
const requireAuth = require('../../middlewares/require-auth');
const { requireRole } = require('../../middlewares/require-role');
const { attachAccessContext } = require('../../shared/access/access-context');
const schema = require('./privacy.schema');
const service = require('./privacy.service');
const aiConsent = require('./ai-consent.service');

const handle = (fn) => async (req, res, next) => {
  res.set('Cache-Control', 'no-store');
  try {
    return await fn(req.accessContext, req, res);
  } catch (error) {
    return next(error);
  }
};

// /api/privacy: solo el asegurado titular, sobre sus propios datos.
const privacyRouter = express.Router();
privacyRouter.use(requireAuth(), requireRole('insured'), attachAccessContext());
privacyRouter.get(
  '/me',
  handle(async (ctx, req, res) => res.json(await service.getMyData(ctx))),
);
privacyRouter.patch(
  '/me',
  handle(async (ctx, req, res) =>
    res.json({ account: await service.rectifyMyData(ctx, schema.parseRectification(req.body)) }),
  ),
);
privacyRouter.get(
  '/export',
  handle(async (ctx, req, res) => {
    res.set('Content-Disposition', 'attachment; filename="seguria-mis-datos.json"');
    return res.json(await service.exportMyData(ctx));
  }),
);
privacyRouter.get(
  '/consents',
  handle(async (ctx, req, res) => res.json(await service.listConsents(ctx))),
);
privacyRouter.put(
  '/consents/specific_consent',
  handle(async (ctx, req, res) =>
    res.json({ consent: await service.setSpecificConsent(ctx, schema.parseConsentDecision(req.body).decision) }),
  ),
);
privacyRouter.get(
  '/consents/ai_processing',
  handle(async (ctx, req, res) => res.json(await aiConsent.getStatus(ctx))),
);
privacyRouter.put(
  '/consents/ai_processing',
  handle(async (ctx, req, res) =>
    res.json(await aiConsent.setDecision(ctx, schema.parseConsentDecision(req.body).decision)),
  ),
);
privacyRouter.get(
  '/requests',
  handle(async (ctx, req, res) => res.json({ requests: await service.listRequests(ctx) })),
);
privacyRouter.post(
  '/requests',
  handle(async (ctx, req, res) =>
    res
      .status(201)
      .json({ request: await service.createRequest(ctx, schema.parseCreateRequest(req.body).requestType) }),
  ),
);
privacyRouter.post(
  '/requests/:requestId/cancel',
  handle(async (ctx, req, res) =>
    res.json({ request: await service.cancelRequest(ctx, schema.parseId(req.params.requestId)) }),
  ),
);

// /api/admin/privacy-requests: solo platform_admin y solo metadatos de atención.
const adminPrivacyRouter = express.Router();
adminPrivacyRouter.use(requireAuth(), requireRole('platform_admin'), attachAccessContext());
adminPrivacyRouter.get(
  '/',
  handle(async (ctx, req, res) =>
    res.json({ requests: await service.listRequestsForAdmin(ctx, schema.parseAdminFilter(req.query)) }),
  ),
);
adminPrivacyRouter.patch(
  '/:requestId',
  handle(async (ctx, req, res) => {
    const id = schema.parseId(req.params.requestId);
    const { status } = schema.parseAdminTransition(req.body);
    return res.json({ request: await service.transitionRequest(ctx, id, status) });
  }),
);

module.exports = { adminPrivacyRouter, privacyRouter };
