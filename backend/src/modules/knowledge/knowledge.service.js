// M10 SegurIA Knowledge: fuentes verificadas, versiones y visibilidad (arquitectura §11.3).
const { randomUUID } = require('node:crypto');
const { Op, UniqueConstraintError } = require('sequelize');
const { sequelize, KnowledgeArticle, KnowledgeSource } = require('../../database/models');
const AppError = require('../../shared/errors/AppError');
const policies = require('../insurance-policies/policy.service');
const organizations = require('../organizations/organization.service');

const notFound = () => new AppError(404, 'NOT_FOUND', 'Recurso no encontrado');
const onConflict = (error) => {
  if (error instanceof UniqueConstraintError)
    throw new AppError(409, 'ARTICLE_VERSION_CONFLICT', 'Otra versión se registró al mismo tiempo; vuelva a intentar');
  throw error;
};
const include = [{ model: KnowledgeSource, as: 'source' }];

const serialize = (row) => ({
  id: row.id,
  seriesId: row.seriesId,
  versionNumber: row.versionNumber,
  title: row.title,
  content: row.content,
  articleType: row.articleType,
  visibility: row.visibility,
  policyType: row.policyType,
  status: row.status,
  verifiedAt: row.verifiedAt,
  source: row.source
    ? {
        name: row.source.name,
        publisher: row.source.publisher,
        referenceUrl: row.source.referenceUrl,
        verifiedAt: row.source.verifiedAt,
      }
    : null,
});

/** Filtro obligatorio de lectura para el asegurado: se aplica en el propio where. */
async function visibleScope(ctx) {
  if (ctx.role !== 'insured') throw notFound();
  const linked = await policies.listLinkedInsurers(ctx);
  return {
    status: 'published',
    [Op.or]: [
      { visibility: ['platform', 'organization_public'] },
      { visibility: 'organization_restricted', organizationId: linked },
    ],
  };
}

async function findVisible(ctx, extra = {}) {
  return KnowledgeArticle.findAll({
    where: { [Op.and]: [await visibleScope(ctx), extra] },
    include,
    order: [['title', 'ASC']],
    limit: 200,
  });
}

const byType = (policyType) => (policyType ? { policyType: { [Op.or]: [policyType, null] } } : {});

async function listVisible(ctx, { policyType } = {}) {
  return (await findVisible(ctx, byType(policyType))).map(serialize);
}

async function getVisible(ctx, id) {
  const [row] = await findVisible(ctx, { id });
  if (!row) throw notFound();
  return serialize(row);
}

/** Evidencia candidata para los agentes: visible, del ramo y no perteneciente a otra aseguradora. */
async function listForContext(ctx, { policyType, insurerOrganizationId }) {
  // El filtro va en la consulta: el límite de filas no debe llenarse con contenido ajeno.
  const rows = await findVisible(ctx, {
    ...byType(policyType),
    organizationId: { [Op.or]: [null, insurerOrganizationId] },
  });
  return rows.map(serialize);
}

/** Alcance de administración: gestor → su organización; admin → plataforma. */
async function manageScope(ctx) {
  if (ctx.role === 'platform_admin') return { organizationId: null };
  if (ctx.role === 'insurer_manager' && ctx.organizationId) {
    if (!(await organizations.getActiveOrganization(ctx.organizationId))) throw notFound();
    return { organizationId: ctx.organizationId };
  }
  throw notFound();
}

async function listManaged(ctx) {
  const rows = await KnowledgeArticle.findAll({
    where: await manageScope(ctx),
    include,
    order: [
      ['title', 'ASC'],
      ['versionNumber', 'DESC'],
    ],
    limit: 200,
  });
  return rows.map(serialize);
}

/** Crea un borrador; con seriesId propio crea la versión siguiente sin alterar las anteriores. */
async function createDraft(ctx, data) {
  const { organizationId } = await manageScope(ctx);
  if ((data.visibility === 'platform') !== (organizationId === null))
    throw new AppError(400, 'INVALID_VISIBILITY', 'La visibilidad no corresponde a su rol');
  return sequelize
    .transaction(async (transaction) => {
      let versionNumber = 1;
      if (data.seriesId) {
        const previous = await KnowledgeArticle.findOne({
          where: { seriesId: data.seriesId, organizationId },
          order: [['versionNumber', 'DESC']],
          lock: transaction.LOCK.UPDATE,
          transaction,
        });
        if (!previous) throw notFound();
        versionNumber = previous.versionNumber + 1;
      }
      const source = await KnowledgeSource.create(
        { ...data.source, organizationId, verifiedAt: new Date(), verifiedBy: ctx.userId },
        { transaction },
      );
      const row = await KnowledgeArticle.create(
        {
          seriesId: data.seriesId ?? randomUUID(),
          versionNumber,
          title: data.title,
          content: data.content,
          articleType: data.articleType,
          visibility: data.visibility,
          policyType: data.policyType,
          organizationId,
          sourceId: source.id,
          status: 'draft',
        },
        { transaction },
      );
      row.source = source;
      return serialize(row);
    })
    .catch(onConflict);
}

/** Publicar registra la verificación y archiva la versión publicada anterior de la serie. */
async function publish(ctx, id) {
  const scope = await manageScope(ctx);
  return sequelize
    .transaction(async (transaction) => {
      const row = await KnowledgeArticle.findOne({
        where: { id, ...scope },
        lock: transaction.LOCK.UPDATE,
        transaction,
      });
      if (!row) throw notFound();
      if (row.status !== 'draft')
        throw new AppError(409, 'INVALID_ARTICLE_TRANSITION', 'El artículo no es un borrador');
      await KnowledgeArticle.update(
        { status: 'archived' },
        { where: { seriesId: row.seriesId, status: 'published' }, transaction },
      );
      await row.update({ status: 'published', verifiedAt: new Date() }, { transaction });
      return serialize(row);
    })
    .catch(onConflict);
}

module.exports = { createDraft, getVisible, listForContext, listManaged, listVisible, publish };
