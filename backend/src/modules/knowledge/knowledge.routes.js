const express = require('express');
const { z } = require('zod');
const requireAuth = require('../../middlewares/require-auth');
const { requireRole } = require('../../middlewares/require-role');
const { attachAccessContext } = require('../../shared/access/access-context');
const AppError = require('../../shared/errors/AppError');
const schema = require('./knowledge.schema');
const service = require('./knowledge.service');

const handle = (fn) => async (req, res, next) => {
  res.set('Cache-Control', 'no-store');
  try {
    return await fn(req.accessContext, req, res);
  } catch (error) {
    return next(error);
  }
};
const id = (value) => {
  if (!z.uuid().safeParse(value).success) throw new AppError(404, 'NOT_FOUND', 'Recurso no encontrado');
  return value;
};

function router(role) {
  const result = express.Router();
  result.use(requireAuth(), requireRole(role), attachAccessContext());
  return result;
}

// Lectura del asegurado.
const knowledgeRouter = router('insured');
knowledgeRouter.get(
  '/',
  handle(async (ctx, req, res) =>
    res.json({ articles: await service.listVisible(ctx, schema.parseFilter(req.query)) }),
  ),
);
knowledgeRouter.get(
  '/:articleId',
  handle(async (ctx, req, res) => res.json({ article: await service.getVisible(ctx, id(req.params.articleId)) })),
);

// Gestión: el alcance (plataforma u organización) lo decide el rol, no la petición.
function managementRouter(role) {
  const result = router(role);
  result.get(
    '/',
    handle(async (ctx, req, res) => res.json({ articles: await service.listManaged(ctx) })),
  );
  result.post(
    '/',
    handle(async (ctx, req, res) =>
      res.status(201).json({ article: await service.createDraft(ctx, schema.parseArticle(req.body)) }),
    ),
  );
  result.post(
    '/:articleId/publish',
    handle(async (ctx, req, res) => res.json({ article: await service.publish(ctx, id(req.params.articleId)) })),
  );
  return result;
}

module.exports = {
  knowledgeRouter,
  adminKnowledgeRouter: managementRouter('platform_admin'),
  organizationKnowledgeRouter: managementRouter('insurer_manager'),
};
