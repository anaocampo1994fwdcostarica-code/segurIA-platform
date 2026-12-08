const express = require('express');
const { z } = require('zod');
const requireAuth = require('../../middlewares/require-auth');
const { requireActiveOrganization, requireRole } = require('../../middlewares/require-role');
const { attachAccessContext } = require('../../shared/access/access-context');
const AppError = require('../../shared/errors/AppError');
const schema = require('./assistance.schema');
const service = require('./assistance.service');

const assistanceRouter = express.Router();
const providersRouter = express.Router();
const managerRouter = express.Router();
const handle = (fn) => async (req, res, next) => {
  res.set('Cache-Control', 'no-store');
  try {
    return await fn(req, res);
  } catch (error) {
    return next(error);
  }
};
const parse = (target, value) => {
  const result = target.safeParse(value);
  if (!result.success) throw new AppError(400, 'INVALID_ASSISTANCE_INPUT', 'Revise los datos de asistencia ingresados');
  return result.data;
};
const id = (value) => {
  if (!z.uuid().safeParse(value).success) throw new AppError(404, 'NOT_FOUND', 'Recurso no encontrado');
  return value;
};

assistanceRouter.use(requireAuth(), requireRole('insured'), attachAccessContext());
assistanceRouter.get(
  '/',
  handle(async (req, res) =>
    res.json({ overview: await service.getAssistanceOverview(req.accessContext, parse(schema.listFilter, req.query)) }),
  ),
);
providersRouter.use(requireAuth(), attachAccessContext());
providersRouter.get(
  '/',
  requireRole('insured'),
  handle(async (req, res) =>
    res.json({ providers: await service.listPublicProviders(req.accessContext, parse(schema.listFilter, req.query)) }),
  ),
);

managerRouter.use(requireAuth(), requireRole('insurer_manager'), requireActiveOrganization(), attachAccessContext());
managerRouter.get(
  '/providers',
  handle(async (req, res) => res.json({ providers: await service.listManaged(req.accessContext) })),
);
managerRouter.post(
  '/providers',
  handle(async (req, res) =>
    res
      .status(201)
      .json({ provider: await service.createProvider(req.accessContext, parse(schema.createProvider, req.body)) }),
  ),
);
managerRouter.patch(
  '/providers/:providerId',
  handle(async (req, res) =>
    res.json({
      provider: await service.updateProvider(
        req.accessContext,
        id(req.params.providerId),
        parse(schema.updateProvider, req.body),
      ),
    }),
  ),
);
managerRouter.post(
  '/providers/:providerId/contacts',
  handle(async (req, res) =>
    res.status(201).json({
      contact: await service.createContact(
        req.accessContext,
        id(req.params.providerId),
        parse(schema.createContact, req.body),
      ),
    }),
  ),
);
managerRouter.patch(
  '/providers/:providerId/contacts/:contactId',
  handle(async (req, res) =>
    res.json({
      contact: await service.updateContact(
        req.accessContext,
        id(req.params.providerId),
        id(req.params.contactId),
        parse(schema.updateContact, req.body),
      ),
    }),
  ),
);

module.exports = { assistanceRouter, managerRouter, providersRouter };
