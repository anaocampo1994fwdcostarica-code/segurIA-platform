const { z } = require('zod');
const UUID = z.string().uuid();
const money = z
  .string()
  .regex(/^(?:0|[1-9]\d{0,9})(?:\.\d{1,2})?$/)
  .refine((v) => Number(v) > 0);
const optionalMoney = money.optional();
const date = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}$/)
  .refine((v) => {
    const parsed = new Date(`${v}T00:00:00Z`);
    return !Number.isNaN(parsed.valueOf()) && parsed.toISOString().slice(0, 10) === v;
  });
const CLAIM_TYPES = ['reimbursement', 'indemnity'];
const STATUSES = [
  'draft',
  'submitted',
  'in_review',
  'information_required',
  'approved',
  'partially_approved',
  'rejected',
  'paid',
  'closed',
];

const createClaim = z
  .object({
    policyId: UUID,
    claimType: z.enum(CLAIM_TYPES),
    title: z.string().trim().min(3).max(160),
    description: z.string().trim().max(2000).optional().default(''),
    eventDate: date,
    nextDeadline: date.optional().nullable(),
    amountRequested: money,
    currency: z.enum(['CRC', 'USD']),
    externalReference: z.string().trim().max(120).optional().default(''),
    note: z.string().trim().max(1000).optional().default(''),
  })
  .refine(({ eventDate, nextDeadline }) => !nextDeadline || nextDeadline >= eventDate, {
    message: 'La fecha de seguimiento no puede preceder al evento',
  });
const updateClaim = z
  .object({
    title: z.string().trim().min(3).max(160).optional(),
    description: z.string().trim().max(2000).optional(),
    eventDate: date.optional(),
    nextDeadline: date.nullable().optional(),
    status: z.enum(STATUSES).optional(),
    amountApproved: optionalMoney.nullable(),
    externalReference: z.string().trim().max(120).nullable().optional(),
    note: z.string().trim().max(1000).optional(),
  })
  .refine((body) => Object.keys(body).some((key) => key !== 'note'), { message: 'Debe indicar cambios' })
  .refine(({ eventDate, nextDeadline }) => !eventDate || !nextDeadline || nextDeadline >= eventDate, {
    message: 'La fecha de seguimiento no puede preceder al evento',
  });
const requirement = z.object({ fulfilled: z.boolean() });
const attachDocument = z.object({ documentId: UUID });
const addReceipt = z.object({
  amount: money,
  receivedOn: date,
  reference: z.string().trim().max(120).optional().default(''),
});
const listFilter = z
  .object({
    status: z.enum(STATUSES).optional(),
    claimType: z.enum(CLAIM_TYPES).optional(),
    policyId: UUID.optional(),
    currency: z.enum(['CRC', 'USD']).optional(),
    from: date.optional(),
    to: date.optional(),
    q: z.string().trim().max(80).optional(),
  })
  .refine(({ from, to }) => !from || !to || from <= to, { message: 'Rango de fechas inválido' });

function parse(schema, input) {
  const result = schema.safeParse(input);
  return result.success ? result.data : null;
}
module.exports = { STATUSES, addReceipt, attachDocument, createClaim, listFilter, parse, requirement, updateClaim };
