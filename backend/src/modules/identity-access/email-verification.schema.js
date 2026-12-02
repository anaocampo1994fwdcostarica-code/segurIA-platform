const { z } = require('zod');
const AppError = require('../../shared/errors/AppError');
const verifySchema = z
  .object({
    token: z
      .string()
      .min(43)
      .max(43)
      .regex(/^[A-Za-z0-9_-]+$/),
  })
  .strict();
const resendSchema = z.object({ email: z.string().trim().email().max(320) }).strict();
function parse(schema, body) {
  const result = schema.safeParse(body);
  if (!result.success) throw new AppError(400, 'VALIDATION_ERROR', 'La solicitud no es válida');
  return result.data;
}
module.exports = {
  parseVerify: (body) => parse(verifySchema, body),
  parseResend: (body) => ({ ...parse(resendSchema, body), email: body.email.trim().toLowerCase() }),
};
