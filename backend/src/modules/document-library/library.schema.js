const { z } = require('zod');
const { expedientManifest } = require('../claims-tracking/claims.service');

const UUID = z.string().uuid();
const ASSIGNABLE_CATEGORIES = ['factura', 'informe', 'receta', 'resultado', 'otro'];
const CATEGORIES = [...ASSIGNABLE_CATEGORIES, 'consolidado'];
const name = z.string().trim().min(1).max(120);

const listFilter = z
  .object({
    q: z.string().trim().max(80).optional(),
    category: z.enum(CATEGORIES).optional(),
    claimId: UUID.optional(),
    limit: z.coerce.number().int().min(1).max(200).default(200),
    offset: z.coerce.number().int().min(0).max(100000).default(0),
  })
  .strict();
// Campos multipart: llegan como texto; un valor vacío equivale a no enviarlo.
const emptyToUndefined = (value) => (value === '' ? undefined : value);
const uploadFields = z
  .object({
    displayName: z.preprocess(emptyToUndefined, name.optional()),
    docCategory: z.preprocess(emptyToUndefined, z.enum(ASSIGNABLE_CATEGORIES).optional()),
  })
  .strict();
const updateDocument = z
  .object({ displayName: name.nullable().optional(), docCategory: z.enum(ASSIGNABLE_CATEGORIES).nullable().optional() })
  .strict()
  .refine((value) => Object.keys(value).length > 0, { message: 'Indique al menos un cambio' });
const consolidate = z
  .object({
    generationKey: UUID,
    name: name.optional(),
    manifest: expedientManifest,
    replacesDocumentId: UUID.optional(),
  })
  .strict();
const associate = z.object({ claimId: UUID, documentTypeItemId: UUID.optional() }).strict();

function parse(schema, input) {
  const result = schema.safeParse(input);
  return result.success ? result.data : null;
}

module.exports = {
  ASSIGNABLE_CATEGORIES,
  CATEGORIES,
  associate,
  consolidate,
  listFilter,
  parse,
  updateDocument,
  uploadFields,
};
