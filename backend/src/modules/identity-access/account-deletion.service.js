// RF-17 / HU-17 (ADR 0027): baja de la cuenta por su titular, en tres fases reanudables.
//   1. Transacción: reautenticado, la cuenta pasa a `pending_deletion` y se revoca todo acceso.
//   2. Sin transacción: se eliminan los archivos privados (si fallan, queda pendiente).
//   3. Transacción: se borran los datos privados y la cuenta se anonimiza.
// El aviso final sale después del commit. Se conservan, sin datos identificativos, los
// consentimientos, el registro de la solicitud, la auditoría y el contenido institucional.
const { randomUUID } = require('node:crypto');
const { Op } = require('sequelize');
const {
  sequelize,
  AuthSession,
  EmailVerificationToken,
  PasswordResetToken,
  PrivacyRequest,
  RefreshToken,
  User,
} = require('../../database/models');
const AppError = require('../../shared/errors/AppError');
const { guardDatabase } = require('../../shared/database/guard-database');
const audit = require('../platform-administration/audit.service');
const claims = require('../claims-tracking/claims.service');
const documents = require('../document-management/document.service');
const storage = require('../document-management/document-storage.service');
const finance = require('../insurance-finance/finance.service');
const agentMemory = require('../insurance-intelligence/agent-memory.service');
const agentOrchestration = require('../insurance-intelligence/agent-orchestration.service');
const conversations = require('../insurance-intelligence/chat.service');
const interactions = require('../insurance-intelligence/interaction.service');
const policies = require('../insurance-policies/policy.service');
const mailer = require('../notifications/notifications.service');
const transactional = require('../notifications/transactional.service');
const organizations = require('../organizations/organization.service');
const { unauthenticated } = require('./access-token.service');
const { comparePassword } = require('./password.service');

// Orden compatible con las claves foráneas: lo que referencia se borra antes que lo referenciado.
const ERASERS = [
  finance,
  agentOrchestration,
  agentMemory,
  claims,
  conversations,
  interactions,
  policies,
  documents,
  transactional,
  organizations,
];
const OPEN_REQUESTS = ['received', 'in_review'];

const reauthenticationFailed = () => new AppError(403, 'REAUTHENTICATION_FAILED', 'La contraseña no es correcta');

async function assertAnotherAdmin(userId, transaction) {
  // Serializa las bajas de administradores: dos simultáneas no pueden dejar la plataforma sin ninguno.
  await sequelize.query("SELECT pg_advisory_xact_lock(hashtext('seguria.platform_admin'))", { transaction });
  const others = await User.count({
    where: { role: 'platform_admin', status: 'active', id: { [Op.ne]: userId } },
    transaction,
  });
  if (others === 0) {
    throw new AppError(409, 'LAST_PLATFORM_ADMIN', 'No puede eliminarse la única cuenta administradora activa');
  }
}

/** Fase 1: cierra la cuenta al acceso. */
async function closeAccount(candidate) {
  return sequelize.transaction(async (transaction) => {
    if (candidate.role === 'platform_admin') await assertAnotherAdmin(candidate.id, transaction);
    const user = await User.findByPk(candidate.id, { transaction, lock: transaction.LOCK.UPDATE });
    // Otra petición se adelantó o la contraseña cambió desde la comparación.
    if (!user || user.status !== 'active' || user.passwordHash !== candidate.passwordHash) {
      throw unauthenticated('account-deletion');
    }
    // El registro de la solicitud se escribe ANTES de cerrar: después, la guarda lo impediría.
    const open = await PrivacyRequest.findOne({
      where: { userId: user.id, requestType: 'deletion', status: { [Op.in]: OPEN_REQUESTS } },
      transaction,
      lock: transaction.LOCK.UPDATE,
    });
    if (open) await open.update({ status: 'in_review' }, { transaction });
    else
      await PrivacyRequest.create({ userId: user.id, requestType: 'deletion', status: 'in_review' }, { transaction });
    await user.update({ status: 'pending_deletion' }, { transaction });
    const sessions = await AuthSession.findAll({ where: { userId: user.id }, attributes: ['id'], transaction });
    await RefreshToken.destroy({ where: { sessionId: sessions.map((s) => s.id) }, transaction });
    await AuthSession.destroy({ where: { userId: user.id }, transaction });
    await PasswordResetToken.destroy({ where: { userId: user.id }, transaction });
    await EmailVerificationToken.destroy({ where: { userId: user.id }, transaction });
    await audit.record(
      { action: 'account.deletion.requested', actorUserId: user.id, actorRole: user.role },
      { transaction },
    );
  });
}

/** Fase 3: borra lo privado y anonimiza. Devuelve null si otra ejecución ya la completó. */
async function eraseAndAnonymize(userId, now) {
  return sequelize.transaction(async (transaction) => {
    const user = await User.findByPk(userId, { transaction, lock: transaction.LOCK.UPDATE });
    if (!user || user.status !== 'pending_deletion') return null;
    for (const domain of ERASERS) await domain.eraseOwn(userId, transaction);
    const request = await PrivacyRequest.findOne({
      where: { userId, requestType: 'deletion', status: { [Op.in]: OPEN_REQUESTS } },
      transaction,
    });
    if (request) await request.update({ status: 'completed', resolvedAt: now }, { transaction });
    await PrivacyRequest.update(
      { status: 'cancelled', resolvedAt: now },
      { where: { userId, status: { [Op.in]: OPEN_REQUESTS } }, transaction },
    );
    const email = user.email;
    await user.update(
      {
        // Aleatorio: no se deriva del correo ni permite reconstruirlo.
        email: `deleted-${randomUUID()}@invalid.invalid`,
        fullName: 'Cuenta eliminada',
        passwordHash: '!',
        status: 'deleted',
        emailVerifiedAt: now,
      },
      { transaction },
    );
    await audit.record(
      { action: 'account.deletion.completed', actorUserId: userId, actorRole: user.role },
      { transaction },
    );
    return { email, role: user.role, deletionId: request?.id ?? userId };
  });
}

async function failed(userId, detailCode) {
  await audit.record({ action: 'account.deletion.failed', outcome: 'failure', actorUserId: userId, detailCode });
  return { status: 'pending' };
}

/** Fases 2 y 3. Idempotente: puede repetirse sobre cualquier cuenta en `pending_deletion`. */
async function completeDeletion(userId) {
  try {
    for (const key of await documents.listOwnStorageKeys(userId)) await storage.remove(key);
  } catch {
    return failed(userId, 'storage');
  }
  let erased;
  try {
    erased = await eraseAndAnonymize(userId, new Date()).catch((error) => {
      // Interbloqueo con una escritura en curso: un único reintento.
      if (error?.original?.code !== '40P01') throw error;
      return eraseAndAnonymize(userId, new Date());
    });
  } catch {
    return failed(userId, 'database');
  }
  if (!erased) return { status: 'completed', notice: 'not_sent' };
  const notice = await mailer.sendAccountDeletionNotice({ to: erased.email, deletionId: erased.deletionId });
  await audit.record({
    action: 'account.deletion.notice',
    outcome: notice === 'not_sent' ? 'failure' : 'success',
    actorUserId: userId,
    actorRole: erased.role,
    detailCode: notice,
  });
  return { status: 'completed', notice };
}

async function deleteOwnAccount({ userId, password }) {
  const candidate = await guardDatabase(() =>
    User.findByPk(userId, { attributes: ['id', 'role', 'status', 'passwordHash'] }),
  );
  if (!candidate || candidate.status !== 'active') throw unauthenticated('account-deletion');
  if (!(await comparePassword(password, candidate.passwordHash))) {
    await audit.record({ action: 'account.deletion.reauth_denied', outcome: 'denied' });
    throw reauthenticationFailed();
  }
  await guardDatabase(() => closeAccount(candidate));
  return completeDeletion(userId);
}

/** Al arrancar: termina las bajas que quedaron a medias (fallo de disco, base o reinicio). */
async function resumePendingDeletions() {
  const pending = await User.findAll({ where: { status: 'pending_deletion' }, attributes: ['id'] });
  const results = [];
  for (const { id } of pending) results.push(await completeDeletion(id));
  return results;
}

module.exports = { completeDeletion, deleteOwnAccount, resumePendingDeletions };
