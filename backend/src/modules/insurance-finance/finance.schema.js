const { z } = require('zod');
const UUID = z.string().uuid();
const date = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}$/)
  .refine((v) => {
    const parsed = new Date(`${v}T00:00:00Z`);
    return !Number.isNaN(parsed.valueOf()) && parsed.toISOString().slice(0, 10) === v;
  });
const money = z
  .string()
  .regex(/^(?:0|[1-9]\d{0,9})(?:\.\d{1,2})?$/)
  .refine((v) => Number(v) > 0);
const createExpense = z
  .object({
    policyId: UUID.optional().nullable(),
    claimTrackingId: UUID.optional().nullable(),
    expenseType: z.enum(['premium', 'deductible', 'copay', 'out_of_pocket', 'other']),
    description: z.string().trim().min(2).max(240),
    amount: money,
    currency: z.enum(['CRC', 'USD']),
    incurredOn: date,
  })
  .refine(({ claimTrackingId, policyId }) => !claimTrackingId || Boolean(policyId), {
    message: 'Asocie el gasto a una póliza',
  });
const filters = z
  .object({
    currency: z.enum(['CRC', 'USD']).optional(),
    expenseType: z.enum(['premium', 'deductible', 'copay', 'out_of_pocket', 'other']).optional(),
    policyId: UUID.optional(),
    from: date.optional(),
    to: date.optional(),
  })
  .refine(({ from, to }) => !from || !to || from <= to, { message: 'Rango de fechas inválido' });
module.exports = {
  parse: (schema, input) => {
    const result = schema.safeParse(input);
    return result.success ? result.data : null;
  },
  createExpense,
  filters,
};
