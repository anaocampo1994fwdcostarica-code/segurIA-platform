const express = require('express');
const { z } = require('zod');
const requireAuth = require('../../middlewares/require-auth');
const { requireRole } = require('../../middlewares/require-role');
const { attachAccessContext } = require('../../shared/access/access-context');
const AppError = require('../../shared/errors/AppError');
const schema = require('./finance.schema');
const service = require('./finance.service');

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
const parse = (target, data) => {
  const result = schema.parse(target, data);
  if (!result) throw new AppError(400, 'INVALID_FINANCE_INPUT', 'Revise los datos financieros ingresados');
  return result;
};
const id = (value) => {
  const result = z.string().uuid().safeParse(value);
  if (!result.success) throw new AppError(404, 'NOT_FOUND', 'Recurso no encontrado');
  return result.data;
};
router.get(
  '/summary',
  handle(async (ctx, req, res) => res.json({ summary: await service.summary(ctx, parse(schema.filters, req.query)) })),
);
router.get(
  '/expenses',
  handle(async (ctx, req, res) =>
    res.json({ expenses: await service.listExpenses(ctx, parse(schema.filters, req.query)) }),
  ),
);
router.post(
  '/expenses',
  handle(async (ctx, req, res) =>
    res.status(201).json({ expense: await service.createExpense(ctx, parse(schema.createExpense, req.body)) }),
  ),
);
router.get(
  '/policies/:policyId/summary',
  handle(async (ctx, req, res) => {
    const policyId = id(req.params.policyId);
    return res.json({ summary: await service.summary(ctx, { ...parse(schema.filters, req.query), policyId }) });
  }),
);
module.exports = router;
