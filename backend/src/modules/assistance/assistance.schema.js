const { z } = require('zod');

const policyType = z.enum(['medical', 'auto', 'life', 'travel', 'home']);
const nonBlank = (max) => z.string().trim().min(1).max(max);
const nullableText = (max) => z.string().trim().max(max).nullable().optional();
const displayName = (max) => z.string().trim().min(2).max(max);
const sourceUrl = z
  .union([z.url({ protocol: /^https?$/ }).max(500), z.literal('')])
  .transform((value) => value || null)
  .nullable();

const listFilter = z.object({
  policyType: policyType.optional(),
  category: z.string().trim().min(1).max(40).optional(),
  organizationId: z.uuid().optional(),
  q: z.string().trim().max(100).optional(),
});

// Sin valores por defecto: en Zod 4, .partial() los conserva y un PATCH parcial
// borraría los servicios y ampliaría la visibilidad.
const providerFields = z
  .object({
    name: displayName(160),
    dataOrigin: z.enum(['institutional', 'synthetic']),
    category: nonBlank(40),
    policyType: policyType.nullable().optional(),
    details: z
      .object({
        provinceCode: z.string().max(1).nullable().optional(),
        cantonCode: z.string().max(3).nullable().optional(),
        districtCode: z.string().max(5).nullable().optional(),
        address: nullableText(300),
        hours: nullableText(300),
        website: sourceUrl.optional(),
        paymentMode: z.enum(['direct', 'reimbursement', 'both', 'unknown']).optional(),
        appointmentRequired: z.boolean().nullable().optional(),
        preauthorization: nullableText(300),
        requirements: nullableText(1000),
        plans: z.array(nonBlank(120)).max(20).optional(),
        recognizedRate: z
          .object({ amount: z.number().positive(), currency: z.enum(['CRC', 'USD']), effectiveUntil: z.iso.date() })
          .nullable()
          .optional(),
      })
      .strict()
      .optional(),
    specialty: nullableText(100),
    services: z.array(nonBlank(120)).max(30),
    location: nullableText(300),
    serviceArea: nullableText(160),
    sourceName: nonBlank(160),
    sourceUrl,
    sourceUpdatedAt: z.iso.date(),
    effectiveFrom: z.iso.date(),
    effectiveUntil: z.iso.date().nullable().optional(),
    visibility: z.enum(['insured', 'organization']),
    verificationConfirmed: z.literal(true),
  })
  .strict();

const createProvider = providerFields
  .extend({
    services: providerFields.shape.services.default([]),
    visibility: providerFields.shape.visibility.default('insured'),
  })
  .refine((value) => !value.effectiveUntil || value.effectiveUntil >= value.effectiveFrom, {
    message: 'La vigencia final no puede ser anterior a la inicial',
  });

const updateProvider = providerFields
  .omit({ dataOrigin: true, verificationConfirmed: true })
  .partial()
  .extend({ status: z.enum(['active', 'inactive']).optional(), verificationConfirmed: z.literal(true).optional() })
  .strict()
  .superRefine((value, ctx) => {
    const verifyingChange = ['sourceName', 'sourceUrl', 'sourceUpdatedAt', 'effectiveFrom', 'effectiveUntil'].some(
      (key) => key in value,
    );
    if (verifyingChange && value.verificationConfirmed !== true)
      ctx.addIssue({ code: 'custom', message: 'Confirme la nueva verificación de la fuente' });
  });

const contactFields = z
  .object({
    name: displayName(120),
    role: nullableText(100),
    phone: nullableText(40),
    email: z.email().max(254).nullable().optional(),
    sourceName: nonBlank(160),
    sourceUrl,
    sourceUpdatedAt: z.iso.date(),
    verificationConfirmed: z.literal(true),
  })
  .strict();

const createContact = contactFields.refine((value) => Boolean(value.phone || value.email), {
  message: 'Indique teléfono o correo',
});

const updateContact = contactFields
  .partial()
  .extend({ isActive: z.boolean().optional() })
  .strict()
  .superRefine((value, ctx) => {
    const verifyingChange = ['sourceName', 'sourceUrl', 'sourceUpdatedAt'].some((key) => key in value);
    if (verifyingChange && value.verificationConfirmed !== true)
      ctx.addIssue({ code: 'custom', message: 'Confirme la nueva verificación del contacto' });
  });

module.exports = { createContact, createProvider, listFilter, policyType, updateContact, updateProvider };
