const crypto = require('node:crypto');
const { LegalDocument, LegalDocumentVersion } = require('../../database/models');
const AppError = require('../../shared/errors/AppError');

const REGISTRATION_AUDIENCE = 'registration';
const DOCUMENT_RULES = Object.freeze({
  terms_and_conditions: { required: true, purpose: 'terms_and_conditions', decision: 'granted' },
  privacy_notice: { required: true, purpose: 'privacy_notice', decision: 'acknowledged' },
  specific_consent: { required: false, purpose: 'specific_consent' },
});

function contentHash(content) {
  return crypto.createHash('sha256').update(content, 'utf8').digest('hex');
}

function isApplicable(version, now) {
  return (
    version.status === 'published' &&
    version.document.status === 'published' &&
    version.document.audience === REGISTRATION_AUDIENCE &&
    version.effectiveFrom <= now &&
    (!version.effectiveTo || version.effectiveTo > now) &&
    contentHash(version.content) === version.contentHash
  );
}

async function findRegistrationVersions({ transaction, lock = false } = {}) {
  const options = {
    include: [{ model: LegalDocument, as: 'document', required: true }],
    order: [['effectiveFrom', 'ASC']],
    transaction,
  };
  if (lock) options.lock = transaction.LOCK.UPDATE;
  return LegalDocumentVersion.findAll(options);
}

function evaluateRegistrationVersions(versions, now = new Date()) {
  const grouped = new Map();
  for (const version of versions) {
    if (!Object.hasOwn(DOCUMENT_RULES, version.document.documentType)) continue;
    if (!grouped.has(version.document.documentType)) grouped.set(version.document.documentType, []);
    grouped.get(version.document.documentType).push(version);
  }
  const applicable = [];
  for (const [type, rule] of Object.entries(DOCUMENT_RULES)) {
    const candidates = (grouped.get(type) || []).filter((version) => isApplicable(version, now));
    if ((rule.required && candidates.length !== 1) || candidates.length > 1) {
      throw new AppError(503, 'LEGAL_DOCUMENTS_UNAVAILABLE', 'Los documentos legales de registro no están disponibles');
    }
    applicable.push(...candidates);
  }
  return applicable;
}

function serializeVersion(version) {
  const rule = DOCUMENT_RULES[version.document.documentType];
  return {
    id: version.id,
    documentType: version.document.documentType,
    slug: version.document.slug,
    version: version.version,
    content: version.content,
    contentHash: version.contentHash,
    effectiveFrom: version.effectiveFrom,
    effectiveTo: version.effectiveTo,
    required: rule.required,
    purpose: rule.purpose,
  };
}

async function getRegistrationDocuments() {
  return evaluateRegistrationVersions(await findRegistrationVersions()).map(serializeVersion);
}

function validateDecisions(decisions, versions) {
  const byId = new Map(versions.map((version) => [version.id, version]));
  const received = new Map();
  for (const decision of decisions) {
    const version = byId.get(decision.legalDocumentVersionId);
    if (!version || received.has(version.id)) {
      throw new AppError(400, 'INVALID_LEGAL_DECISIONS', 'Las decisiones legales no son válidas');
    }
    const rule = DOCUMENT_RULES[version.document.documentType];
    if (
      (rule.decision && decision.decision !== rule.decision) ||
      (!rule.decision && !['granted', 'declined'].includes(decision.decision))
    ) {
      throw new AppError(400, 'INVALID_LEGAL_DECISIONS', 'Las decisiones legales no son válidas');
    }
    received.set(version.id, decision);
  }
  for (const version of versions) {
    if (DOCUMENT_RULES[version.document.documentType].required && !received.has(version.id)) {
      throw new AppError(400, 'REQUIRED_LEGAL_DECISION_MISSING', 'Faltan decisiones legales obligatorias');
    }
  }
  return [...received.entries()].map(([id, decision]) => ({ version: byId.get(id), decision: decision.decision }));
}

module.exports = {
  DOCUMENT_RULES,
  evaluateRegistrationVersions,
  findRegistrationVersions,
  getRegistrationDocuments,
  serializeVersion,
  validateDecisions,
};
