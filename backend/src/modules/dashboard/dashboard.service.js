const policies = require('../insurance-policies/policy.service');
const documents = require('../document-management/document.service');
const library = require('../document-management/document-library.service');
const claims = require('../claims-tracking/claims.service');
const finance = require('../insurance-finance/finance.service');
const { ownerScope } = require('../../shared/access/access-context');
const { addPersonalMedical } = require('./medical-spend');

async function getInsuredDashboard(ctx, now = new Date()) {
  ownerScope(ctx);
  const [ownPolicies, ownDocuments, ownClaims, financialSummary, libraryTotal, claimsOverview, personalMedical] =
    await Promise.all([
      policies.list(ctx),
      documents.list(ctx),
      claims.list(ctx),
      finance.summary(ctx),
      library.count(ctx),
      claims.countByStatus(ctx),
      finance.dashboardMedicalExpenses(ctx),
    ]);
  const today = now.toISOString().slice(0, 10);
  const horizon = new Date(now);
  horizon.setUTCDate(horizon.getUTCDate() + 30);
  const horizonDate = horizon.toISOString().slice(0, 10);
  const activePolicies = ownPolicies.filter((policy) => {
    const end = policy.renewalDate ?? policy.endDate;
    return policy.currentVersion?.status === 'active' && (!end || end >= today);
  });
  const upcomingRenewals = ownPolicies.flatMap((policy) => {
    const renewalDate = policy.renewalDate ?? policy.endDate;
    if (
      policy.currentVersion?.status !== 'active' ||
      (policy.endDate && policy.endDate < today) ||
      !renewalDate ||
      renewalDate < today ||
      renewalDate > horizonDate
    )
      return [];
    return [
      {
        id: policy.id,
        policyType: policy.policyType,
        insurerName: policy.insurerName,
        renewalDate,
        daysRemaining: Math.round(
          (Date.parse(`${renewalDate}T00:00:00Z`) - Date.parse(`${today}T00:00:00Z`)) / 86400000,
        ),
        status: 'active',
      },
    ];
  });
  const claimsByStatus = ownClaims.reduce((result, claim) => {
    result[claim.status] = (result[claim.status] ?? 0) + 1;
    return result;
  }, {});
  const upcomingDeadlines = ownClaims
    .filter((claim) => claim.nextDeadline && claim.nextDeadline >= today && claim.nextDeadline <= horizonDate)
    .map(({ id, title, status, nextDeadline, currency }) => ({ id, title, status, nextDeadline, currency }));
  const actionForClaim = ({ id, title, status, nextDeadline }) => ({ id, title, status, nextDeadline });
  return {
    generatedAt: now.toISOString(),
    policies: {
      total: ownPolicies.length,
      active: activePolicies.length,
      pendingAnalysis: ownPolicies.filter((policy) => ['pending_review', 'needs_review'].includes(policy.status))
        .length,
      upcomingRenewals,
      // Lista compacta del inicio: el número ya llega enmascarado desde pólizas.
      activeList: activePolicies.map((policy) => ({
        id: policy.id,
        policyType: policy.policyType,
        insurerName: policy.insurerName,
        productName: policy.productName,
        policyNumberMasked: policy.policyNumberMasked,
        startDate: policy.startDate,
        endDate: policy.endDate,
        renewalDate: policy.renewalDate,
      })),
      missingRenewalDate: activePolicies.filter((policy) => !(policy.renewalDate ?? policy.endDate)).length,
    },
    documents: { total: ownDocuments.length },
    // Solo «Mis documentos» (sin pólizas) y conteo de trámites sin el tope de los listados.
    // El PDF de cada póliza propia es un documento guardado más, aunque no viva en «Mis documentos».
    library: {
      total: libraryTotal,
      policyDocuments: ownPolicies.filter((policy) => policy.currentVersion?.document).length,
    },
    claimsOverview,
    claims: {
      total: ownClaims.length,
      byStatus: claimsByStatus,
      // El listado ya llega del más reciente al más antiguo.
      recent: ownClaims.slice(0, 5).map((claim) => ({
        id: claim.id,
        careLabel: claim.careLabel,
        status: claim.status,
        trackingNumber: claim.trackingNumber,
        eventDate: claim.eventDate,
        amountRequested: claim.amountRequested,
        amountReceived: claim.amountReceived,
        currency: claim.currency,
      })),
      upcomingDeadlines,
      pendingRequirements: ownClaims.flatMap((claim) =>
        (claim.requirements ?? [])
          .filter((requirement) => !requirement.fulfilled && claim.status !== 'closed')
          .map((requirement) => ({
            claimId: claim.id,
            claimTitle: claim.title,
            claimStatus: claim.status,
            requirementId: requirement.id,
            title: requirement.title,
          })),
      ),
      activeFollowUps: ownClaims
        .filter((claim) => !['closed', 'rejected', 'paid'].includes(claim.status))
        .map(actionForClaim),
      informationRequired: ownClaims.filter((claim) => claim.status === 'information_required').map(actionForClaim),
      receiptsToConfirm: ownClaims
        .filter(
          (claim) =>
            ['approved', 'partially_approved', 'partially_paid'].includes(claim.status) &&
            Number(claim.amountReceived) < Number(claim.amountApproved ?? 0),
        )
        .map(({ id, title, status, amountApproved, amountReceived, currency }) => ({
          id,
          title,
          status,
          amountApproved,
          amountReceived,
          currency,
        })),
    },
    // Gasto médico de los trámites más el que la persona anota en «Mis finanzas» (medical-spend.js).
    finance: addPersonalMedical(financialSummary, personalMedical),
    quickLinks: [
      { label: 'Mis pólizas', href: '/asegurado/polizas' },
      { label: 'Mis beneficios', href: '/asegurado/beneficios' },
      { label: 'Estimar costos', href: '/asegurado/estimar-costos' },
      { label: 'Preanálisis', href: '/asegurado/preanalisis' },
      { label: 'Reembolsos', href: '/asegurado/reembolsos' },
      { label: 'Mis finanzas', href: '/asegurado/finanzas' },
      { label: 'SeguroChat', href: '/asegurado/copilot' },
      { label: 'Asistencias', href: '/asegurado/asistencia' },
    ],
    ai: { automaticRequests: false },
  };
}

module.exports = { getInsuredDashboard };
