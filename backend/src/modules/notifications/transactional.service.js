// M12 (ADR 0011 y 0025): el backend selecciona, deduplica y envía. n8n solo dispara.
// Los textos son constantes por tipo: nunca incluyen nombres, números de póliza, montos,
// fechas, documentos ni datos de salud o finanzas.
const { Op, UniqueConstraintError, literal } = require('sequelize');
const env = require('../../config/env');
const { sequelize, Notification, NotificationPreference } = require('../../database/models');
const AppError = require('../../shared/errors/AppError');
const { ownerScope } = require('../../shared/access/access-context');
const recipients = require('../identity-access/notification-recipient.service');
const claims = require('../claims-tracking/claims.service');
const policies = require('../insurance-policies/policy.service');
const documents = require('../document-management/document.service');
const mailer = require('./notifications.service');

const TYPES = mailer.NOTIFICATION_TYPES;
const BATCH = 100;
const EMAIL_LIMIT = 20;
const RETRY_AFTER_MS = 5 * 60 * 1000;
// Por debajo de la ventana de idempotencia del proveedor (24 h): después no se reintenta.
const RETRY_WINDOW_MS = 23 * 60 * 60 * 1000;
const MAX_ATTEMPTS = 3;
const DAY_MS = 24 * 60 * 60 * 1000;

const costaRicaDate = (date) => new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Costa_Rica' }).format(date);

async function emailEnabled(userId, type) {
  const row = await NotificationPreference.findOne({ where: { userId, type } });
  return row?.emailEnabled === true;
}

async function notify({ userId, type, eventKey }) {
  const recipient = await recipients.getRecipient(userId);
  if (!recipient) return { created: 0, duplicates: 0 };
  const { title, body } = TYPES[type];
  const base = { userId, type, title, body };
  // El correo solo se programa junto al aviso nuevo: activar la preferencia después no
  // libera avisos atrasados.
  const withEmail = mailer.canEmail(recipient.email) && (await emailEnabled(userId, type));
  try {
    // Ambas filas o ninguna: un fallo intermedio no deja el correo perdido como «duplicado».
    await sequelize.transaction(async (transaction) => {
      await Notification.create({ ...base, channel: 'in_app', dedupeKey: `${eventKey}:in_app` }, { transaction });
      if (withEmail)
        await Notification.create({ ...base, channel: 'email', dedupeKey: `${eventKey}:email` }, { transaction });
    });
  } catch (error) {
    if (error instanceof UniqueConstraintError) return { created: 0, duplicates: 1 };
    throw error;
  }
  return { created: 1, duplicates: 0 };
}

async function deliverPending(type, now) {
  const totals = { sent: 0, failed: 0, skipped: 0 };
  if (env.EMAIL_PROVIDER === 'disabled') return totals;
  const rows = await Notification.findAll({
    where: {
      channel: 'email',
      type,
      sentAt: null,
      attempts: { [Op.lt]: MAX_ATTEMPTS },
      createdAt: { [Op.gt]: new Date(now.getTime() - RETRY_WINDOW_MS) },
      [Op.or]: [{ lastAttemptAt: null }, { lastAttemptAt: { [Op.lt]: new Date(now.getTime() - RETRY_AFTER_MS) } }],
    },
    order: [['createdAt', 'ASC']],
    limit: EMAIL_LIMIT,
  });
  for (const row of rows) {
    // Reserva atómica: dos ejecuciones simultáneas no envían el mismo aviso.
    const [claimed] = await Notification.update(
      { attempts: literal('attempts + 1'), lastAttemptAt: now },
      { where: { id: row.id, sentAt: null, attempts: row.attempts } },
    );
    if (!claimed) continue;
    const recipient = await recipients.getRecipient(row.userId);
    if (!recipient || !(await emailEnabled(row.userId, type))) {
      await Notification.update({ attempts: MAX_ATTEMPTS }, { where: { id: row.id } });
      totals.skipped += 1;
      continue;
    }
    try {
      const result = await mailer.sendTransactionalEmail({ to: recipient.email, type, notificationId: row.id });
      if (!result.accepted) {
        totals.skipped += 1;
        continue;
      }
      await Notification.update({ sentAt: now }, { where: { id: row.id } });
      totals.sent += 1;
    } catch {
      // Sin detalle del proveedor: podría contener el destinatario.
      totals.failed += 1;
    }
  }
  return totals;
}

async function dispatch({ type, select, toEvent, now }) {
  const totals = { selected: 0, created: 0, duplicates: 0 };
  let afterId = null;
  for (;;) {
    const items = await select({ afterId, limit: BATCH });
    for (const item of items) {
      const result = await notify({ type, ...toEvent(item) });
      totals.created += result.created;
      totals.duplicates += result.duplicates;
    }
    totals.selected += items.length;
    if (items.length < BATCH) break;
    afterId = items[items.length - 1].id;
  }
  return { ...totals, emails: await deliverPending(type, now), emailMode: env.EMAIL_PROVIDER };
}

const dispatchProcessing = (now = new Date()) =>
  dispatch({
    type: 'policy_processed',
    now,
    select: (page) => documents.listFinishedReadingJobs({ since: new Date(now.getTime() - 2 * DAY_MS), ...page }),
    toEvent: (job) => ({ userId: job.userId, eventKey: `processing:${job.id}:${job.finishedAt.getTime()}` }),
  });

const dispatchClaimDeadlines = (now = new Date()) =>
  dispatch({
    type: 'claim_deadline',
    now,
    select: (page) =>
      claims.listUpcomingDeadlines({
        from: costaRicaDate(now),
        to: costaRicaDate(new Date(now.getTime() + 7 * DAY_MS)),
        ...page,
      }),
    toEvent: (claim) => ({ userId: claim.userId, eventKey: `claim:${claim.id}:${claim.date}` }),
  });

const dispatchRenewals = (now = new Date()) =>
  dispatch({
    type: 'policy_renewal',
    now,
    select: (page) =>
      policies.listUpcomingRenewals({
        from: costaRicaDate(now),
        to: costaRicaDate(new Date(now.getTime() + 30 * DAY_MS)),
        ...page,
      }),
    toEvent: (policy) => ({ userId: policy.userId, eventKey: `renewal:${policy.id}:${policy.date}` }),
  });

const serialize = (row) => ({
  id: row.id,
  type: row.type,
  title: row.title,
  body: row.body,
  readAt: row.readAt,
  createdAt: row.createdAt,
});

async function list(ctx) {
  const rows = await Notification.findAll({
    where: { ...ownerScope(ctx), channel: 'in_app' },
    order: [['createdAt', 'DESC']],
    limit: 50,
  });
  return rows.map(serialize);
}

// Resumen para el panel M01.
async function listUnread(ctx, limit = 5) {
  const rows = await Notification.findAll({
    where: { ...ownerScope(ctx), channel: 'in_app', readAt: null },
    order: [['createdAt', 'DESC']],
    limit,
  });
  return rows.map(serialize);
}

async function markRead(ctx, notificationId, now = new Date()) {
  const row = await Notification.findOne({
    where: { id: notificationId, ...ownerScope(ctx), channel: 'in_app' },
  });
  if (!row) throw new AppError(404, 'NOT_FOUND', 'Recurso no encontrado');
  if (!row.readAt) await row.update({ readAt: now });
  return serialize(row);
}

async function markAllRead(ctx, now = new Date()) {
  const [updated] = await Notification.update(
    { readAt: now },
    { where: { ...ownerScope(ctx), channel: 'in_app', readAt: null } },
  );
  return { updated };
}

async function getPreferences(ctx) {
  const rows = await NotificationPreference.findAll({ where: ownerScope(ctx) });
  return Object.keys(TYPES).map((type) => ({
    type,
    emailEnabled: rows.find((row) => row.type === type)?.emailEnabled ?? false,
  }));
}

async function setPreference(ctx, { type, emailEnabled: enabled }) {
  const { userId } = ownerScope(ctx);
  await NotificationPreference.upsert({ userId, type, emailEnabled: enabled }, { conflictFields: ['user_id', 'type'] });
  return getPreferences(ctx);
}

// Exportación completa (M13): todos los avisos propios, incluidos los envíos de correo.
async function exportOwn(ctx) {
  const [rows, preferences] = await Promise.all([
    Notification.findAll({ where: ownerScope(ctx), order: [['createdAt', 'ASC']] }),
    getPreferences(ctx),
  ]);
  return {
    items: rows.map((row) => ({ ...serialize(row), channel: row.channel, sentAt: row.sentAt })),
    preferences,
  };
}

module.exports = {
  dispatchClaimDeadlines,
  dispatchProcessing,
  dispatchRenewals,
  exportOwn,
  getPreferences,
  list,
  listUnread,
  markAllRead,
  markRead,
  notify,
  setPreference,
};
