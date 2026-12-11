// Entradas de los endpoints de negocio con agentes: ningún esquema acepta usuario, rol ni propietario.
const { z } = require('zod');
const AppError = require('../../shared/errors/AppError');

const money = z
  .string()
  .regex(/^(?:0|[1-9]\d{0,9})(?:\.\d{1,2})?$/, 'use un monto positivo con dos decimales como máximo')
  .refine((value) => Number(value) > 0, 'el monto debe ser mayor que cero');

const moneyOrZero = z
  .string()
  .regex(/^(?:0|[1-9]\d{0,9})(?:\.\d{1,2})?$/, 'use un monto con dos decimales como máximo');
const costBase = {
  versionId: z.uuid().optional(),
  serviceKey: z.string().trim().min(1).max(120),
  serviceDate: z.iso.date(),
  modality: z.enum(['in', 'out']),
  recognizedTariff: money.optional(),
  deductiblePending: moneyOrZero.optional(),
  assumeBilledAsRecognized: z.boolean().optional(),
};

const filters = z
  .strictObject({
    currency: z.enum(['CRC', 'USD']).optional(),
    expenseType: z.enum(['premium', 'deductible', 'copay', 'out_of_pocket', 'other']).optional(),
    policyId: z.uuid().optional(),
    from: z.iso.date().optional(),
    to: z.iso.date().optional(),
  })
  .refine(({ from, to }) => !from || !to || from <= to, { message: 'Rango de fechas inválido' });

const schemas = {
  costEstimate: z.strictObject({
    amount: money,
    currency: z.enum(['CRC', 'USD']),
    scenario: z.string().trim().max(300).optional(),
    versionId: z.uuid().optional(),
  }),
  costConditions: z.strictObject(costBase),
  costCalculation: z.strictObject({ ...costBase, amount: money }),
  costSetup: z.strictObject({ versionId: z.uuid().optional() }),
  financeFilters: filters,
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

module.exports = { parse, parseId };
