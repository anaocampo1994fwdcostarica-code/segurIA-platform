const { QueryTypes } = require('sequelize');
const { sequelize } = require('../../database/models');
const env = require('../../config/env');
const organizations = require('../organizations/organization.service');
const access = require('../identity-access/access-assignment.service');
const privacy = require('../identity-access/privacy.service');
const automation = require('../notifications/automation-runs.service');

async function getSystemOverview(ctx) {
  const [userCounts, organizationsByStatus, privacyRequestsByStatus, readiness, budgetRows, attempts, n8n] =
    await Promise.all([
      access.getPlatformAccountCounts(),
      organizations.getOrganizationStatusCounts(),
      privacy.getAdminRequestStatusCounts(ctx),
      sequelize.query('SELECT 1 AS available', { type: QueryTypes.SELECT }),
      sequelize.query('SELECT committed_nano::text AS committed FROM ai_budget WHERE id = 1', {
        type: QueryTypes.SELECT,
      }),
      sequelize.query(
        'SELECT count(*)::int AS total, coalesce(sum(charged_nano), 0)::text AS charged FROM ai_provider_attempts',
        { type: QueryTypes.SELECT },
      ),
      automation.getStatus(),
    ]);
  const committed = BigInt(budgetRows[0]?.committed ?? '0');
  return {
    users: userCounts,
    organizations: { byStatus: organizationsByStatus },
    privacyRequests: { byStatus: privacyRequestsByStatus },
    services: {
      database: readiness.length ? 'available' : 'unavailable',
      email: env.EMAIL_PROVIDER === 'resend' ? 'configured' : env.EMAIL_PROVIDER,
      n8n,
      aiProvider: env.LLM_PROVIDER,
    },
    aiConsumption: {
      budgetLimitUsd: env.AI_BUDGET_USD,
      committedUsd: `${committed / 1_000_000_000n}.${String(committed % 1_000_000_000n).padStart(9, '0')}`,
      attempts: Number(attempts[0]?.total ?? 0),
    },
    security: [
      'Las cuentas de plataforma no se asignan desde el API público.',
      'Las pólizas y recursos privados se restringen al titular.',
      'Los gestores se limitan a su organización activa.',
    ],
    audit: { available: false, reason: 'No existe un registro de auditoría técnica consultable en esta versión.' },
    privacy:
      'Este resumen no incluye credenciales, tokens, documentos privados, conversaciones ni información médica o financiera individual.',
  };
}

module.exports = { getSystemOverview };
