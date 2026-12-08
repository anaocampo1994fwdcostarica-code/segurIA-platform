// Validación de entradas de organizaciones y de asignación de acceso (tarea 1.6). Esquemas
// estrictos: cualquier campo no previsto (role, organizationId en otros contextos…) se rechaza.
const { z } = require('zod');
const AppError = require('../../shared/errors/AppError');

const uuid = z.string().uuid();
const text = (min, max) =>
  z
    .string()
    .trim()
    .min(min)
    .max(max)
    .refine(
      (value) => ![...value].some((char) => char.charCodeAt(0) < 0x20 || char.charCodeAt(0) === 0x7f),
      'Caracteres de control no permitidos',
    );

const createOrganization = z.object({ name: text(2, 150), legalId: text(1, 30) }).strict();
const updateOrganizationStatus = z.object({ isActive: z.boolean() }).strict();
// Solo roles asignables por un administrador: platform_admin NUNCA se concede por API.
const assignAccess = z
  .discriminatedUnion('role', [
    z.object({ role: z.literal('insured') }).strict(),
    z.object({ role: z.literal('insurer_manager'), organizationId: uuid }).strict(),
  ])
  .optional();
const userLookup = z.object({ email: z.string().trim().toLowerCase().email().max(320) }).strict();

function parse(schemaToUse, value) {
  const result = schemaToUse.safeParse(value);
  if (!result.success || result.data === undefined) {
    // Mismo formato que registro y sesión. Nunca se devuelve el valor recibido.
    const issues = result.error?.issues ?? [{ path: [], message: 'Cuerpo requerido' }];
    throw new AppError(400, 'VALIDATION_ERROR', 'La solicitud no es válida', {
      fields: issues.map((issue) => ({ path: issue.path.join('.'), message: issue.message })),
    });
  }
  return result.data;
}

function parseId(value) {
  if (!uuid.safeParse(value).success) throw new AppError(404, 'NOT_FOUND', 'Recurso no encontrado');
  return value;
}

module.exports = {
  parseAssignAccess: (body) => parse(assignAccess, body),
  parseCreateOrganization: (body) => parse(createOrganization, body),
  parseId,
  parseUpdateOrganizationStatus: (body) => parse(updateOrganizationStatus, body),
  parseUserLookup: (query) => parse(userLookup, query),
};
