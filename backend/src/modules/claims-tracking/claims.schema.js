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
  'ready_to_send',
  'partially_paid',
];
const CARE_TYPES = [
  'psychology',
  'physiotherapy',
  'general',
  'specialist',
  'medication',
  'laboratory',
  'diagnostics',
  'hospitalization',
  'other',
];
const STATUS_GROUPS = ['pending', 'paid', 'preparing', 'open', 'approved_pending'];
const providerName = z.string().trim().min(2).max(160);

const createClaim = z
  .object({
    policyId: UUID,
    claimType: z.enum(CLAIM_TYPES).optional().default('reimbursement'),
    careType: z.enum(CARE_TYPES).optional(),
    title: z.string().trim().min(3).max(160).optional(),
    providerName: providerName.optional(),
    amountPaidProvider: money.optional(),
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
  })
  .refine(({ title, careType }) => Boolean(title || careType), { message: 'Indique el tipo de atención' })
  .refine(
    ({ amountPaidProvider, amountRequested }) =>
      !amountPaidProvider || Number(amountRequested) <= Number(amountPaidProvider),
    {
      message: 'El monto solicitado no puede superar lo pagado al proveedor',
    },
  );
const updateClaim = z
  .object({
    title: z.string().trim().min(3).max(160).optional(),
    description: z.string().trim().max(2000).optional(),
    eventDate: date.optional(),
    nextDeadline: date.nullable().optional(),
    status: z.enum(STATUSES).optional(),
    amountApproved: optionalMoney.nullable(),
    externalReference: z.string().trim().max(120).nullable().optional(),
    careType: z.enum(CARE_TYPES).optional(),
    providerName: providerName.nullable().optional(),
    amountPaidProvider: money.optional(),
    amountRequested: money.optional(),
    submittedOn: date.optional(),
    note: z.string().trim().max(1000).optional(),
  })
  .refine((body) => Object.keys(body).some((key) => key !== 'note'), { message: 'Debe indicar cambios' })
  .refine(({ eventDate, nextDeadline }) => !eventDate || !nextDeadline || nextDeadline >= eventDate, {
    message: 'La fecha de seguimiento no puede preceder al evento',
  });
const requirement = z.object({ fulfilled: z.boolean() });
const requirementEvidence = z
  .object({
    reviewStatus: z.enum(['associated', 'retired']).optional(),
  })
  .strict();
const attachDocument = z.object({ documentId: UUID, documentTypeItemId: UUID.optional() });
const expedientDocumentUpdate = z
  .object({
    position: z.number().int().min(0).max(10000).optional(),
    includedInExpedient: z.boolean().optional(),
    documentTypeItemId: UUID.nullable().optional(),
  })
  .strict()
  .refine((value) => Object.keys(value).length > 0, { message: 'Indique al menos un cambio' });
const manifestPage = z.object({
  sourcePage: z.number().int().min(1).max(200),
  position: z.number().int().min(0).max(200),
  included: z.boolean(),
  rotation: z.union([z.literal(0), z.literal(90), z.literal(180), z.literal(270)]),
});
const expedientManifest = z
  .object({
    schemaVersion: z.literal(1),
    documents: z
      .array(
        z.object({
          documentId: UUID,
          position: z.number().int().min(0).max(10000),
          pages: z.array(manifestPage).min(1).max(200),
        }),
      )
      .min(1)
      .max(200),
  })
  .strict();
const expedientDocumentOrder = z
  .object({ documentIds: z.array(UUID).min(1).max(200) })
  .strict()
  .refine(({ documentIds }) => new Set(documentIds).size === documentIds.length, {
    message: 'La lista contiene documentos repetidos',
  });
const generateExpedient = z.object({ generationKey: UUID, manifest: expedientManifest }).strict();
const addReceipt = z.object({
  amount: money,
  receivedOn: date,
  reference: z.string().trim().max(120).optional().default(''),
});
const listFilter = z
  .object({
    status: z.enum(STATUSES).optional(),
    group: z.enum(STATUS_GROUPS).optional(),
    careType: z.enum(CARE_TYPES).optional(),
    insurerId: UUID.optional(),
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
module.exports = {
  CARE_TYPES,
  STATUSES,
  addReceipt,
  attachDocument,
  createClaim,
  expedientDocumentUpdate,
  expedientDocumentOrder,
  expedientManifest,
  generateExpedient,
  listFilter,
  parse,
  requirement,
  requirementEvidence,
  updateClaim,
};
