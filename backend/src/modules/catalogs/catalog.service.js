// Catálogos persistentes. La administración depende del rol: platform_admin solo toca los globales
// y el gestor solo los de su organización (tomada de la sesión). No hay borrado: se desactiva.
// No depende de pólizas para que insurance-policies pueda validar categorías sin ciclos; la
// visibilidad por vinculación del asegurado vive en catalog-access.service.
const { Op, UniqueConstraintError } = require('sequelize');
const { sequelize, CatalogItem } = require('../../database/models');
const AppError = require('../../shared/errors/AppError');
const audit = require('../platform-administration/audit.service');
const organizations = require('../organizations/organization.service');
const { GLOBAL_ONLY, PARENT_CATALOG, PUBLIC_CATALOGS } = require('./catalog.schema');

const notFound = () => new AppError(404, 'NOT_FOUND', 'Recurso no encontrado');
const invalid = () => new AppError(400, 'INVALID_CATALOG_INPUT', 'Revise los datos del catálogo');
const ORDER = [
  ['sortOrder', 'ASC'],
  ['label', 'ASC'],
];
const MAX_ITEMS = 1000;

const source = (row) =>
  row.sourceName ? { name: row.sourceName, url: row.sourceUrl, updatedAt: row.sourceUpdatedAt } : null;

const serialize = (row) => ({
  id: row.id,
  catalogCode: row.catalogCode,
  scope: row.organizationId ? 'organization' : 'global',
  parentId: row.parentId,
  code: row.code,
  label: row.label,
  value: row.value,
  sortOrder: row.sortOrder,
  isActive: row.isActive,
  source: source(row),
});

/** Alcance de administración (`null` = global). Cualquier otro rol no administra catálogos. */
async function managedOrganization(ctx) {
  if (ctx?.role === 'platform_admin') return null;
  if (ctx?.role !== 'insurer_manager' || !ctx.organizationId) throw notFound();
  if (!(await organizations.getActiveOrganization(ctx.organizationId))) throw notFound();
  return ctx.organizationId;
}

async function listManaged(ctx, catalogCode) {
  const organizationId = await managedOrganization(ctx);
  const rows = await CatalogItem.findAll({ where: { catalogCode, organizationId }, order: ORDER, limit: MAX_ITEMS });
  return rows.map(serialize);
}

async function assertParent(catalogCode, organizationId, parentId) {
  const wrongParent = () => new AppError(400, 'INVALID_CATALOG_PARENT', 'El elemento superior no es válido');
  if (!parentId) {
    if (PARENT_CATALOG[catalogCode]) throw wrongParent();
    return;
  }
  const parent = await CatalogItem.findOne({ where: { id: parentId } });
  const coherent =
    parent &&
    parent.isActive &&
    parent.catalogCode === (PARENT_CATALOG[catalogCode] ?? catalogCode) &&
    (parent.organizationId === null || parent.organizationId === organizationId);
  if (!coherent) throw wrongParent();
}

const record = (action, ctx, row, transaction) =>
  audit.record(
    {
      action,
      resourceType: 'catalog_item',
      resourceId: row.id,
      organizationId: row.organizationId,
      detailCode: row.catalogCode,
      actorUserId: ctx.userId,
      actorRole: ctx.role,
    },
    { transaction },
  );

async function createItem(ctx, catalogCode, input) {
  const organizationId = await managedOrganization(ctx);
  if (organizationId && GLOBAL_ONLY.includes(catalogCode))
    throw new AppError(403, 'CATALOG_GLOBAL_ONLY', 'Este catálogo lo administra únicamente SegurIA');
  if (PUBLIC_CATALOGS.includes(catalogCode) && !input.value) throw invalid();
  await assertParent(catalogCode, organizationId, input.parentId);
  try {
    return await sequelize.transaction(async (transaction) => {
      const row = await CatalogItem.create(
        { ...input, catalogCode, organizationId, isActive: true, createdBy: ctx.userId },
        { transaction },
      );
      await record('catalog.item_created', ctx, row, transaction);
      return serialize(row);
    });
  } catch (error) {
    if (error instanceof UniqueConstraintError)
      throw new AppError(409, 'CATALOG_CODE_EXISTS', 'Ya existe un elemento con ese código en el catálogo');
    throw error;
  }
}

async function updateItem(ctx, catalogCode, itemId, changes) {
  const organizationId = await managedOrganization(ctx);
  if (PUBLIC_CATALOGS.includes(catalogCode) && 'value' in changes && !changes.value) throw invalid();
  return sequelize.transaction(async (transaction) => {
    // Un elemento global para el gestor, o de una organización para el administrador, no existe.
    const row = await CatalogItem.findOne({
      where: { id: itemId, catalogCode, organizationId },
      lock: transaction.LOCK.UPDATE,
      transaction,
    });
    if (!row) throw notFound();
    await row.update({ ...changes, updatedBy: ctx.userId }, { transaction });
    await record('catalog.item_updated', ctx, row, transaction);
    return serialize(row);
  });
}

/** Elementos activos globales y de las organizaciones indicadas (ya autorizadas por quien llama). */
async function listActive(catalogCode, organizationIds = [], { parentId } = {}) {
  const rows = await CatalogItem.findAll({
    where: {
      catalogCode,
      isActive: true,
      ...(parentId && { parentId }),
      [Op.or]: [
        { organizationId: null },
        ...(organizationIds.length ? [{ organizationId: { [Op.in]: organizationIds } }] : []),
      ],
    },
    order: ORDER,
    limit: MAX_ITEMS,
  });
  return rows.map(serialize);
}

/** Lectura sin sesión: solo los dos catálogos públicos, sin identificadores internos. */
async function listPublic(catalogCode) {
  if (!PUBLIC_CATALOGS.includes(catalogCode)) throw notFound();
  const rows = await CatalogItem.findAll({
    where: { catalogCode, organizationId: null, isActive: true },
    order: ORDER,
    limit: 100,
  });
  return rows.map((row) => ({ code: row.code, label: row.label, value: row.value, source: source(row) }));
}

/** El elemento debe estar activo y ser global o de la organización indicada. */
async function assertUsableItem(catalogCode, organizationId, itemId) {
  const row = await CatalogItem.findOne({
    where: { id: itemId, catalogCode, isActive: true, [Op.or]: [{ organizationId: null }, { organizationId }] },
    attributes: ['id', 'label'],
  });
  if (!row) throw new AppError(400, 'INVALID_CATALOG_ITEM', 'La categoría seleccionada no está disponible');
  return { id: row.id, label: row.label };
}

async function labelsFor(ids) {
  const wanted = [...new Set(ids.filter(Boolean))];
  if (!wanted.length) return new Map();
  const rows = await CatalogItem.findAll({ where: { id: wanted }, attributes: ['id', 'label'] });
  return new Map(rows.map((row) => [row.id, { id: row.id, label: row.label }]));
}

module.exports = { assertUsableItem, createItem, labelsFor, listActive, listManaged, listPublic, updateItem };
