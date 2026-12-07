// Entradas estrictas: ningún esquema acepta usuario, rol ni propietario.
const { z } = require('zod');
const AppError = require('../../shared/errors/AppError');

const target = { policyId: z.uuid(), versionId: z.uuid() };
const money = z.string().regex(/^\d{1,10}(\.\d{1,2})?$/, 'use un monto positivo con dos decimales como máximo');

const schemas = {
  analyze: z.strictObject({ reprocess: z.boolean().default(false) }),
  coverage: z.strictObject({ ...target, question: z.string().trim().min(5).max(500) }),
  exclusions: z.strictObject({ ...target, question: z.string().trim().min(5).max(800) }),
  cost: z.strictObject({
    ...target,
    currency: z.enum(['CRC', 'USD']),
    amount: money,
    deductible: money,
    copayPercent: z.number().min(0).max(100).default(0),
    copayFixed: money.default('0'),
    limit: money.nullable().default(null),
    clauseIds: z.array(z.uuid()).max(6).default([]),
  }),
  documentCheck: z.strictObject({
    ...target,
    procedureType: z.enum(['reimbursement', 'indemnity']),
    items: z
      .array(z.strictObject({ requirementClauseId: z.uuid(), documentId: z.uuid().nullable() }))
      .max(20)
      .default([]),
  }),
  conversation: z.strictObject(target),
  message: z.strictObject({ message: z.string().trim().min(3).max(800) }),
  claimAssistant: z.strictObject({ question: z.string().trim().min(5).max(800) }),
  claimDocumentCheck: z.strictObject({
    items: z
      .array(z.strictObject({ requirementClauseId: z.uuid(), documentId: z.uuid().nullable() }))
      .max(20)
      .default([]),
  }),
  financialInsights: z
    .strictObject({
      currency: z.enum(['CRC', 'USD']).optional(),
      expenseType: z.enum(['premium', 'deductible', 'copay', 'out_of_pocket', 'other']).optional(),
      policyId: z.uuid().optional(),
      from: z.iso.date().optional(),
      to: z.iso.date().optional(),
    })
    .refine(({ from, to }) => !from || !to || from <= to, { message: 'Rango de fechas inválido' }),
};

function parse(name, value) {
  const result = schemas[name].safeParse(value ?? {});
  if (!result.success)
    throw new AppError(400, 'VALIDATION_ERROR', 'La solicitud no es válida', {
      fields: result.error.issues.map((issue) => ({ path: issue.path.join('.'), message: issue.message })),
    });
  return result.data;
}

function parseId(value) {
  if (!z.uuid().safeParse(value).success) throw new AppError(404, 'NOT_FOUND', 'Recurso no encontrado');
  return value;
}

function parsePage(value) {
  if (!/^[1-9]\d{0,2}$/.test(value)) throw new AppError(404, 'NOT_FOUND', 'Recurso no encontrado');
  return Number(value);
}

module.exports = { parse, parseId, parsePage };
