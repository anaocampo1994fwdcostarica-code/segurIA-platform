const { z } = require('zod');
const TYPES = ['medical', 'auto', 'life', 'travel', 'home'];
const CONTRACT_DOCUMENT_TYPES = [
  'general_conditions',
  'particular_conditions',
  'individual_certificate',
  'contracted_benefits',
  'policy_schedule',
  'addendum',
  'endorsement',
  'renewal',
  'annex',
  'supplement',
];
const isCalendarDate = (value) => {
  const parsed = new Date(`${value}T00:00:00Z`);
  return (
    /^\d{4}-\d{2}-\d{2}$/.test(value) && !Number.isNaN(parsed.valueOf()) && parsed.toISOString().slice(0, 10) === value
  );
};
const date = z.string().refine(isCalendarDate).optional().or(z.literal(''));
const fields = z
  .object({
    policyType: z.enum(TYPES),
    policyNumber: z.string().trim().min(3).max(100).optional(),
    insurerOrganizationId: z.string().uuid().optional().or(z.literal('')),
    insuranceProductId: z.string().uuid().optional().or(z.literal('')),
    startDate: date,
    endDate: date,
    renewalDate: date,
    premiumAmount: z
      .string()
      .regex(/^\d{1,10}(\.\d{1,2})?$/)
      .optional()
      .or(z.literal('')),
    currency: z.enum(['CRC', 'USD']).optional().or(z.literal('')),
    paymentFrequency: z.enum(['monthly', 'quarterly', 'semiannual', 'annual', 'single']).optional().or(z.literal('')),
    notes: z.string().max(1000).optional().or(z.literal('')),
  })
  .strict();
// Vincular una póliza con una aseguradora es una decisión explícita del titular: sin consentimiento no hay vínculo.
const policyInsurerLink = z
  .object({
    insurerOrganizationId: z.string().uuid(),
    insuranceProductId: z.string().uuid(),
    consent: z.literal(true),
  })
  .strict();
function parseCreate(body) {
  const parsed = fields.safeParse(body);
  if (!parsed.success) return { success: false };
  const value = parsed.data;
  if (value.startDate && value.endDate && value.startDate > value.endDate) return { success: false };
  if (Boolean(value.insurerOrganizationId) !== Boolean(value.insuranceProductId)) return { success: false };
  return { success: true, data: value };
}
function parseVersion(body) {
  const effectiveFrom = z.string().safeParse(body?.effectiveFrom);
  return effectiveFrom.success && isCalendarDate(effectiveFrom.data) ? effectiveFrom.data : null;
}
const policyMetadata = z
  .object({
    policyNumber: z.string().trim().min(3).max(100).optional(),
    startDate: date,
    endDate: date,
    renewalDate: date,
    premiumAmount: z
      .string()
      .regex(/^\d{1,10}(\.\d{1,2})?$/)
      .optional(),
    currency: z.enum(['CRC', 'USD']).optional(),
    paymentFrequency: z.enum(['monthly', 'quarterly', 'semiannual', 'annual', 'single']).optional(),
  })
  .strict()
  .refine((value) => Object.keys(value).length > 0)
  .refine((value) => !value.startDate || !value.endDate || value.startDate <= value.endDate);
const contractDocument = z
  .object({
    documentType: z.enum(CONTRACT_DOCUMENT_TYPES),
    documentId: z.string().uuid().optional(),
    versionLabel: z.string().trim().max(80).optional(),
    issuedOn: date,
    effectiveFrom: date,
    effectiveTo: date,
    modifiesDocumentId: z.string().uuid().optional(),
    relationNote: z.string().trim().max(1000).optional(),
    affectedBenefitKeys: z
      .array(z.string().regex(/^[a-z0-9_]{2,100}$/))
      .max(50)
      .optional(),
    affectedClauseIds: z.array(z.string().uuid()).max(50).optional(),
  })
  .strict()
  .refine((value) => !value.effectiveFrom || !value.effectiveTo || value.effectiveFrom <= value.effectiveTo)
  .refine((value) => !value.modifiesDocumentId || Boolean(value.relationNote));
const confirmContractDocument = z
  .object({
    pageNumber: z.number().int().min(1).max(200),
    quote: z.string().trim().min(8).max(1000),
  })
  .strict();
const optionalAmount = z
  .string()
  .regex(/^(?:0|[1-9]\d{0,13})(?:\.\d{1,2})?$/)
  .optional();
const benefit = z
  .object({
    sourceContractDocumentId: z.string().uuid(),
    benefitKey: z
      .string()
      .trim()
      .regex(/^[a-z0-9_]{2,100}$/),
    name: z.string().trim().min(2).max(200),
    service: z.string().trim().max(160).optional(),
    plan: z.string().trim().max(100).optional(),
    selectionState: z.enum(['offered', 'selected', 'contracted', 'not_contracted', 'unknown']),
    limitAmount: optionalAmount,
    sublimitAmount: optionalAmount,
    currency: z.enum(['CRC', 'USD']).optional(),
    unit: z.string().trim().max(40).optional(),
    frequency: z.string().trim().max(80).optional(),
    deductibleAmount: optionalAmount,
    copayAmount: optionalAmount,
    coinsurancePercent: z
      .string()
      .regex(/^(?:100(?:\.00?)?|\d{1,2}(?:\.\d{1,2})?)$/)
      .optional(),
    coveragePercent: z
      .string()
      .regex(/^(?:100(?:\.00?)?|\d{1,2}(?:\.\d{1,2})?)$/)
      .optional(),
    effectiveFrom: date,
    effectiveTo: date,
    sourcePage: z.number().int().min(1).max(200),
    sourceQuote: z.string().trim().min(8).max(1000),
  })
  .strict()
  .refine((value) => !value.effectiveFrom || !value.effectiveTo || value.effectiveFrom <= value.effectiveTo);
const contractClause = z
  .object({
    sourceContractDocumentId: z.string().uuid(),
    clauseKey: z.string().regex(/^[a-z0-9_]{2,100}$/),
    clauseType: z.enum([
      'coverage',
      'exclusion',
      'exception',
      'requirement',
      'waiting_period',
      'territorial_restriction',
      'special_condition',
      'network_condition',
      'definition',
      'procedure',
      'limit',
      'sublimit',
      'deductible',
      'copay',
    ]),
    title: z.string().trim().min(2).max(200),
    sectionRef: z.string().trim().max(120).optional(),
    sourcePage: z.number().int().min(1).max(200),
    sourceQuote: z.string().trim().min(8).max(1000),
    effectiveFrom: date,
    effectiveTo: date,
  })
  .strict()
  .refine((value) => !value.effectiveFrom || !value.effectiveTo || value.effectiveFrom <= value.effectiveTo);
const benefitUsage = z
  .object({
    usedOn: z.string().refine(isCalendarDate),
    quantity: z
      .string()
      .regex(/^(?:0*[1-9]\d{0,8}|\d{1,9}\.\d{1,2})$/)
      .refine((value) => Number(value) > 0),
    amountPaid: optionalAmount,
    currency: z.enum(['CRC', 'USD']).optional(),
    provider: z.string().trim().max(160).optional(),
    notes: z.string().trim().max(1000).optional(),
  })
  .strict()
  .refine((value) => Boolean(value.amountPaid) === Boolean(value.currency));
const createBenefitUsage = benefitUsage.extend({ clientKey: z.string().uuid() });
module.exports = {
  TYPES,
  CONTRACT_DOCUMENT_TYPES,
  contractDocument,
  confirmContractDocument,
  benefit,
  contractClause,
  createBenefitUsage,
  updateBenefitUsage: benefitUsage,
  parseCreate,
  parseVersion,
  policyMetadata,
  policyInsurerLink,
};
