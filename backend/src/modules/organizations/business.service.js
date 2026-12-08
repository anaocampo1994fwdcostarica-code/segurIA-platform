const { QueryTypes } = require('sequelize');
const { sequelize } = require('../../database/models');
const organizations = require('./organization.service');
const products = require('../insurance-policies/policy.service');
const assistance = require('../assistance/assistance.service');
const knowledge = require('../knowledge/knowledge.service');
const { organizationScope, AGGREGATE_MIN_COHORT } = require('../../shared/access/access-context');

async function getBusinessDashboard(ctx) {
  const { organizationId } = organizationScope(ctx);
  const [organization, insuranceProducts, providerDirectory, articles, groups] = await Promise.all([
    organizations.getActiveOrganization(organizationId),
    products.listProducts(ctx),
    assistance.listManaged(ctx),
    knowledge.listManaged(ctx),
    sequelize.query(
      `SELECT count(DISTINCT owner_user_id)::int AS insured_count, count(*)::int AS policy_count
       FROM policies WHERE insurer_organization_id = :organizationId`,
      { replacements: { organizationId }, type: QueryTypes.SELECT },
    ),
  ]);
  const aggregate = groups[0];
  const publishable = aggregate.insured_count >= AGGREGATE_MIN_COHORT;
  return {
    organization,
    products: {
      total: insuranceProducts.length,
      active: insuranceProducts.filter((item) => item.isActive).length,
      items: insuranceProducts,
    },
    providers: {
      total: providerDirectory.length,
      active: providerDirectory.filter((item) => item.status === 'active').length,
      items: providerDirectory,
    },
    knowledge: { total: articles.length, published: articles.filter((item) => item.status === 'published').length },
    statistics: publishable
      ? {
          available: true,
          minimumCohort: AGGREGATE_MIN_COHORT,
          insuredCount: aggregate.insured_count,
          policyCount: aggregate.policy_count,
        }
      : {
          available: false,
          minimumCohort: AGGREGATE_MIN_COHORT,
          reason: 'El grupo aún no alcanza el mínimo para publicar estadísticas agregadas.',
        },
    privacy:
      'No se exponen pólizas individuales, documentos personales, conversaciones, reclamaciones ni datos médicos o financieros de asegurados.',
  };
}

module.exports = { getBusinessDashboard };
