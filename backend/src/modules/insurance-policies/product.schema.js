const { z } = require('zod');

const createProductSchema = z
  .object({
    policyType: z.enum(['medical', 'auto', 'life', 'travel', 'home']),
    name: z.string().trim().min(2).max(150),
    productCode: z
      .string()
      .trim()
      .min(1)
      .max(60)
      .regex(/^[A-Za-z0-9._-]+$/),
  })
  .strict();

function parseCreateProduct(body) {
  const result = createProductSchema.safeParse(body);
  if (!result.success) return null;
  return { ...result.data, productCode: result.data.productCode.toUpperCase() };
}

function parseEffectiveFrom(value) {
  const parsed = z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}$/)
    .safeParse(value);
  if (!parsed.success || Number.isNaN(Date.parse(`${parsed.data}T00:00:00Z`))) return null;
  const date = new Date(`${parsed.data}T00:00:00Z`);
  if (date.toISOString().slice(0, 10) !== parsed.data) return null;
  return parsed.data;
}

module.exports = { parseCreateProduct, parseEffectiveFrom };
