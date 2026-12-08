// Validación estricta del Centro de Privacidad (tarea 1.7). Ningún esquema acepta userId,
// role, organizationId ni propietarios: el titular sale siempre del AccessContext.
const { z } = require('zod');
const AppError = require('../../shared/errors/AppError');
const { REQUEST_TYPES } = require('./privacy-request.model');

const uuid = z.string().uuid();
const fullName = z
  .string()
  .trim()
  .min(2)
  .max(150)
  .refine(
    (value) => ![...value].some((char) => char.charCodeAt(0) < 0x20 || char.charCodeAt(0) === 0x7f),
    'Caracteres de control no permitidos',
  );

const rectification = z.object({ fullName }).strict();
const consentDecision = z.object({ decision: z.enum(['granted', 'revoked']) }).strict();
// consent_revocation se gestiona con /consents; las demás se registran para atención manual.
const createRequest = z
  .object({ requestType: z.enum(REQUEST_TYPES.filter((t) => t !== 'consent_revocation')) })
  .strict();
const adminTransition = z.object({ status: z.enum(['in_review', 'completed', 'rejected']) }).strict();
const adminFilter = z
  .object({ status: z.enum(['received', 'in_review', 'completed', 'rejected', 'cancelled']).optional() })
  .strict();

function parse(schemaToUse, value) {
  const result = schemaToUse.safeParse(value);
  if (!result.success) {
    throw new AppError(400, 'VALIDATION_ERROR', 'La solicitud no es válida', {
      fields: result.error.issues.map((issue) => ({ path: issue.path.join('.'), message: issue.message })),
    });
  }
  return result.data;
}

function parseId(value) {
  if (!uuid.safeParse(value).success) throw new AppError(404, 'NOT_FOUND', 'Recurso no encontrado');
  return value;
}

module.exports = {
  parseAdminFilter: (query) => parse(adminFilter, query ?? {}),
  parseAdminTransition: (body) => parse(adminTransition, body),
  parseConsentDecision: (body) => parse(consentDecision, body),
  parseCreateRequest: (body) => parse(createRequest, body),
  parseId,
  parseRectification: (body) => parse(rectification, body),
};
