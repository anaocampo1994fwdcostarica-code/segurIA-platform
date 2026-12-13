process.env.AUTOMATION_HMAC_SECRET = require('node:crypto').randomBytes(32).toString('base64url');

// env está congelado: la prueba usa una copia para alternar el proveedor de correo.
jest.mock('../../src/config/env', () => ({ ...jest.requireActual('../../src/config/env') }));
jest.mock('../../src/database/models', () => ({
  Notification: { create: jest.fn(), findAll: jest.fn(), findOne: jest.fn(), update: jest.fn() },
  NotificationPreference: { findOne: jest.fn(), findAll: jest.fn(), upsert: jest.fn() },
  User: { findOne: jest.fn() },
  ClaimTracking: { findAll: jest.fn() },
  Policy: { findAll: jest.fn() },
  DocumentProcessingJob: { findAll: jest.fn() },
  Document: {},
  AutomationRun: { create: jest.fn(), findOne: jest.fn(), update: jest.fn(), destroy: jest.fn() },
  sequelize: { transaction: jest.fn() },
}));
jest.mock('../../src/modules/claims-tracking/claims.service', () => ({
  listUpcomingDeadlines: jest.fn(),
  listReminderCandidates: jest.fn(),
  listOwnExistingIds: jest.fn(),
}));
jest.mock('../../src/modules/insurance-policies/policy.service', () => ({
  listUpcomingRenewals: jest.fn(),
  listOwnExistingIds: jest.fn(),
  listOwnVersionsByDocument: jest.fn(),
}));
jest.mock('../../src/modules/document-management/document.service', () => ({
  listFinishedReadingJobs: jest.fn(),
  listOwnReadingJobDocuments: jest.fn(),
}));
jest.mock('../../src/modules/identity-access/notification-recipient.service', () => ({ getRecipient: jest.fn() }));

const express = require('express');
const request = require('supertest');
const { UniqueConstraintError } = require('sequelize');
const env = require('../../src/config/env');
const models = require('../../src/database/models');
const claims = require('../../src/modules/claims-tracking/claims.service');
const policies = require('../../src/modules/insurance-policies/policy.service');
const documents = require('../../src/modules/document-management/document.service');
const recipients = require('../../src/modules/identity-access/notification-recipient.service');
const mailer = require('../../src/modules/notifications/notifications.service');
const service = require('../../src/modules/notifications/transactional.service');
const { sign, verify } = require('../../src/modules/notifications/automation-signature');
const internalRouter = require('../../src/modules/notifications/internal.routes');

const { Notification, NotificationPreference } = models;
const ctx = Object.freeze({ userId: 'user-a', role: 'insured' });
const NOW = new Date('2026-12-07T05:00:00.000Z'); // 6 de diciembre, 23:00 en Costa Rica
const pending = { id: 'n-1', userId: 'user-a', attempts: 0 };

beforeEach(() => {
  jest.clearAllMocks();
  models.sequelize.transaction.mockImplementation((work) => work({}));
  claims.listReminderCandidates.mockResolvedValue([]);
  claims.listUpcomingDeadlines.mockResolvedValue([{ id: 'c-1', userId: 'user-a', date: '2026-12-09' }]);
  policies.listUpcomingRenewals.mockResolvedValue([{ id: 'p-1', userId: 'user-a', date: '2026-12-20' }]);
  documents.listFinishedReadingJobs.mockResolvedValue([{ id: 'j-1', userId: 'user-a', finishedAt: NOW }]);
  recipients.getRecipient.mockResolvedValue({ email: 'titular@example.test' });
  NotificationPreference.findOne.mockResolvedValue({ emailEnabled: true });
  Notification.create.mockResolvedValue({});
  Notification.findAll.mockResolvedValue([]);
  Notification.update.mockResolvedValue([1]);
  models.AutomationRun.create.mockResolvedValue({ id: 'run-1', startedAt: new Date() });
});

const keys = () => Notification.create.mock.calls.map(([values]) => values.dedupeKey);

test('cada disparo usa la ventana en hora de Costa Rica y claves estables', async () => {
  await service.dispatchClaimDeadlines(NOW);
  await service.dispatchRenewals(NOW);
  await service.dispatchProcessing(NOW);
  expect(claims.listUpcomingDeadlines).toHaveBeenCalledWith(
    expect.objectContaining({ from: '2026-12-06', to: '2026-12-13' }),
  );
  expect(policies.listUpcomingRenewals).toHaveBeenCalledWith(
    expect.objectContaining({ from: '2026-12-06', to: '2027-01-05' }),
  );
  expect(keys()).toEqual(
    expect.arrayContaining([
      'claim:c-1:2026-12-09:in_app',
      'renewal:p-1:2026-12-20:in_app',
      `processing:j-1:${NOW.getTime()}:in_app`,
    ]),
  );
});

test('recorre todos los lotes con paginación por identificador', async () => {
  const full = Array.from({ length: 100 }, (_, i) => ({ id: `c-${i}`, userId: 'user-a', date: '2026-12-09' }));
  claims.listUpcomingDeadlines.mockResolvedValueOnce(full).mockResolvedValueOnce([]);
  await expect(service.dispatchClaimDeadlines(NOW)).resolves.toMatchObject({ selected: 100, created: 100 });
  expect(claims.listUpcomingDeadlines).toHaveBeenLastCalledWith(expect.objectContaining({ afterId: 'c-99' }));
});

test('un duplicado no programa correo y otro error de base no se oculta', async () => {
  Notification.create.mockRejectedValue(new UniqueConstraintError({}));
  await expect(service.dispatchClaimDeadlines(NOW)).resolves.toMatchObject({ created: 0, duplicates: 1 });
  expect(Notification.create).toHaveBeenCalledTimes(1);
  Notification.create.mockRejectedValue(new Error('base caída'));
  await expect(service.dispatchClaimDeadlines(NOW)).rejects.toThrow('base caída');
});

test('sin cuenta elegible no se crea nada', async () => {
  recipients.getRecipient.mockResolvedValue(null);
  await expect(service.dispatchClaimDeadlines(NOW)).resolves.toMatchObject({ created: 0, duplicates: 0 });
  expect(Notification.create).not.toHaveBeenCalled();
});

test('los recordatorios de lo registrado son internos, sin correo y con clave propia', async () => {
  claims.listUpcomingDeadlines.mockResolvedValue([]);
  claims.listReminderCandidates.mockResolvedValue([
    { id: 'c-1', userId: 'user-a', kind: 'documents', status: 'draft', since: 0 },
    { id: 'c-2', userId: 'user-a', kind: 'information', status: 'information_required', since: 7 },
    { id: 'c-3', userId: 'user-a', kind: 'payment', status: 'partially_paid', since: 0 },
  ]);
  await expect(service.dispatchClaimDeadlines(NOW)).resolves.toMatchObject({ selected: 3, created: 3 });
  expect(keys()).toEqual(['claim-docs:c-1:in_app', 'claim-info:c-2:7:in_app', 'claim-pay:c-3:partially_paid:in_app']);
  for (const [values] of Notification.create.mock.calls) {
    expect(values).toMatchObject({ type: 'claim_deadline', channel: 'in_app' });
    expect(values.body).toMatch(/^Recordatorio personal:/);
  }
});

test('cada aviso enlaza solo un registro propio existente y las filas antiguas se leen neutras', async () => {
  const [mine, gone] = ['11111111-1111-4111-8111-111111111111', '22222222-2222-4222-8222-222222222222'];
  const row = (type, dedupeKey) => ({ id: dedupeKey, type, dedupeKey, title: 'Renovación próxima', body: 'Antes' });
  Notification.findAll.mockResolvedValueOnce([
    row('claim_deadline', `claim-pay:${mine}:approved:in_app`),
    row('claim_deadline', `claim:${gone}:2026-12-09:in_app`),
    row('policy_renewal', `renewal:${mine}:2026-12-20:in_app`),
    row('policy_processed', `processing:${mine}:1:in_app`),
  ]);
  claims.listOwnExistingIds.mockResolvedValue([mine]);
  policies.listOwnExistingIds.mockResolvedValue([mine]);
  documents.listOwnReadingJobDocuments.mockResolvedValue([{ id: mine, documentId: 'd-1' }]);
  policies.listOwnVersionsByDocument.mockResolvedValue([{ documentId: 'd-1', policyId: 'p-1', versionId: 'v-1' }]);
  const list = await service.list(ctx);
  expect(list.map((item) => item.href)).toEqual([
    `/asegurado/reembolsos?reembolso=${mine}`,
    null,
    `/asegurado/polizas/${mine}`,
    '/asegurado/polizas/p-1/analisis?versionId=v-1',
  ]);
  expect(claims.listOwnExistingIds).toHaveBeenCalledWith(ctx, [mine, gone]);
  expect(list[1].title).toBe('Fecha de seguimiento próxima');
  expect(list[2]).toMatchObject({ title: 'Fecha de vencimiento registrada próxima' });
  expect(`${list[2].title} ${list[2].body}`).not.toMatch(/renov/i);
});

describe('correo', () => {
  let provider;
  beforeAll(() => {
    provider = env.EMAIL_PROVIDER;
  });
  afterEach(() => {
    env.EMAIL_PROVIDER = provider;
  });

  test('con el proveedor deshabilitado se deja constancia y no se envía', async () => {
    env.EMAIL_PROVIDER = 'disabled';
    const send = jest.spyOn(mailer, 'sendTransactionalEmail');
    await service.dispatchClaimDeadlines(NOW);
    expect(keys()).toEqual(['claim:c-1:2026-12-09:in_app', 'claim:c-1:2026-12-09:email']);
    expect(Notification.create.mock.calls[1][0]).toMatchObject({
      deliveryStatus: 'disabled',
      deliveryErrorCode: 'provider_disabled',
    });
    expect(Notification.findAll).not.toHaveBeenCalled();
    expect(send).not.toHaveBeenCalled();
  });

  test.each([
    ['aceptado', () => Promise.resolve({ accepted: true }), { sent: 1, failed: 0, skipped: 0 }],
    ['bloqueado', () => Promise.resolve({ accepted: false, blocked: true }), { sent: 0, failed: 0, skipped: 1 }],
    ['con fallo', () => Promise.reject(new Error('timeout')), { sent: 0, failed: 1, skipped: 0 }],
  ])('un envío %s se contabiliza sin romper el disparo', async (_name, outcome, expected) => {
    env.EMAIL_PROVIDER = 'simulated';
    Notification.findAll.mockResolvedValue([pending]);
    jest.spyOn(mailer, 'sendTransactionalEmail').mockImplementation(outcome);
    await expect(service.dispatchClaimDeadlines(NOW)).resolves.toMatchObject({ emails: expected });
  });

  test('otra ejecución que ya reservó el aviso evita el segundo envío', async () => {
    env.EMAIL_PROVIDER = 'simulated';
    Notification.findAll.mockResolvedValue([pending]);
    Notification.update.mockResolvedValue([0]);
    const send = jest.spyOn(mailer, 'sendTransactionalEmail');
    await service.dispatchClaimDeadlines(NOW);
    expect(send).not.toHaveBeenCalled();
  });

  test('revocar la preferencia antes del reintento cancela el correo', async () => {
    env.EMAIL_PROVIDER = 'simulated';
    Notification.findAll.mockResolvedValue([pending]);
    NotificationPreference.findOne.mockResolvedValue(null);
    const send = jest.spyOn(mailer, 'sendTransactionalEmail');
    await expect(service.dispatchClaimDeadlines(NOW)).resolves.toMatchObject({ emails: { skipped: 1 } });
    expect(send).not.toHaveBeenCalled();
  });

  test('Resend solo alcanza al destinatario autorizado, en texto y con clave idempotente', async () => {
    env.EMAIL_PROVIDER = 'resend';
    env.EMAIL_TEST_RECIPIENT = 'delivered+prueba@resend.dev';
    global.fetch = jest.fn().mockResolvedValue({ ok: true, status: 200 });
    expect(mailer.canEmail('titular@example.test')).toBe(false);
    await expect(
      mailer.sendTransactionalEmail({ to: 'titular@example.test', type: 'policy_renewal', notificationId: 'n-1' }),
    ).resolves.toMatchObject({ blocked: true });
    expect(global.fetch).not.toHaveBeenCalled();
    await mailer.sendTransactionalEmail({
      to: 'delivered+prueba@resend.dev',
      type: 'policy_renewal',
      notificationId: 'n-1',
    });
    const [, options] = global.fetch.mock.calls[0];
    expect(options.headers['Idempotency-Key']).toBe('notification/n-1');
    expect(Object.keys(JSON.parse(options.body)).sort()).toEqual(['from', 'subject', 'tags', 'text', 'to']);
    expect(JSON.parse(options.body).tags).toEqual([{ name: 'notification_id', value: 'n-1' }]);
    delete global.fetch;
    delete env.EMAIL_TEST_RECIPIENT;
  });
});

describe('titular', () => {
  test('lista, marca y configura solo con su identificador', async () => {
    const row = { id: 'n-1', dedupeKey: 'evento:in_app', readAt: null, update: jest.fn() };
    Notification.findAll.mockResolvedValue([row]);
    Notification.findOne.mockResolvedValue(row);
    NotificationPreference.findAll.mockResolvedValue([{ type: 'claim_deadline', emailEnabled: true }]);
    await expect(service.exportOwn(ctx)).resolves.toMatchObject({ items: [{ id: 'n-1' }] });
    expect(Notification.findAll.mock.calls[0][0].where).toEqual({ userId: 'user-a' });
    expect(Notification.findAll.mock.calls[0][0]).not.toHaveProperty('limit');
    await service.markRead(ctx, 'n-1', NOW);
    expect(row.update).toHaveBeenCalledWith({ readAt: NOW });
    const preferences = await service.setPreference(ctx, { type: 'claim_deadline', emailEnabled: true });
    expect(NotificationPreference.upsert.mock.calls[0][0]).toMatchObject({ userId: 'user-a' });
    expect(preferences.filter((item) => item.emailEnabled)).toHaveLength(1);
  });

  test('el resumen del panel solo incluye avisos propios sin leer', async () => {
    await service.listUnread(ctx);
    expect(Notification.findAll.mock.calls[0][0]).toMatchObject({
      where: { userId: 'user-a', channel: 'in_app', readAt: null },
      limit: 5,
    });
  });

  test('el marcado global solo afecta avisos propios sin leer', async () => {
    Notification.update.mockResolvedValue([3]);
    await expect(service.markAllRead(ctx, NOW)).resolves.toEqual({ updated: 3 });
    expect(Notification.update).toHaveBeenCalledWith(
      { readAt: NOW },
      { where: { userId: 'user-a', channel: 'in_app', readAt: null } },
    );
    await expect(service.markAllRead({ userId: 'x', role: 'insurer_manager' })).rejects.toMatchObject({ status: 404 });
  });

  test('un aviso ajeno responde 404 y otro rol no tiene avisos', async () => {
    Notification.findOne.mockResolvedValue(null);
    await expect(service.markRead(ctx, 'n-2')).rejects.toMatchObject({ status: 404 });
    await expect(service.list({ userId: 'x', role: 'platform_admin' })).rejects.toMatchObject({ status: 404 });
  });
});

describe('disparos de n8n', () => {
  const app = express();
  app.use('/api/internal', internalRouter);
  app.use((error, req, res, next) => (res.headersSent ? next(error) : res.status(error.status ?? 500).end()));
  const path = '/api/internal/notifications/claim-deadlines';
  const signed = () => {
    const timestamp = String(Math.floor(Date.now() / 1000));
    return request(app)
      .post(path)
      .set('X-SegurIA-Timestamp', timestamp)
      .set('X-SegurIA-Signature', sign(env.AUTOMATION_HMAC_SECRET, timestamp, path));
  };

  test('acepta una firma válida y rechaza ausencia de firma o cuerpo', async () => {
    expect((await signed()).status).toBe(200);
    expect((await signed().send({ a: 1 })).status).toBe(400);
    expect((await request(app).post(path)).status).toBe(401);
  });

  test('la firma depende de ruta, fecha y secreto', () => {
    const now = 1_700_000_000_000;
    const timestamp = '1700000000';
    const base = { secret: 's', timestamp, signature: sign('s', timestamp, path), path, now };
    expect(verify(base)).toBe(true);
    expect(verify({ ...base, path: `${path}x` })).toBe(false);
    expect(verify({ ...base, now: now + 301_000 })).toBe(false);
    expect(verify({ ...base, secret: undefined })).toBe(false);
    expect(verify({ ...base, signature: 'sha256=00' })).toBe(false);
  });

  test('sin secreto los endpoints no existen', async () => {
    const secret = env.AUTOMATION_HMAC_SECRET;
    env.AUTOMATION_HMAC_SECRET = undefined;
    expect((await request(app).post(path)).status).toBe(404);
    env.AUTOMATION_HMAC_SECRET = secret;
  });
});
