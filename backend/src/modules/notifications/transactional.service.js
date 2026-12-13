// M12 (ADR 0011 y 0025): el backend selecciona, deduplica y envía. n8n solo dispara.
// Los textos son constantes por tipo: nunca incluyen nombres, números de póliza, montos,
// fechas, documentos ni datos de salud o finanzas.
const { Op, UniqueConstraintError, col, fn, literal } = require('sequelize');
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
// n8n corta la petición a los 60 s: contado desde que empieza, no se inicia un envío que ya no
// quepa antes de ese corte.
const EMAIL_BUDGET_MS = 40 * 1000;
const REQUEST_BUDGET_MS = 55 * 1000;
// Resultados finales informados por el proveedor: la respuesta de la API nunca los sustituye.
const PROVIDER_FINAL_CODES = ['provider_bounced', 'provider_failed', 'provider_suppressed'];
// Espera creciente para que los tres intentos no se agoten en minutos.
const FIRST_RETRY_MS = 5 * 60 * 1000;
const NEXT_RETRY_MS = 2 * 60 * 60 * 1000;
// Estados que todavía admiten un envío o un resultado de la API.
const OPEN_DELIVERY = ['pending', 'failed'];
// Por debajo de la ventana de idempotencia del proveedor (24 h): después no se reintenta.
const RETRY_WINDOW_MS = 23 * 60 * 60 * 1000;
const MAX_ATTEMPTS = 3;
const DAY_MS = 24 * 60 * 60 * 1000;

const costaRicaDate = (date) => new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Costa_Rica' }).format(date);

async function emailEnabled(userId, type) {
  const row = await NotificationPreference.findOne({ where: { userId, type } });
  return row?.emailEnabled === true;
}

async function notify({ userId, type, eventKey, text = TYPES[type], inAppOnly = false }) {
  const recipient = await recipients.getRecipient(userId);
  if (!recipient) return { created: 0, duplicates: 0 };
  const { title, body } = text;
  const base = { userId, type, title, body };
  // El correo solo se programa junto al aviso nuevo: activar la preferencia después no
  // libera avisos atrasados. Con el proveedor apagado se deja constancia y nunca se envía.
  const disabled = env.EMAIL_PROVIDER === 'disabled';
  const withEmail = !inAppOnly && (disabled || mailer.canEmail(recipient.email)) && (await emailEnabled(userId, type));
  const delivery = disabled
    ? { deliveryStatus: 'disabled', deliveryErrorCode: 'provider_disabled' }
    : { deliveryStatus: 'pending' };
  try {
    // Ambas filas o ninguna: un fallo intermedio no deja el correo perdido como «duplicado».
    await sequelize.transaction(async (transaction) => {
      await Notification.create({ ...base, channel: 'in_app', dedupeKey: `${eventKey}:in_app` }, { transaction });
      if (withEmail)
        await Notification.create(
          { ...base, ...delivery, channel: 'email', dedupeKey: `${eventKey}:email`, deliveryUpdatedAt: new Date() },
          { transaction },
        );
    });
  } catch (error) {
    if (error instanceof UniqueConstraintError) return { created: 0, duplicates: 1 };
    // RF-17: la cuenta entró en baja entre la selección y el aviso; no se interrumpe el lote.
    if (error?.original?.code === 'SG001') return { created: 0, duplicates: 0 };
    throw error;
  }
  return { created: 1, duplicates: 0 };
}

// El resultado de la API nunca pisa un estado posterior informado por el proveedor.
const setDelivery = (id, values, now) =>
  Notification.update(
    { ...values, deliveryUpdatedAt: now },
    {
      where: {
        id,
        deliveryStatus: { [Op.in]: OPEN_DELIVERY },
        // Un rebote puede llegar antes de que se guarde la respuesta de la API.
        [Op.or]: [{ deliveryErrorCode: null }, { deliveryErrorCode: { [Op.notIn]: PROVIDER_FINAL_CODES } }],
      },
    },
  );

async function sendOne(row, now) {
  const recipient = await recipients.getRecipient(row.userId);
  const enabled = recipient && (await emailEnabled(row.userId, row.type));
  if (!enabled) {
    const deliveryErrorCode = recipient ? 'preference_off' : 'recipient_not_eligible';
    await setDelivery(row.id, { attempts: MAX_ATTEMPTS, deliveryStatus: 'disabled', deliveryErrorCode }, now);
    return 'skipped';
  }
  let result;
  try {
    result = await mailer.sendTransactionalEmail({ to: recipient.email, type: row.type, notificationId: row.id });
  } catch (error) {
    // Sin detalle del proveedor: podría contener el destinatario. Solo un código técnico.
    const values = { deliveryStatus: 'failed', deliveryErrorCode: error.deliveryCode ?? 'provider_error' };
    if (error.recoverable === false) values.attempts = MAX_ATTEMPTS;
    await setDelivery(row.id, values, now);
    return 'failed';
  }
  if (!result.accepted) {
    const deliveryErrorCode = result.disabled ? 'provider_disabled' : 'recipient_not_allowed';
    await setDelivery(row.id, { attempts: MAX_ATTEMPTS, deliveryStatus: 'disabled', deliveryErrorCode }, now);
    return 'skipped';
  }
  await Notification.update({ sentAt: now }, { where: { id: row.id } });
  // «Aceptado» solo significa que la API recibió el mensaje, no que se entregó.
  await setDelivery(
    row.id,
    {
      deliveryStatus: result.simulated ? 'simulated' : 'accepted',
      deliveryErrorCode: null,
      ...(result.providerMessageId && { providerMessageId: result.providerMessageId }),
    },
    now,
  );
  return 'sent';
}

async function deliverPending(types, now, startedAt) {
  const totals = { sent: 0, failed: 0, skipped: 0 };
  const windowStart = new Date(now.getTime() - RETRY_WINDOW_MS);
  await Notification.update(
    { deliveryStatus: 'failed', deliveryErrorCode: 'retry_window_expired', deliveryUpdatedAt: now },
    { where: { channel: 'email', deliveryStatus: 'pending', createdAt: { [Op.lte]: windowStart } } },
  );
  if (env.EMAIL_PROVIDER === 'disabled') return totals;
  const rows = await Notification.findAll({
    where: {
      channel: 'email',
      type: { [Op.in]: types },
      sentAt: null,
      deliveryStatus: { [Op.in]: OPEN_DELIVERY },
      attempts: { [Op.lt]: MAX_ATTEMPTS },
      createdAt: { [Op.gt]: windowStart },
      [Op.or]: [
        { lastAttemptAt: null },
        { attempts: { [Op.lt]: 2 }, lastAttemptAt: { [Op.lt]: new Date(now.getTime() - FIRST_RETRY_MS) } },
        { lastAttemptAt: { [Op.lt]: new Date(now.getTime() - NEXT_RETRY_MS) } },
      ],
    },
    order: [['createdAt', 'ASC']],
    limit: EMAIL_LIMIT,
  });
  const room = Math.min(EMAIL_BUDGET_MS, REQUEST_BUDGET_MS - env.EMAIL_REQUEST_TIMEOUT_MS);
  const deadline = startedAt + Math.max(room, 5000);
  for (const row of rows) {
    if (Date.now() >= deadline) break;
    // Reserva atómica: dos ejecuciones simultáneas no envían el mismo aviso.
    const [claimed] = await Notification.update(
      { attempts: literal('attempts + 1'), lastAttemptAt: now },
      { where: { id: row.id, sentAt: null, attempts: row.attempts } },
    );
    if (claimed) totals[await sendOne(row, now)] += 1;
  }
  return totals;
}

async function dispatch({ type, select, toEvent, now, retryTypes = [type], extra = [] }) {
  const startedAt = Date.now();
  const totals = { selected: 0, created: 0, duplicates: 0 };
  for (const source of [{ select, toEvent }, ...extra]) {
    let afterId = null;
    for (;;) {
      const items = await source.select({ afterId, limit: BATCH });
      for (const item of items) {
        const result = await notify({ type, ...source.toEvent(item) });
        totals.created += result.created;
        totals.duplicates += result.duplicates;
      }
      totals.selected += items.length;
      if (items.length < BATCH) break;
      afterId = items[items.length - 1].id;
    }
  }
  return { ...totals, emails: await deliverPending(retryTypes, now, startedAt), emailMode: env.EMAIL_PROVIDER };
}

const dispatchProcessing = (now = new Date()) =>
  dispatch({
    type: 'policy_processed',
    now,
    // Es el disparo frecuente: reintenta también los correos de los recordatorios diarios.
    retryTypes: Object.keys(TYPES),
    select: (page) => documents.listFinishedReadingJobs({ since: new Date(now.getTime() - 2 * DAY_MS), ...page }),
    toEvent: (job) => ({ userId: job.userId, eventKey: `processing:${job.id}:${job.finishedAt.getTime()}` }),
  });

// Un aviso por requisito pendiente y trámite; otro cada vez que vuelve a «información requerida»; y
// uno por estado con saldo aprobado sin pago registrado.
function toReminder({ id, userId, kind, status, since }) {
  const { key, title, body } = mailer.CLAIM_REMINDERS[kind];
  const suffix = { documents: '', information: `:${since}`, payment: `:${status}` }[kind];
  return { userId, eventKey: `${key}:${id}${suffix}`, text: { title, body }, inAppOnly: true };
}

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
    extra: [{ select: (page) => claims.listReminderCandidates(page), toEvent: toReminder }],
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

// Las filas antiguas de vencimiento y seguimiento guardan textos anteriores: se muestran con el
// texto neutro vigente. Los demás avisos conservan el guardado.
function displayText(row) {
  if (row.type === 'policy_renewal') return TYPES.policy_renewal;
  if (row.type === 'claim_deadline' && row.dedupeKey?.startsWith('claim:')) return TYPES.claim_deadline;
  return row;
}

const serialize = (row) => {
  const { title, body } = displayText(row);
  return { id: row.id, type: row.type, title, body, readAt: row.readAt, createdAt: row.createdAt };
};

const CLAIM_KINDS = ['claim', 'claim-docs', 'claim-info', 'claim-pay'];

/**
 * Destino de cada aviso, calculado al leer desde su clave de deduplicación. Solo se devuelve si el
 * registro existe y es del titular; en otro caso, null.
 */
async function resolveLinks(ctx, rows) {
  const targets = rows.map((row) => {
    const [kind, id] = String(row.dedupeKey ?? '').split(':');
    if (!UUID.test(id ?? '')) return null;
    return { kind: CLAIM_KINDS.includes(kind) ? 'claim' : kind, id };
  });
  const idsOf = (kind) => [...new Set(targets.filter((item) => item?.kind === kind).map((item) => item.id))];
  const [claimIds, policyIds, jobIds] = [idsOf('claim'), idsOf('renewal'), idsOf('processing')];
  const [ownClaims, ownPolicies, jobs] = await Promise.all([
    claimIds.length ? claims.listOwnExistingIds(ctx, claimIds) : [],
    policyIds.length ? policies.listOwnExistingIds(ctx, policyIds) : [],
    jobIds.length ? documents.listOwnReadingJobDocuments(ctx, jobIds) : [],
  ]);
  const versions = jobs.length
    ? await policies.listOwnVersionsByDocument(
        ctx,
        jobs.map((job) => job.documentId),
      )
    : [];
  return targets.map((target) => {
    if (target?.kind === 'claim')
      return ownClaims.includes(target.id) ? `/asegurado/reembolsos?reembolso=${target.id}` : null;
    if (target?.kind === 'renewal') return ownPolicies.includes(target.id) ? `/asegurado/polizas/${target.id}` : null;
    if (target?.kind !== 'processing') return null;
    const job = jobs.find((item) => item.id === target.id);
    const version = job && versions.find((item) => item.documentId === job.documentId);
    return version ? `/asegurado/polizas/${version.policyId}/analisis?versionId=${version.versionId}` : null;
  });
}

// RF-14 / HU-14: estado del correo gemelo de cada aviso. «accepted» (el proveedor recibió el
// mensaje) nunca se presenta como «delivered», que solo llega por un evento firmado del proveedor.
const NOT_SENT_REASONS = Object.freeze({
  provider_disabled: 'provider_disabled',
  preference_off: 'preference_off',
  recipient_not_eligible: 'not_eligible',
  recipient_not_allowed: 'not_eligible',
});
function describeDelivery(email) {
  if (!email) return { status: 'not_sent', reason: 'not_requested', updatedAt: null };
  const updatedAt = email.deliveryUpdatedAt ?? null;
  if (['pending', 'accepted', 'delivered', 'failed'].includes(email.deliveryStatus))
    return { status: email.deliveryStatus, reason: null, updatedAt };
  if (email.deliveryStatus === 'simulated') return { status: 'not_sent', reason: 'simulated', updatedAt };
  if (email.deliveryStatus === 'disabled')
    return { status: 'not_sent', reason: NOT_SENT_REASONS[email.deliveryErrorCode] ?? null, updatedAt };
  return { status: 'unknown', reason: null, updatedAt };
}

const twinKey = (row) => row.dedupeKey.replace(/:in_app$/, ':email');

/** Una sola consulta, siempre acotada al titular. */
async function withDelivery(ctx, rows) {
  const keys = rows.map(twinKey);
  const emails = keys.length
    ? await Notification.findAll({
        where: { ...ownerScope(ctx), channel: 'email', dedupeKey: keys },
        attributes: ['dedupeKey', 'deliveryStatus', 'deliveryErrorCode', 'deliveryUpdatedAt'],
      })
    : [];
  const byKey = new Map(emails.map((email) => [email.dedupeKey, email]));
  const links = await resolveLinks(ctx, rows);
  return rows.map((row, index) => ({
    ...serialize(row),
    href: links[index],
    emailDelivery: describeDelivery(byKey.get(twinKey(row))),
  }));
}

async function list(ctx) {
  const rows = await Notification.findAll({
    where: { ...ownerScope(ctx), channel: 'in_app' },
    order: [['createdAt', 'DESC']],
    limit: 50,
  });
  return withDelivery(ctx, rows);
}

// Resumen para el panel M01.
async function listUnread(ctx, limit = 5) {
  const rows = await Notification.findAll({
    where: { ...ownerScope(ctx), channel: 'in_app', readAt: null },
    order: [['createdAt', 'DESC']],
    limit,
  });
  const links = await resolveLinks(ctx, rows);
  return rows.map((row, index) => ({ ...serialize(row), href: links[index] }));
}

async function markRead(ctx, notificationId, now = new Date()) {
  const row = await Notification.findOne({
    where: { id: notificationId, ...ownerScope(ctx), channel: 'in_app' },
  });
  if (!row) throw new AppError(404, 'NOT_FOUND', 'Recurso no encontrado');
  if (!row.readAt) await row.update({ readAt: now });
  return (await withDelivery(ctx, [row]))[0];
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

// HU-28: evento firmado del proveedor. «Entregado» solo existe con esta evidencia.
const PROVIDER_EVENTS = Object.freeze({
  'email.delivered': { status: 'delivered', from: ['pending', 'accepted', 'failed'], code: null },
  'email.bounced': { status: 'failed', from: ['pending', 'accepted', 'failed'], code: 'provider_bounced' },
  'email.failed': { status: 'failed', from: ['pending', 'accepted', 'failed'], code: 'provider_failed' },
  'email.suppressed': { status: 'failed', from: ['pending', 'accepted', 'failed'], code: 'provider_suppressed' },
});
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const PROVIDER_ID = /^[A-Za-z0-9-]{1,64}$/;

async function recordProviderEvent({ type, providerMessageId, notificationId }, now = new Date()) {
  const event = Object.hasOwn(PROVIDER_EVENTS, type) ? PROVIDER_EVENTS[type] : null;
  // La etiqueta llega aunque el evento se adelante a guardar el identificador del proveedor.
  let target = null;
  if (UUID.test(notificationId ?? '')) target = { id: notificationId };
  else if (PROVIDER_ID.test(providerMessageId ?? '')) target = { providerMessageId };
  if (!event || !target) return { updated: 0 };
  const [updated] = await Notification.update(
    {
      deliveryStatus: event.status,
      deliveryErrorCode: event.code,
      deliveryUpdatedAt: now,
      ...(event.status === 'failed' && { attempts: MAX_ATTEMPTS }),
    },
    { where: { ...target, channel: 'email', deliveryStatus: { [Op.in]: event.from } } },
  );
  return { updated };
}

// Conteo agregado de los últimos 30 días para administración: sin usuarios ni destinatarios.
async function getDeliverySummary(now = new Date()) {
  const rows = await Notification.findAll({
    attributes: ['deliveryStatus', [fn('count', col('id')), 'total']],
    where: {
      channel: 'email',
      deliveryStatus: { [Op.ne]: null },
      createdAt: { [Op.gt]: new Date(now.getTime() - 30 * DAY_MS) },
    },
    group: ['deliveryStatus'],
    raw: true,
  });
  const summary = { pending: 0, accepted: 0, delivered: 0, failed: 0, disabled: 0, simulated: 0 };
  for (const row of rows) summary[row.deliveryStatus] = Number(row.total);
  return summary;
}

// Exportación completa (M13): todos los avisos propios, incluidos los envíos de correo.
async function exportOwn(ctx) {
  const [rows, preferences] = await Promise.all([
    Notification.findAll({ where: ownerScope(ctx), order: [['createdAt', 'ASC']] }),
    getPreferences(ctx),
  ]);
  return {
    items: rows.map((row) => ({
      ...serialize(row),
      channel: row.channel,
      sentAt: row.sentAt,
      deliveryStatus: row.deliveryStatus,
    })),
    preferences,
  };
}

module.exports = {
  dispatchClaimDeadlines,
  dispatchProcessing,
  dispatchRenewals,
  exportOwn,
  getDeliverySummary,
  getPreferences,
  list,
  listUnread,
  markAllRead,
  markRead,
  notify,
  recordProviderEvent,
  setPreference,
};

/** RF-17: borra avisos y preferencias del titular. */
async function eraseOwn(userId, transaction) {
  for (const sql of [
    'DELETE FROM notifications WHERE user_id = :userId',
    'DELETE FROM notification_preferences WHERE user_id = :userId',
  ]) {
    await sequelize.query(sql, { replacements: { userId }, transaction });
  }
}
module.exports.eraseOwn = eraseOwn;
