const express = require('express');
const { z } = require('zod');
const requireAuth = require('../../middlewares/require-auth');
const { requireRole } = require('../../middlewares/require-role');
const { attachAccessContext } = require('../../shared/access/access-context');
const AppError = require('../../shared/errors/AppError');
const schema = require('./claims.schema');
const service = require('./claims.service');

const router = express.Router();
router.use(requireAuth(), requireRole('insured'), attachAccessContext());
const handle = (fn) => async (req, res, next) => {
  res.set('Cache-Control', 'no-store');
  try {
    return await fn(req.accessContext, req, res);
  } catch (error) {
    return next(error);
  }
};
const id = (value) => {
  const result = z.string().uuid().safeParse(value);
  if (!result.success) throw new AppError(404, 'NOT_FOUND', 'Recurso no encontrado');
  return result.data;
};
const parse = (target, data) => {
  const result = schema.parse(target, data);
  if (!result) throw new AppError(400, 'INVALID_CLAIM_INPUT', 'Revise los datos ingresados');
  return result;
};
router.get(
  '/',
  handle(async (ctx, req, res) => res.json({ claims: await service.list(ctx, parse(schema.listFilter, req.query)) })),
);
router.post(
  '/',
  handle(async (ctx, req, res) =>
    res.status(201).json({ claim: await service.create(ctx, parse(schema.createClaim, req.body)) }),
  ),
);
router.get(
  '/:claimId',
  handle(async (ctx, req, res) => res.json({ claim: await service.get(ctx, id(req.params.claimId)) })),
);
router.patch(
  '/:claimId',
  handle(async (ctx, req, res) =>
    res.json({ claim: await service.update(ctx, id(req.params.claimId), parse(schema.updateClaim, req.body)) }),
  ),
);
router.patch(
  '/:claimId/requirements/:requirementId',
  handle(async (ctx, req, res) => {
    const { fulfilled } = parse(schema.requirement, req.body);
    return res.json({
      claim: await service.setRequirement(ctx, id(req.params.claimId), id(req.params.requirementId), fulfilled),
    });
  }),
);
router.post(
  '/:claimId/documents',
  handle(async (ctx, req, res) => {
    const { documentId } = parse(schema.attachDocument, req.body);
    return res.json({ claim: await service.attachDocument(ctx, id(req.params.claimId), documentId) });
  }),
);
router.post(
  '/:claimId/receipts',
  handle(async (ctx, req, res) => {
    const input = parse(schema.addReceipt, req.body);
    return res.status(201).json({ claim: await service.addReceipt(ctx, id(req.params.claimId), input) });
  }),
);
module.exports = router;
