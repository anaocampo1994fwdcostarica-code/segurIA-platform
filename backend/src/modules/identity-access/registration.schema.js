const { z } = require('zod');
const {
  MAX_PASSWORD_BYTES,
  MAX_PASSWORD_LENGTH,
  MIN_PASSWORD_LENGTH,
  isCommonPassword,
} = require('./password.service');
const AppError = require('../../shared/errors/AppError');

const legalDecisionSchema = z
  .object({ legalDocumentVersionId: z.uuid(), decision: z.enum(['granted', 'declined', 'acknowledged']) })
  .strict();
const registrationSchema = z
  .object({
    fullName: z.string().trim().min(2).max(150),
    email: z.string().trim().email().max(320),
    password: z
      .string()
      .min(MIN_PASSWORD_LENGTH)
      .max(MAX_PASSWORD_LENGTH)
      .refine(
        (value) => Buffer.byteLength(value, 'utf8') <= MAX_PASSWORD_BYTES,
        'La contraseña supera el límite UTF-8 permitido',
      )
      .refine((value) => !isCommonPassword(value), 'La contraseña es demasiado común o repetitiva'),
    legalDecisions: z.array(legalDecisionSchema).min(1).max(10),
  })
  .strict();

function parseRegistration(input) {
  const result = registrationSchema.safeParse(input);
  if (!result.success) {
    throw new AppError(400, 'VALIDATION_ERROR', 'La solicitud de registro no es válida', {
      fields: result.error.issues.map((issue) => ({ path: issue.path.join('.'), message: issue.message })),
    });
  }
  return { ...result.data, email: result.data.email.toLowerCase() };
}

module.exports = { parseRegistration, registrationSchema };
