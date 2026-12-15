// M12 contra seguria_test: firma de n8n, deduplicación, fallos del proveedor y aislamiento.
process.env.AUTOMATION_HMAC_SECRET = require('node:crypto').randomBytes(32).toString('base64url');
process.env.EMAIL_PROVIDER = 'simulated';

const { randomBytes, randomUUID } = require('node:crypto');
const { Op } = require('sequelize');
const request = require('supertest');
const app = require('../../src/app');
const security = require('../../src/config/security');
const models = require('../../src/database/models');
const { hashPassword } = require('../../src/modules/identity-access/password.service');
const { resetAuthRateLimits } = require('../../src/modules/identity-access/auth.routes');
const mailer = require('../../src/modules/notifications/notifications.service');
const { encryptPolicyNumber } = require('../../src/shared/crypto/policy-number-crypto');
const { sign } = require('../../src/modules/notifications/automation-signature');
const { withTestDatabase } = require('../support/assert-test-database');
const { deleteAuthArtifacts } = require('../support/auth-fixtures');
const { createTestUser, releaseTestAdmins } = require('../support/test-admin');

jest.setTimeout(60_000);

const DOMAIN = '@m12.example.test';
const PASSWORD = 'Frase de prueba sintética 2026';
const ORIGIN = security.CORS_ALLOWED_ORIGINS[0];
const WORKFLOWS = ['policy-processing', 'claim-deadlines', 'policy-renewals'];
let owner;
let tokens;

const inDays = (days) =>
  new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Costa_Rica' }).format(new Date(Date.now() + days * 86_400_000));

async function clear() {
  await releaseTestAdmins();
  await withTestDatabase(models.sequelize, async (transaction) => {
    const people = await models.User.findAll({
      where: { email: { [Op.endsWith]: DOMAIN } },
      attributes: ['id'],
      transaction,
    });
    const userIds = people.map((row) => row.id);
    await models.ClaimTracking.destroy({ where: { userId: userIds }, transaction });
    await models.Policy.destroy({ where: { ownerUserId: userIds }, transaction });
    const owned = await models.Document.findAll({
      where: { ownerUserId: userIds },
      attributes: ['id'],
      transaction,
    });
    const documentIds = owned.map((row) => row.id);
    await models.DocumentProcessingJob.destroy({ where: { documentId: documentIds }, transaction });
    await models.Document.destroy({ where: { id: documentIds }, transaction });
    await deleteAuthArtifacts(transaction, userIds);
    await models.AutomationRun.destroy({ where: {}, transaction });
    // Los avisos y preferencias se borran en cascada con la cuenta.
    await models.User.destroy({ where: { id: userIds }, transaction });
  });
}

async function createUser(local, role = 'insured') {
  return createTestUser(models.User, {
    fullName: `Persona sintética ${local}`,
    email: `${local}${DOMAIN}`,
    passwordHash: await hashPassword(PASSWORD),
    role,
    status: 'active',
    emailVerifiedAt: new Date(),
  });
}

async function tokenFor(local) {
  const response = await request(app)
    .post('/api/auth/login')
    .set('Origin', ORIGIN)
    .send({ email: `${local}${DOMAIN}`, password: PASSWORD });
  expect(response.status).toBe(200);
  return response.body.accessToken;
}

const as = (role) => ({
  get: (path) => request(app).get(path).set('Authorization', `Bearer ${tokens[role]}`),
  post: (path, body) => request(app).post(path).set('Authorization', `Bearer ${tokens[role]}`).send(body),
});

// Cada disparo usa una fecha distinta: repetir la misma firma se rechaza (anti-repetición).
let sequence = 0;
function trigger(name, { secret = process.env.AUTOMATION_HMAC_SECRET, age } = {}) {
  const path = `/api/internal/notifications/${name}`;
  sequence += 1;
  const timestamp = String(Math.floor(Date.now() / 1000) + (age === undefined ? sequence : -age));
  return request(app)
    .post(path)
    .set('X-SegurIA-Timestamp', timestamp)
    .set('X-SegurIA-Signature', sign(secret, timestamp, path));
}

const ownRows = (channel) => models.Notification.findAll({ where: { userId: owner.id, channel } });

beforeAll(async () => {
  await clear();
  await resetAuthRateLimits();
  owner = await createUser('titular');
  await createUser('otra');
  await createUser('admin', 'platform_admin');
  tokens = { owner: await tokenFor('titular'), other: await tokenFor('otra'), admin: await tokenFor('admin') };

  const policy = await models.Policy.create({
    ownerUserId: owner.id,
    policyType: 'medical',
    policyNumberEncrypted: encryptPolicyNumber('SINT-M12-0001').encrypted,
    policyNumberHash: randomBytes(32).toString('hex'),
    renewalDate: inDays(10),
  });
  await models.ClaimTracking.create({
    userId: owner.id,
    policyId: policy.id,
    claimType: 'reimbursement',
    insuranceType: 'medical',
    title: 'Trámite sintético confidencial',
    status: 'in_review',
    eventDate: inDays(-5),
    nextDeadline: inDays(3),
    amountRequested: '100.00',
    currency: 'CRC',
  });
  const document = await models.Document.create({
    classification: 'individual_policy',
    ownerUserId: owner.id,
    uploadedByUserId: owner.id,
    category: 'medical',
    storageKey: randomUUID(),
    originalFilename: 'poliza-sintetica.pdf',
    mimeType: 'application/pdf',
    sizeBytes: 10,
    sha256: randomBytes(32).toString('hex'),
  });
  await models.DocumentProcessingJob.create({
    documentId: document.id,
    jobType: 'policy_reading',
    status: 'needs_review',
    attempts: 1,
  });
});

afterAll(async () => {
  await clear();
  await models.sequelize.close();
});

test('rechaza disparos sin firma válida, vencidos o con cuerpo', async () => {
  const path = '/api/internal/notifications/claim-deadlines';
  expect((await request(app).post(path)).status).toBe(401);
  expect((await trigger('claim-deadlines', { secret: 'otro-secreto' })).status).toBe(401);
  expect((await trigger('claim-deadlines', { age: 600 })).status).toBe(401);
  expect((await trigger('claim-deadlines').send({ userId: owner.id })).status).toBe(400);
  expect(await ownRows('in_app')).toHaveLength(0);
});

test('un fallo del proveedor no duplica avisos y se reintenta con la misma identidad', async () => {
  expect(
    (await as('owner').post('/api/notifications/preferences', { type: 'claim_deadline', emailEnabled: true })).status,
  ).toBe(200);
  const send = jest.spyOn(mailer, 'sendTransactionalEmail').mockRejectedValue(new Error('proveedor caído'));

  const first = await trigger('claim-deadlines');
  expect(first.status).toBe(200);
  expect(first.body.emails.failed).toBeGreaterThanOrEqual(1);
  const [email] = await ownRows('email');
  expect(email.sentAt).toBeNull();

  // Dentro del enfriamiento no se reintenta.
  await trigger('claim-deadlines');
  expect(send.mock.calls.filter(([data]) => data.notificationId === email.id)).toHaveLength(1);

  await email.update({ lastAttemptAt: new Date(Date.now() - 10 * 60_000) });
  send.mockResolvedValue({ accepted: true });
  await Promise.all([trigger('claim-deadlines'), trigger('claim-deadlines')]);
  expect(send.mock.calls.filter(([data]) => data.notificationId === email.id)).toHaveLength(2);
  await email.reload();
  expect(email.sentAt).not.toBeNull();
  expect(await ownRows('email')).toHaveLength(1);
  expect(await ownRows('in_app')).toHaveLength(1);
});

test('los tres disparos crean un aviso genérico por evento y son idempotentes', async () => {
  await Promise.all(WORKFLOWS.map((name) => trigger(name)));
  const again = await Promise.all(WORKFLOWS.map((name) => trigger(name)));
  for (const response of again) {
    expect(response.status).toBe(200);
    expect(Object.keys(response.body).sort()).toEqual([
      'created',
      'duplicates',
      'emailMode',
      'emails',
      'runId',
      'selected',
    ]);
  }
  const rows = await ownRows('in_app');
  expect(rows.map((row) => row.type).sort()).toEqual(['claim_deadline', 'policy_processed', 'policy_renewal']);
  expect(rows.map((row) => `${row.title} ${row.body}`).join(' ')).not.toMatch(/confidencial|100|poliza-sintetica|CRC/);
  // Sin preferencia activa no se programa correo.
  expect((await ownRows('email')).map((row) => row.type)).toEqual(['claim_deadline']);
});

test('solo el titular ve y marca sus avisos', async () => {
  const mine = await as('owner').get('/api/notifications');
  expect(mine.body.notifications).toHaveLength(3);
  const [notice] = mine.body.notifications;
  expect((await as('other').get('/api/notifications')).body.notifications).toEqual([]);
  expect((await as('other').post(`/api/notifications/${notice.id}/read`)).status).toBe(404);
  expect((await as('admin').get('/api/notifications')).status).toBe(403);
  expect((await request(app).get('/api/notifications')).status).toBe(401);
  const read = await as('owner').post(`/api/notifications/${notice.id}/read`);
  expect(read.body.notification.readAt).not.toBeNull();
  expect((await as('other').post('/api/notifications/read-all')).body).toEqual({ updated: 0 });
  expect((await as('admin').post('/api/notifications/read-all')).status).toBe(403);
  expect((await as('owner').post('/api/notifications/read-all')).body).toEqual({ updated: 2 });
  const after = await as('owner').get('/api/notifications');
  expect(after.body.notifications.every((item) => item.readAt)).toBe(true);
  const exported = await as('owner').get('/api/privacy/export');
  expect(exported.body.notifications.items).toHaveLength(4);
});

test('rechaza repetir una solicitud firmada, salvo que el intento anterior fallara', async () => {
  const path = '/api/internal/notifications/policy-renewals';
  const timestamp = String(Math.floor(Date.now() / 1000) - 200);
  const signature = sign(process.env.AUTOMATION_HMAC_SECRET, timestamp, path);
  const replay = () =>
    request(app)
      .post(path)
      .set('X-SegurIA-Timestamp', timestamp)
      .set('X-SegurIA-Signature', signature)
      .set('X-SegurIA-Execution-Id', '4711');

  const first = await replay();
  expect(first.status).toBe(200);
  const second = await replay();
  expect(second.status).toBe(409);
  expect(second.body.error).toBe('REPLAY_REJECTED');

  await models.AutomationRun.update({ status: 'failed' }, { where: { id: first.body.runId } });
  expect((await replay()).status).toBe(200);
  const rows = await models.AutomationRun.findAll({ where: { correlationId: '4711' } });
  expect(rows.map((row) => row.status).sort()).toEqual(['failed', 'succeeded']);
});

test('solo la administración consulta las ejecuciones, sin datos de titulares', async () => {
  const url = '/api/admin/automation-runs';
  expect((await request(app).get(url)).status).toBe(401);
  expect((await as('owner').get(url)).status).toBe(403);
  expect((await as('admin').get(`${url}?workflow=otro`)).status).toBe(400);
  expect((await as('admin').get(`${url}?pageSize=500`)).status).toBe(400);

  const page = await as('admin').get(`${url}?workflow=policy-renewals&status=succeeded&pageSize=1`);
  expect(page.status).toBe(200);
  expect(page.body).toMatchObject({ page: 1, pageSize: 1 });
  expect(page.body.total).toBeGreaterThanOrEqual(1);
  expect(page.body.items).toHaveLength(1);
  expect(page.body.items[0]).toMatchObject({ workflow: 'policy-renewals', status: 'succeeded' });
  expect(page.body.items[0].durationMs).toBeGreaterThanOrEqual(0);
  expect(page.body.emailDelivery.accepted).toBeGreaterThanOrEqual(1);
  const text = JSON.stringify(page.body);
  expect(text).not.toContain(owner.id);
  expect(text).not.toMatch(/example\.test|signature|confidencial|SINT-M12/i);
});

test('registra el estado de entrega sin confundir aceptación con entrega', async () => {
  const [email] = await ownRows('email');
  expect(email.deliveryStatus).toBe('accepted');
  const service = require('../../src/modules/notifications/transactional.service');
  await email.update({ providerMessageId: 'sintetico-1' });
  const event = (type) => service.recordProviderEvent({ type, providerMessageId: 'sintetico-1' });
  expect(await event('email.delivery_delayed')).toEqual({ updated: 0 });
  expect(await event('email.delivered')).toEqual({ updated: 1 });
  // Un evento posterior contradictorio no degrada una entrega confirmada.
  expect(await event('email.bounced')).toEqual({ updated: 0 });
  await email.reload();
  expect(email.deliveryStatus).toBe('delivered');
});

test('un rebote adelantado no lo borra la respuesta posterior de la API', async () => {
  const service = require('../../src/modules/notifications/transactional.service');
  const [email] = await ownRows('email');
  await email.update({ deliveryStatus: 'pending', sentAt: null, attempts: 0, lastAttemptAt: null });
  jest.spyOn(mailer, 'sendTransactionalEmail').mockImplementation(async ({ notificationId }) => {
    await service.recordProviderEvent({ type: 'email.bounced', notificationId });
    return { accepted: true };
  });
  expect((await trigger('claim-deadlines')).status).toBe(200);
  await email.reload();
  expect(email.deliveryStatus).toBe('failed');
  expect(email.deliveryErrorCode).toBe('provider_bounced');
});
