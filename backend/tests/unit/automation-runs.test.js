// M16 (ADR 0026): bitácora, anti-repetición, webhook de Resend y estados de entrega, sin base.
jest.mock('../../src/config/env', () => ({ ...jest.requireActual('../../src/config/env') }));
jest.mock('../../src/database/models', () => ({
  AutomationRun: {
    create: jest.fn(),
    findOne: jest.fn(),
    update: jest.fn(),
    destroy: jest.fn(),
    findAndCountAll: jest.fn(),
  },
  Notification: { findAll: jest.fn(), update: jest.fn(), create: jest.fn() },
  NotificationPreference: { findOne: jest.fn() },
  sequelize: { transaction: jest.fn() },
}));
jest.mock('../../src/modules/claims-tracking/claims.service', () => ({
  listUpcomingDeadlines: jest.fn(),
  listReminderCandidates: jest.fn(),
}));
jest.mock('../../src/modules/insurance-policies/policy.service', () => ({ listUpcomingRenewals: jest.fn() }));
jest.mock('../../src/modules/document-management/document.service', () => ({ listFinishedReadingJobs: jest.fn() }));
jest.mock('../../src/modules/identity-access/notification-recipient.service', () => ({ getRecipient: jest.fn() }));

const crypto = require('node:crypto');
const express = require('express');
const request = require('supertest');
const { Op, UniqueConstraintError } = require('sequelize');
const env = require('../../src/config/env');
const models = require('../../src/database/models');
const claims = require('../../src/modules/claims-tracking/claims.service');
const documents = require('../../src/modules/document-management/document.service');
const recipients = require('../../src/modules/identity-access/notification-recipient.service');
const mailer = require('../../src/modules/notifications/notifications.service');
const runs = require('../../src/modules/notifications/automation-runs.service');
const transactional = require('../../src/modules/notifications/transactional.service');
const webhook = require('../../src/modules/notifications/resend-webhook.routes');

const { AutomationRun, Notification, NotificationPreference } = models;
const NOW = new Date('2026-12-07T15:00:00.000Z');
const meta = { workflow: 'claim-deadlines', signature: 'sha256=aa', correlationId: '42' };
const result = {
  selected: 2,
  created: 1,
  duplicates: 1,
  emails: { sent: 0, failed: 0, skipped: 0 },
  emailMode: 'disabled',
};

beforeEach(() => {
  jest.clearAllMocks();
  AutomationRun.create.mockResolvedValue({ id: 'run-1', startedAt: new Date() });
  Notification.update.mockResolvedValue([1]);
});

describe('bitácora de ejecuciones', () => {
  test('registra el resultado agregado y devuelve el identificador', async () => {
    await expect(runs.execute(meta, async () => result)).resolves.toEqual({ runId: 'run-1', ...result });
    expect(AutomationRun.create.mock.calls[0][0]).toMatchObject({ correlationId: '42' });
    expect(AutomationRun.create.mock.calls[0][0].signatureHash).toMatch(/^[0-9a-f]{64}$/);
    expect(AutomationRun.update).toHaveBeenLastCalledWith(
      expect.objectContaining({ status: 'succeeded', created: 1, durationMs: expect.any(Number) }),
      { where: { id: 'run-1', status: 'running' } },
    );
  });

  test('un fallo queda registrado con un código y se propaga', async () => {
    await expect(
      runs.execute({ ...meta, correlationId: 'no válido!' }, async () => {
        throw new Error('detalle interno');
      }),
    ).rejects.toThrow('detalle interno');
    expect(AutomationRun.create.mock.calls[0][0].correlationId).toBeNull();
    const [values] = AutomationRun.update.mock.calls.at(-1);
    expect(values).toMatchObject({ status: 'failed', errorCode: 'DISPATCH_FAILED' });
    expect(JSON.stringify(values)).not.toContain('detalle interno');
  });

  test.each([
    [{ status: 'running' }, 'RUN_IN_PROGRESS'],
    [{ status: 'succeeded' }, 'REPLAY_REJECTED'],
  ])('una firma repetida con %o responde %s sin ejecutar', async (previous, code) => {
    AutomationRun.create.mockRejectedValue(new UniqueConstraintError({}));
    AutomationRun.findOne.mockResolvedValue(previous);
    const work = jest.fn();
    await expect(runs.execute(meta, work)).rejects.toMatchObject({ status: 409, code });
    expect(work).not.toHaveBeenCalled();
  });

  test('otro error de base no se confunde con una repetición', async () => {
    AutomationRun.create.mockRejectedValue(new Error('base caída'));
    await expect(runs.execute(meta, jest.fn())).rejects.toThrow('base caída');
  });

  test('pagina, filtra y oculta el resultado de ejecuciones sin terminar', async () => {
    AutomationRun.findAndCountAll.mockResolvedValue({ rows: [{ id: 'r', status: 'failed' }], count: 21 });
    const page = await runs.list({ workflow: 'claim-deadlines', page: 2, pageSize: 20 });
    expect(page).toMatchObject({ total: 21, page: 2, items: [{ id: 'r', result: null }] });
    expect(AutomationRun.findAndCountAll.mock.calls[0][0]).toMatchObject({
      where: { workflow: 'claim-deadlines' },
      limit: 20,
      offset: 20,
    });
  });

  test('resume el estado de la integración', async () => {
    const secret = env.AUTOMATION_HMAC_SECRET;
    env.AUTOMATION_HMAC_SECRET = undefined;
    await expect(runs.getStatus()).resolves.toBe('not_configured');
    env.AUTOMATION_HMAC_SECRET = 'x'.repeat(43);
    AutomationRun.findOne.mockResolvedValueOnce(null);
    await expect(runs.getStatus()).resolves.toBe('configured_without_runs');
    AutomationRun.findOne.mockResolvedValueOnce({ status: 'succeeded' });
    await expect(runs.getStatus()).resolves.toBe('last_run_succeeded');
    AutomationRun.findOne.mockResolvedValueOnce({ status: 'failed' });
    await expect(runs.getStatus()).resolves.toBe('last_run_failed');
    env.AUTOMATION_HMAC_SECRET = secret;
  });
});

describe('estados de entrega', () => {
  let provider;
  beforeAll(() => {
    provider = env.EMAIL_PROVIDER;
  });
  beforeEach(() => {
    env.EMAIL_PROVIDER = 'resend';
    claims.listUpcomingDeadlines.mockResolvedValue([]);
    claims.listReminderCandidates.mockResolvedValue([]);
    documents.listFinishedReadingJobs.mockResolvedValue([]);
    recipients.getRecipient.mockResolvedValue({ email: 'titular@example.test' });
    NotificationPreference.findOne.mockResolvedValue({ emailEnabled: true });
    Notification.findAll.mockResolvedValue([{ id: 'n-1', userId: 'u', type: 'claim_deadline', attempts: 0 }]);
  });
  afterAll(() => {
    env.EMAIL_PROVIDER = provider;
  });

  const written = () => Notification.update.mock.calls.map(([values]) => values);

  test.each([
    [
      { accepted: true, providerMessageId: 'abc' },
      { deliveryStatus: 'accepted', providerMessageId: 'abc' },
    ],
    [{ accepted: true, simulated: true }, { deliveryStatus: 'simulated' }],
    [
      { accepted: false, blocked: true },
      { deliveryStatus: 'disabled', deliveryErrorCode: 'recipient_not_allowed' },
    ],
    [
      { accepted: false, disabled: true },
      { deliveryStatus: 'disabled', deliveryErrorCode: 'provider_disabled' },
    ],
  ])('la respuesta %o se registra como %o', async (response, expected) => {
    jest.spyOn(mailer, 'sendTransactionalEmail').mockResolvedValue(response);
    await transactional.dispatchClaimDeadlines(NOW);
    expect(written()).toEqual(expect.arrayContaining([expect.objectContaining(expected)]));
    expect(written()).not.toEqual(expect.arrayContaining([expect.objectContaining({ deliveryStatus: 'delivered' })]));
  });

  test.each([
    [500, true],
    [429, true],
    [422, false],
  ])('un rechazo HTTP %i queda como fallo (recuperable: %s)', async (status, recoverable) => {
    env.EMAIL_TEST_RECIPIENT = 'titular@example.test';
    global.fetch = jest.fn().mockResolvedValue({ ok: false, status });
    await transactional.dispatchClaimDeadlines(NOW);
    const failure = written().find((values) => values.deliveryErrorCode === `provider_http_${status}`);
    expect(failure.deliveryStatus).toBe('failed');
    expect(failure.attempts).toBe(recoverable ? undefined : 3);
    delete global.fetch;
    delete env.EMAIL_TEST_RECIPIENT;
  });

  test('conserva el identificador del proveedor solo si tiene un formato seguro', async () => {
    env.EMAIL_TEST_RECIPIENT = 'titular@example.test';
    const send = (id) => {
      global.fetch = jest.fn().mockResolvedValue({ ok: true, status: 200, json: async () => ({ id }) });
      return mailer.sendTransactionalEmail({ to: 'titular@example.test', type: 'claim_deadline', notificationId: 'n' });
    };
    await expect(send('49a3999c-0ce1')).resolves.toEqual({ accepted: true, providerMessageId: '49a3999c-0ce1' });
    await expect(send('<script>')).resolves.toEqual({ accepted: true, providerMessageId: null });
    delete global.fetch;
    delete env.EMAIL_TEST_RECIPIENT;
  });

  test('el disparo frecuente reintenta los tres tipos y el diario solo el suyo', async () => {
    jest.spyOn(mailer, 'sendTransactionalEmail').mockResolvedValue({ accepted: true });
    await transactional.dispatchProcessing(NOW);
    expect(Notification.findAll.mock.calls[0][0].where.type[Op.in]).toHaveLength(3);
    await transactional.dispatchClaimDeadlines(NOW);
    expect(Notification.findAll.mock.calls[1][0].where.type[Op.in]).toEqual(['claim_deadline']);
  });

  test('un evento sin tipo conocido o sin destino no escribe nada', async () => {
    await expect(transactional.recordProviderEvent({ type: 'email.opened' })).resolves.toEqual({ updated: 0 });
    await expect(transactional.recordProviderEvent({ type: 'toString' })).resolves.toEqual({ updated: 0 });
    await expect(transactional.recordProviderEvent({ type: 'email.delivered' })).resolves.toEqual({ updated: 0 });
    expect(Notification.update).not.toHaveBeenCalled();
  });

  test('resume por estado sin filas individuales', async () => {
    Notification.findAll.mockResolvedValue([{ deliveryStatus: 'accepted', total: '2' }]);
    await expect(transactional.getDeliverySummary(NOW)).resolves.toMatchObject({ accepted: 2, delivered: 0 });
  });
});

describe('webhook de Resend', () => {
  const key = crypto.randomBytes(32);
  const secret = `whsec_${key.toString('base64')}`;
  const app = express();
  app.use('/api/webhooks', webhook);
  app.use((error, req, res, next) => (res.headersSent ? next(error) : res.status(error.status ?? 500).end()));
  afterAll(() => {
    env.RESEND_WEBHOOK_SECRET = undefined;
  });

  function post(body, { age = 0, signingKey = key } = {}) {
    const timestamp = String(Math.floor(Date.now() / 1000) - age);
    const signature = crypto.createHmac('sha256', signingKey).update(`msg_1.${timestamp}.${body}`).digest('base64');
    return request(app)
      .post('/api/webhooks/resend')
      .set('Content-Type', 'application/json')
      .set('svix-id', 'msg_1')
      .set('svix-timestamp', timestamp)
      .set('svix-signature', `v0,zzz v1,${signature}`)
      .send(body);
  }
  const body = JSON.stringify({
    type: 'email.delivered',
    data: { email_id: 'abc', tags: { notification_id: '11111111-1111-4111-8111-111111111111' } },
  });

  test('sin secreto la ruta no existe', async () => {
    env.RESEND_WEBHOOK_SECRET = undefined;
    expect((await post(body)).status).toBe(404);
  });

  test('solo una firma vigente y correcta cambia el estado', async () => {
    env.RESEND_WEBHOOK_SECRET = secret;
    expect((await post(body, { signingKey: crypto.randomBytes(32) })).status).toBe(401);
    expect((await post(body, { age: 600 })).status).toBe(401);
    expect((await request(app).post('/api/webhooks/resend')).status).toBe(401);
    expect(Notification.update).not.toHaveBeenCalled();
    expect((await post(body)).status).toBe(204);
    expect(Notification.update).toHaveBeenCalledWith(
      expect.objectContaining({ deliveryStatus: 'delivered' }),
      expect.objectContaining({
        where: expect.objectContaining({ id: '11111111-1111-4111-8111-111111111111', channel: 'email' }),
      }),
    );
  });

  test('admite etiquetas en lista y rechaza un cuerpo ilegible', async () => {
    env.RESEND_WEBHOOK_SECRET = secret;
    const list = JSON.stringify({ type: 'email.bounced', data: { tags: [{ name: 'notification_id', value: 'x' }] } });
    expect((await post(list)).status).toBe(204);
    expect((await post('no es json')).status).toBe(400);
  });
});
