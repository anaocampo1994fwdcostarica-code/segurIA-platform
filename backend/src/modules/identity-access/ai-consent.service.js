// Consentimiento específico de procesamiento con IA (arquitectura §10.3, ADR 0022).
// Historial append-only en user_consents; el cliente nunca elige usuario ni versión.
// El texto vigente es sintético y no tiene validez jurídica.
const { QueryTypes } = require('sequelize');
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

// Generación de memoria del titular (ADR 0032): sube con cada borrado. Se consulta con SQL para
// que la columna no aparezca en las lecturas del usuario.
const generationSql = 'SELECT memory_generation AS generation FROM users WHERE id = :userId';

async function readGeneration(ctx, transaction, suffix = '') {
  const { userId } = ownerScope(ctx);
  const [row] = await sequelize.query(`${generationSql}${suffix}`, {
    replacements: { userId },
    type: QueryTypes.SELECT,
    transaction,
  });
  return row?.generation ?? null;
}

/** Bloquea la fila del titular: serializa su consentimiento y su memoria con las escrituras. */
const lockOwner = (ctx, transaction) => readGeneration(ctx, transaction, ' FOR UPDATE');

/** Generación vigente, sin bloqueo: se captura al iniciar una operación con IA. */
const memoryGeneration = (ctx) => readGeneration(ctx);

/** Invalida las escrituras de memoria de toda ejecución iniciada antes de este momento. */
async function bumpMemoryGeneration(userId, transaction) {
  await sequelize.query('UPDATE users SET memory_generation = memory_generation + 1 WHERE id = :userId', {
    replacements: { userId },
    transaction,
  });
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
    if (decision !== 'granted') {
      await require('../insurance-intelligence/agent-memory.service').forget(ctx.userId, transaction);
      // ADR 0034: los trabajos de agentes en cola del titular ya no pueden ejecutarse.
      await require('../insurance-intelligence/agent-orchestration.service').cancelForUser(ctx.userId, transaction);
    }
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

module.exports = {
  PURPOSE,
  assertGranted,
  bumpMemoryGeneration,
  getStatus,
  lockOwner,
  memoryGeneration,
  setDecision,
};
