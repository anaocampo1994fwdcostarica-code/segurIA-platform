const { z } = require('zod');

const CATALOG_CODES = Object.freeze([
  'product_category',
  'provider_category',
  'specialty',
  'service',
  'province',
  'canton',
  'district',
  'document_type',
  'procedure_type',
  'expense_category',
  'payment_method',
  'public_faq',
  'public_contact',
]);
const GLOBAL_ONLY = Object.freeze(['province', 'canton', 'district', 'payment_method', 'public_faq', 'public_contact']);
/** Únicos catálogos que se leen sin sesión; en ellos `value` es obligatorio. */
const PUBLIC_CATALOGS = Object.freeze(['public_faq', 'public_contact']);
/** Catálogos cuyo padre pertenece a otro catálogo y es obligatorio. */
const PARENT_CATALOG = Object.freeze({ canton: 'province', district: 'canton' });

const optionalText = (max) =>
  z
    .string()
    .trim()
    .max(max)
    .transform((value) => value || null)
    .nullable();

const fields = {
  label: z.string().trim().min(1).max(200),
  value: optionalText(2000),
  sortOrder: z.number().int().min(0).max(100000),
  sourceName: optionalText(160),
  sourceUrl: z
    .union([z.url({ protocol: /^https?$/ }).max(500), z.literal('')])
    .transform((value) => value || null)
    .nullable(),
  sourceUpdatedAt: z.iso.date().nullable(),
};

const createItem = z
  .object({
    code: z
      .string()
      .trim()
      .toLowerCase()
      .max(40)
      .regex(/^[a-z0-9][a-z0-9_.-]*$/),
    label: fields.label,
    value: fields.value.optional(),
    sortOrder: fields.sortOrder.default(0),
    parentId: z.uuid().nullable().optional(),
    sourceName: fields.sourceName.optional(),
    sourceUrl: fields.sourceUrl.optional(),
    sourceUpdatedAt: fields.sourceUpdatedAt.optional(),
  })
  .strict();

// Sin valores por defecto: un PATCH parcial no debe borrar nada. La identidad no es editable.
const updateItem = z
  .object({ ...fields, isActive: z.boolean() })
  .partial()
  .strict()
  .refine((value) => Object.keys(value).length > 0, { message: 'Indique al menos un cambio' });

const listFilter = z.object({ parentId: z.uuid().optional() }).strict();

module.exports = {
  CATALOG_CODES,
  GLOBAL_ONLY,
  PARENT_CATALOG,
  PUBLIC_CATALOGS,
  createItem,
  listFilter,
  updateItem,
};
