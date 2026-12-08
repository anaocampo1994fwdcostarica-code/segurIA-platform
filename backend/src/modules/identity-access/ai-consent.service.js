// Consentimiento específico de procesamiento con IA (arquitectura §10.3, ADR 0022).
// Historial append-only en user_consents; el cliente nunca elige usuario ni versión.
// El texto vigente es sintético y no tiene validez jurídica.
const audit = require('../platform-administration/audit.service');
const { sequelize, LegalDocument, LegalDocumentVersion, User, UserConsent } = require('../../database/models');
const AppError = require('../../shared/errors/AppError');
const { ownerScope } = require('../../shared/access/access-context');
const env = require('../../config/env');

const SYNTHETIC_ACCOUNT = /@(?:[a-z0-9-]+\.)*example\.test$/i;

const PURPOSE = 'ai_processing';

async function currentDocument(transaction, now = new Date()) {
  const versions = await LegalDocumentVersion.findAll({
    where: { status: 'published' },
    include: [
      {
        model: LegalDocument,
        as: 'document',
        required: true,
        where: { documentType: PURPOSE, status: 'published' },
      },
    ],
    order: [['effectiveFrom', 'DESC']],
    transaction,
  });
  return versions.find((v) => v.effectiveFrom <= now && (!v.effectiveTo || v.effectiveTo > now)) ?? null;
}

async function latest(ctx, transaction) {
  return UserConsent.findOne({
    where: { ...ownerScope(ctx), purpose: PURPOSE },
    order: [
      ['grantedAt', 'DESC'],
      ['createdAt', 'DESC'],
    ],
    transaction,
  });
}

async function getStatus(ctx, transaction) {
  const [document, event] = [await currentDocument(transaction), await latest(ctx, transaction)];
  return {
    available: Boolean(document),
    // Una versión nueva del texto exige volver a otorgar.
    granted: Boolean(document && event?.decision === 'granted' && event.legalDocumentVersionId === document.id),
    document: document ? { version: document.version, content: document.content } : null,
    decidedAt: event?.grantedAt ?? null,
  };
}

/** Bloquea la fila del titular: serializa su consentimiento con lo que dependa de él. */
async function lockOwner(ctx, transaction) {
  await User.findOne({ where: ownerScope(ctx, 'id'), attributes: ['id'], lock: transaction.LOCK.UPDATE, transaction });
}

async function setDecision(ctx, decision, now = new Date()) {
  await sequelize.transaction(async (transaction) => {
    await lockOwner(ctx, transaction);
    const event = await latest(ctx, transaction);
    let versionId = event?.legalDocumentVersionId;
    if (decision === 'granted') {
      const document = await currentDocument(transaction, now);
      if (!document) throw new AppError(409, 'CONSENT_UNAVAILABLE', 'El consentimiento de IA no está disponible');
      versionId = document.id;
    } else if (event?.decision !== 'granted') {
      if (event) return;
      throw new AppError(409, 'CONSENT_NOT_GRANTED', 'No hay un consentimiento vigente que revocar');
    }
    if (event?.decision === decision && event.legalDocumentVersionId === versionId) return;
    await UserConsent.create(
      { userId: ctx.userId, legalDocumentVersionId: versionId, purpose: PURPOSE, decision, grantedAt: now },
      { transaction },
    );
    // ADR 0032: la revocación elimina la memoria derivada, en la misma transacción.
    if (decision !== 'granted')
      await require('../insurance-intelligence/agent-memory.service').forget(ctx.userId, transaction);
    await audit.record({ action: 'privacy.consent_changed', detailCode: decision }, { transaction });
  });
  return getStatus(ctx);
}

/** ADR 0030: en demo solo las cuentas sintéticas pueden enviar contenido a la IA. */
async function assertSyntheticAccountInDemo(ctx) {
  if (env.APP_ENV !== 'demo') return;
  const user = await User.findOne({ where: ownerScope(ctx, 'id'), attributes: ['email'] });
  if (!SYNTHETIC_ACCOUNT.test(user?.email ?? ''))
    throw new AppError(403, 'AI_DEMO_SYNTHETIC_ONLY', 'En la demostración la IA solo admite cuentas sintéticas');
}

async function assertGranted(ctx) {
  await assertSyntheticAccountInDemo(ctx);
  if (!(await getStatus(ctx)).granted)
    throw new AppError(403, 'AI_CONSENT_REQUIRED', 'Debe autorizar el procesamiento con IA antes de continuar');
}

module.exports = { PURPOSE, assertGranted, getStatus, lockOwner, setDecision };
