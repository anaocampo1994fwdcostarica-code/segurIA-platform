// Catálogos: lectura pública (solo FAQ y contacto), lectura autenticada y administración separada
// para SegurIA (globales) y para cada aseguradora (los suyos). Bearer sin cookies: no aplica CSRF.
const express = require('express');
const { ipKeyGenerator, rateLimit } = require('express-rate-limit');
const { z } = require('zod');
const requireAuth = require('../../middlewares/require-auth');
const { requireActiveOrganization, requireRole } = require('../../middlewares/require-role');
const { attachAccessContext } = require('../../shared/access/access-context');
const AppError = require('../../shared/errors/AppError');
const schema = require('./catalog.schema');
const service = require('./catalog.service');
const access = require('./catalog-access.service');

const handle = (fn) => async (req, res, next) => {
  res.set('Cache-Control', 'no-store');
  try {
    return await fn(req, res);
  } catch (error) {
    return next(error);
  }
};
const notFound = () => new AppError(404, 'NOT_FOUND', 'Recurso no encontrado');
const catalogOf = (req) => {
  if (!schema.CATALOG_CODES.includes(req.params.catalogCode)) throw notFound();
  return req.params.catalogCode;
};
const itemOf = (req) => {
  if (!z.uuid().safeParse(req.params.itemId).success) throw notFound();
  return req.params.itemId;
};
const parse = (target, value) => {
  const result = target.safeParse(value);
  if (!result.success) throw new AppError(400, 'INVALID_CATALOG_INPUT', 'Revise los datos del catálogo');
  return result.data;
};

// Límite propio, además del global.
const publicLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 60,
  standardHeaders: 'draft-8',
  legacyHeaders: false,
  keyGenerator: (req) => ipKeyGenerator(req.ip),
  handler: (req, res) => res.status(429).json({ error: 'RATE_LIMITED', message: 'Demasiadas solicitudes' }),
});

const publicCatalogRouter = express.Router();
publicCatalogRouter.get(
  '/:catalogCode',
  publicLimiter,
  handle(async (req, res) => res.json({ items: await service.listPublic(req.params.catalogCode) })),
);

const catalogRouter = express.Router();
catalogRouter.use(requireAuth(), attachAccessContext());
catalogRouter.get(
  '/:catalogCode',
  handle(async (req, res) => {
    const catalogCode = catalogOf(req);
    const filter = parse(schema.listFilter, req.query);
    return res.json({ items: await access.listVisible(req.accessContext, catalogCode, filter) });
  }),
);

function managementRouter(...guards) {
  const router = express.Router();
  router.use(requireAuth(), ...guards, attachAccessContext());
  router.get(
    '/:catalogCode',
    handle(async (req, res) => res.json({ items: await service.listManaged(req.accessContext, catalogOf(req)) })),
  );
  router.post(
    '/:catalogCode',
    handle(async (req, res) => {
      const catalogCode = catalogOf(req);
      const item = await service.createItem(req.accessContext, catalogCode, parse(schema.createItem, req.body));
      return res.status(201).json({ item });
    }),
  );
  router.patch(
    '/:catalogCode/:itemId',
    handle(async (req, res) => {
      const [catalogCode, itemId] = [catalogOf(req), itemOf(req)];
      const changes = parse(schema.updateItem, req.body);
      return res.json({ item: await service.updateItem(req.accessContext, catalogCode, itemId, changes) });
    }),
  );
  return router;
}

const adminCatalogRouter = managementRouter(requireRole('platform_admin'));
const organizationCatalogRouter = managementRouter(requireRole('insurer_manager'), requireActiveOrganization());

module.exports = { adminCatalogRouter, catalogRouter, organizationCatalogRouter, publicCatalogRouter };
