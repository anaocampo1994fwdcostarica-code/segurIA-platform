const policies = require('../insurance-policies/policy.service');
const documents = require('../document-management/document.service');
const claims = require('../claims-tracking/claims.service');
const finance = require('../insurance-finance/finance.service');
const notifications = require('../notifications/transactional.service');
const { ownerScope } = require('../../shared/access/access-context');

async function getInsuredDashboard(ctx, now = new Date()) {
  ownerScope(ctx);
  const [ownPolicies, ownDocuments, ownClaims, financialSummary, unread] = await Promise.all([
    policies.list(ctx),
    documents.list(ctx),
    claims.list(ctx),
    finance.summary(ctx),
    notifications.listUnread(ctx),
  ]);
  const today = now.toISOString().slice(0, 10);
  const horizon = new Date(now);
  horizon.setDate(horizon.getDate() + 30);
  const horizonDate = horizon.toISOString().slice(0, 10);
  const activePolicies = ownPolicies.filter((policy) => policy.currentVersion?.status === 'active');
  const upcomingRenewals = ownPolicies
    .filter((policy) => policy.renewalDate && policy.renewalDate >= today && policy.renewalDate <= horizonDate)
    .map(({ id, policyType, insurerName, renewalDate }) => ({ id, policyType, insurerName, renewalDate }));
  const claimsByStatus = ownClaims.reduce((result, claim) => {
    result[claim.status] = (result[claim.status] ?? 0) + 1;
    return result;
  }, {});
  const upcomingDeadlines = ownClaims
    .filter((claim) => claim.nextDeadline && claim.nextDeadline >= today && claim.nextDeadline <= horizonDate)
    .map(({ id, title, status, nextDeadline, currency }) => ({ id, title, status, nextDeadline, currency }));
  return {
    generatedAt: now.toISOString(),
    policies: {
      total: ownPolicies.length,
      active: activePolicies.length,
      pendingAnalysis: ownPolicies.filter((policy) => ['pending_review', 'needs_review'].includes(policy.status))
        .length,
      upcomingRenewals,
    },
    documents: { total: ownDocuments.length },
    claims: { total: ownClaims.length, byStatus: claimsByStatus, upcomingDeadlines },
    finance: financialSummary,
    notifications: { available: true, items: unread, reason: '' },
    quickLinks: [
      { label: 'Mis pólizas', href: '/asegurado/polizas' },
      { label: 'Reembolsos e indemnizaciones', href: '/asegurado/reembolsos' },
      { label: 'SegurIA Finance', href: '/asegurado/finanzas' },
      { label: 'SegurIA Copilot', href: '/asegurado/copilot' },
      { label: 'SegurIA Asistencia', href: '/asegurado/asistencia' },
    ],
    ai: { automaticRequests: false },
  };
}

module.exports = { getInsuredDashboard };
