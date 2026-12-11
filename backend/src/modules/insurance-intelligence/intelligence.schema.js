// Entradas estrictas: ningún esquema acepta usuario, rol ni propietario.
const { z } = require('zod');
const AppError = require('../../shared/errors/AppError');

const target = { policyId: z.uuid(), versionId: z.uuid() };
const schemas = {
  analyze: z.strictObject({ reprocess: z.boolean().default(false) }),
  confirmAnalysis: z.strictObject({ clauseId: z.uuid().optional() }),
  conversation: z.strictObject(target),
  message: z.strictObject({ message: z.string().trim().min(3).max(800) }),
  agentQuestion: z.strictObject({ question: z.string().trim().min(3).max(800) }),
};

function parse(name, value) {
  const result = schemas[name].safeParse(value ?? {});
  if (!result.success)
    throw new AppError(400, 'VALIDATION_ERROR', 'La solicitud no es válida', {
      fields: result.error.issues.map((issue) => ({ path: issue.path.join('.'), message: issue.message })),
    });
  return result.data;
}

function parseId(value) {
  if (!z.uuid().safeParse(value).success) throw new AppError(404, 'NOT_FOUND', 'Recurso no encontrado');
  return value;
}

function parsePage(value) {
  if (!/^[1-9]\d{0,2}$/.test(value)) throw new AppError(404, 'NOT_FOUND', 'Recurso no encontrado');
  return Number(value);
}

module.exports = { parse, parseId, parsePage };
