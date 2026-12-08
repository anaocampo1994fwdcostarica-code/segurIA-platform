const { z } = require('zod');
const TYPES = ['medical', 'auto', 'life', 'travel', 'home'];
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
    policyNumber: z.string().trim().min(3).max(100),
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
module.exports = { TYPES, parseCreate, parseVersion };
