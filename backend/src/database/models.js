// Registro central de modelos (ADR 0004).
// Los modelos viven en su módulo de dominio, pero se registran y asocian aquí
// para evitar dependencias circulares entre módulos.
const sequelize = require('./connection');

const modelDefinitions = [
  require('../modules/organizations/organization.model'),
  require('../modules/organizations/organization-membership.model'),
  require('../modules/catalogs/catalog-item.model'),
  require('../modules/identity-access/user.model'),
  require('../modules/identity-access/user-role.model'),
  require('../modules/identity-access/legal-document.model'),
  require('../modules/identity-access/legal-document-version.model'),
  require('../modules/identity-access/user-consent.model'),
  require('../modules/identity-access/email-verification-token.model'),
  require('../modules/identity-access/auth-session.model'),
  require('../modules/identity-access/refresh-token.model'),
  require('../modules/identity-access/password-reset-token.model'),
  require('../modules/identity-access/privacy-request.model'),
  require('../modules/document-management/document.model'),
  require('../modules/document-management/document-processing-job.model'),
  require('../modules/document-management/document-consolidation.model'),
  require('../modules/insurance-policies/insurance-product.model'),
  require('../modules/insurance-policies/product-terms-version.model'),
  require('../modules/insurance-policies/policy.model'),
  require('../modules/insurance-policies/policy-version.model'),
  require('../modules/insurance-policies/policy-contract-document.model'),
  require('../modules/insurance-policies/policy-benefit.model'),
  require('../modules/insurance-policies/benefit-usage.model'),
  require('../modules/insurance-policies/policy-contract-clause.model'),
  require('../modules/insurance-policies/extracted-clause.model'),
  require('../modules/claims-tracking/claim-tracking.model'),
  require('../modules/claims-tracking/claim-receipt.model'),
  require('../modules/claims-tracking/claim-tracking-step.model'),
  require('../modules/claims-tracking/claim-requirement.model'),
  require('../modules/claims-tracking/claim-requirement-evidence.model'),
  require('../modules/claims-tracking/claim-tracking-document.model'),
  require('../modules/claims-tracking/claim-expedient-version.model'),
  require('../modules/insurance-finance/personal-expense.model'),
  require('../modules/knowledge/knowledge-source.model'),
  require('../modules/knowledge/knowledge-article.model'),
  require('../modules/insurance-intelligence/ai-interaction.model'),
  require('../modules/insurance-intelligence/ai-citation.model'),
  require('../modules/insurance-intelligence/chat-conversation.model'),
  require('../modules/insurance-intelligence/chat-message.model'),
  require('../modules/insurance-intelligence/agent-run.model'),
  require('../modules/insurance-intelligence/agent-memory.model'),
  require('../modules/insurance-intelligence/agent-job.model'),
  require('../modules/insurance-intelligence/agent-result.model'),
  require('../modules/insurance-intelligence/agent-event.model'),
  require('../modules/assistance/assistance-provider.model'),
  require('../modules/assistance/assistance-contact.model'),
  require('../modules/notifications/notification.model'),
  require('../modules/notifications/notification-preference.model'),
  require('../modules/notifications/automation-run.model'),
  require('../modules/platform-administration/audit-log.model'),
  require('../modules/platform-administration/integration-log.model'),
];

const models = {};
for (const define of modelDefinitions) {
  const model = define(sequelize);
  models[model.name] = model;
}

for (const model of Object.values(models)) {
  if (typeof model.associate === 'function') model.associate(models);
}

module.exports = { sequelize, ...models };
