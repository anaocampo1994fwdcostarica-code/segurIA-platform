// Entradas estrictas de Knowledge. La organización sale del AccessContext, nunca de la petición.
const { z } = require('zod');
const AppError = require('../../shared/errors/AppError');

const policyType = z.enum(['medical', 'auto', 'life', 'travel', 'home']);
const article = z.strictObject({
  title: z.string().trim().min(3).max(160),
  content: z.string().trim().min(20).max(6000),
  articleType: z.enum(['article', 'guide', 'procedure']),
  visibility: z.enum(['platform', 'organization_public', 'organization_restricted']),
  policyType: policyType.nullable().default(null),
  source: z.strictObject({
    name: z.string().trim().min(3).max(160),
    publisher: z.string().trim().min(2).max(160),
    referenceUrl: z
      .url({ protocol: /^https$/ })
      .max(300)
      .nullable()
      .default(null),
  }),
  seriesId: z.uuid().optional(),
});
const filter = z.strictObject({ policyType: policyType.optional() });

function parse(schema, value) {
  const result = schema.safeParse(value);
  if (!result.success)
    throw new AppError(400, 'VALIDATION_ERROR', 'La solicitud no es válida', {
      fields: result.error.issues.map((issue) => ({ path: issue.path.join('.'), message: issue.message })),
    });
  return result.data;
}

module.exports = {
  parseArticle: (body) => parse(article, body),
  parseFilter: (query) => parse(filter, query ?? {}),
};
