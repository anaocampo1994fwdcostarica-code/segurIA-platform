// Panel informativo del asegurado y avisos con destino, contra seguria_test y con datos 100 %
// sintéticos: cifras por moneda, biblioteca, aislamiento, recordatorios y ausencia de IA en lecturas.
process.env.AGENT_JOBS_ENABLED = 'false';
process.env.EMAIL_PROVIDER = 'simulated';

const { randomBytes, randomUUID } = require('node:crypto');
const { Op } = require('sequelize');
const request = require('supertest');

const app = require('../../src/app');
const security = require('../../src/config/security');
const models = require('../../src/database/models');
const { hashPassword } = require('../../src/modules/identity-access/password.service');
const { resetAuthRateLimits } = require('../../src/modules/identity-access/auth.routes');
const notifications = require('../../src/modules/notifications/transactional.service');
const { encryptPolicyNumber } = require('../../src/shared/crypto/policy-number-crypto');
const { withTestDatabase } = require('../support/assert-test-database');
const { deleteAuthArtifacts } = require('../support/auth-fixtures');
const { createTestUser, releaseTestAdmins } = require('../support/test-admin');

jest.setTimeout(60_000);

const DOMAIN = '@panel.example.test';
const PASSWORD = 'Frase completamente sintética 2026';
const ORIGIN = security.CORS_ALLOWED_ORIGINS[0];
const users = {};
const tokens = {};
const claims = {};
let policy;
let version;
let job;

const day = (days) =>
  new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Costa_Rica' }).format(new Date(Date.now() + days * 86_400_000));
const get = (who, url) => request(app).get(url).set('Authorization', `Bearer ${tokens[who]}`);
const post = (who, url, body) => request(app).post(url).set('Authorization', `Bearer ${tokens[who]}`).send(body);
const agentCounts = async () => [
  await models.AgentEvent.count(),
  await models.AgentJob.count(),
  await models.AgentRun.count(),
];

async function clear() {
  await releaseTestAdmins();
  await withTestDatabase(models.sequelize, async (transaction) => {
    const people = await models.User.findAll({
      where: { email: { [Op.endsWith]: DOMAIN } },
      attributes: ['id'],
      transaction,
    });
    const userIds = people.map((row) => row.id);
    const rows = await models.ClaimTracking.findAll({ where: { userId: userIds }, attributes: ['id'], transaction });
    const claimTrackingId = rows.map((row) => row.id);
    for (const model of [models.ClaimReceipt, models.ClaimRequirement, models.ClaimTrackingStep])
      await model.destroy({ where: { claimTrackingId }, transaction });
    await models.ClaimTracking.destroy({ where: { id: claimTrackingId }, transaction });
    const policies = await models.Policy.findAll({ where: { ownerUserId: userIds }, attributes: ['id'], transaction });
    const policyId = policies.map((row) => row.id);
    await models.PolicyVersion.destroy({ where: { policyId }, transaction });
    await models.Policy.destroy({ where: { id: policyId }, transaction });
    const owned = await models.Document.findAll({
      where: { ownerUserId: userIds },
      attributes: ['id'],
      transaction,
    });
    const documentId = owned.map((row) => row.id);
    await models.DocumentProcessingJob.destroy({ where: { documentId }, transaction });
    await models.Document.destroy({ where: { id: documentId }, transaction });
    await deleteAuthArtifacts(transaction, userIds);
    await models.User.destroy({ where: { id: userIds }, transaction });
  });
}

function createDocument(userId, classification) {
  return models.Document.create({
    classification,
    ownerUserId: userId,
    uploadedByUserId: userId,
    category: classification === 'personal_private' ? 'personal_private' : 'medical',
    storageKey: randomUUID(),
    originalFilename: 'sintetico.pdf',
    mimeType: 'application/pdf',
    sizeBytes: 10,
    sha256: randomBytes(32).toString('hex'),
  });
}

function createClaim(values) {
  return models.ClaimTracking.create({
    userId: users.titular.id,
    policyId: policy.id,
    claimType: 'reimbursement',
    insuranceType: 'medical',
    title: 'Trámite sintético',
    status: 'draft',
    eventDate: day(-20),
    amountRequested: '100.00',
    currency: 'CRC',
    ...values,
  });
}

beforeAll(async () => {
  await clear();
  await resetAuthRateLimits();
  const passwordHash = await hashPassword(PASSWORD);
  for (const key of ['titular', 'otro']) {
    users[key] = await createTestUser(models.User, {
      fullName: `Persona Sintética ${key}`,
      email: `${key}${DOMAIN}`,
      passwordHash,
      role: 'insured',
      status: 'active',
      emailVerifiedAt: new Date(),
    });
    const login = await request(app)
      .post('/api/auth/login')
      .set('Origin', ORIGIN)
      .send({ email: `${key}${DOMAIN}`, password: PASSWORD });
    expect(login.status).toBe(200);
    tokens[key] = login.body.accessToken;
  }
  const userId = users.titular.id;
  policy = await models.Policy.create({
    ownerUserId: userId,
    policyType: 'medical',
    policyNumberEncrypted: encryptPolicyNumber('SINT-PANEL-0001').encrypted,
    policyNumberHash: randomBytes(32).toString('hex'),
    renewalDate: day(10),
  });
  const policyDocument = await createDocument(userId, 'individual_policy');
  version = await models.PolicyVersion.create({
    policyId: policy.id,
    versionNumber: 1,
    documentId: policyDocument.id,
    effectiveFrom: day(-100),
    status: 'pending_review',
  });
  job = await models.DocumentProcessingJob.create({
    documentId: policyDocument.id,
    jobType: 'policy_reading',
    status: 'needs_review',
    attempts: 1,
  });
  await createDocument(userId, 'personal_private');
  await createDocument(userId, 'personal_private');

  claims.paid = await createClaim({ status: 'approved', amountApproved: '100.00', amountPaidProvider: '120.00' });
  claims.info = await createClaim({ status: 'information_required', amountRequested: '10.00', nextDeadline: day(3) });
  claims.docs = await createClaim({ amountRequested: '10.00' });
  await models.ClaimRequirement.create({
    claimTrackingId: claims.docs.id,
    title: 'Factura sintética',
    description: 'Requisito sintético',
  });
  await // Cerrados de verdad: se presentaron. Cerrado sin presentar es un borrador descartado.
  await createClaim({ status: 'closed', submittedAt: new Date(), amountRequested: '70.00', amountApproved: '70.00' });
  claims.usd = await createClaim({
    status: 'approved',
    amountRequested: '50.00',
    amountApproved: '40.00',
    currency: 'USD',
  });
  await createClaim({
    status: 'closed',
    submittedAt: new Date(),
    amountRequested: '5.00',
    amountApproved: '5.00',
    amountReceived: '5.00',
    currency: 'USD',
  });
  claims.noAmount = await createClaim({ status: 'paid', amountRequested: '8.00', currency: 'USD' });

  for (const amount of ['30.00', '20.00']) {
    const response = await post('titular', `/api/claims/${claims.paid.id}/receipts`, {
      amount,
      receivedOn: day(-1),
    });
    expect(response.status).toBe(201);
  }
});

afterAll(async () => {
  await clear();
  await models.sequelize.close();
});

test('el panel separa monedas y cuenta biblioteca y trámites sin mezclar pólizas', async () => {
  const before = await agentCounts();
  const response = await get('titular', '/api/dashboard');
  expect(response.status).toBe(200);
  const { dashboard } = response.body;
  // La biblioteca cuenta los 2 documentos personales; el PDF de la única póliza propia se suma aparte.
  expect(dashboard.library).toEqual({ total: 2, policyDocuments: 1 });
  expect(dashboard.documents).toEqual({ total: 3 });
  expect(dashboard.claimsOverview).toEqual({
    total: 7,
    byStatus: { partially_paid: 1, information_required: 1, draft: 1, closed: 2, approved: 1, paid: 1 },
  });
  const [crc, usd] = dashboard.finance.claimSpend;
  expect(crc).toEqual(expect.objectContaining({ providerPaid: expect.any(String), requestedOnly: expect.any(String) }));
  expect(usd).toEqual(expect.objectContaining({ providerPaid: expect.any(String), requestedOnly: expect.any(String) }));
  expect(crc).toMatchObject({
    currency: 'CRC',
    approvedTotal: '100.00',
    received: '50.00',
    approvedPending: '50.00',
    approvedWithoutAmount: 0,
    withoutProviderAmount: 3,
  });
  // El cerrado con dinero recibido cuenta como aprobado; el pagado sin monto aprobado se informa.
  expect(usd).toMatchObject({
    currency: 'USD',
    approvedTotal: '45.00',
    received: '5.00',
    approvedPending: '40.00',
    approvedWithoutAmount: 1,
    withoutProviderAmount: 3,
  });
  const summary = (await get('titular', '/api/claims/summary')).body.summary;
  expect(summary.byCurrency.map((item) => item.approvedPending)).toEqual(['50.00', '40.00']);
  expect(await agentCounts()).toEqual(before);
});

test('otro asegurado ve ceros', async () => {
  const { dashboard } = (await get('otro', '/api/dashboard')).body;
  expect(dashboard.library).toEqual({ total: 0, policyDocuments: 0 });
  expect(dashboard.claimsOverview).toEqual({ total: 0, byStatus: {} });
  expect(dashboard.finance.claimSpend).toEqual([]);
});

test('el inicio entrega meses, recientes y pólizas activas solo del titular', async () => {
  const before = await agentCounts();
  const month = day(-20).slice(0, 7);
  await version.update({ status: 'active' });
  const mine = (await get('titular', '/api/dashboard')).body.dashboard;
  const theirs = (await get('otro', '/api/dashboard')).body.dashboard;
  await version.update({ status: 'pending_review' });

  // Lo pagado al proveedor y lo solo solicitado viajan separados; con trámites abiertos, el
  // gasto de bolsillo es desconocido (null), no cero.
  expect(mine.finance.claimSpendMonthly).toEqual([
    {
      month,
      currency: 'CRC',
      count: 4,
      providerPaid: '120.00',
      requestedOnly: '90.00',
      withoutProviderAmount: 3,
      outOfPocket: null,
    },
    {
      month,
      currency: 'USD',
      count: 3,
      providerPaid: '0.00',
      requestedOnly: '63.00',
      withoutProviderAmount: 3,
      outOfPocket: null,
    },
  ]);
  expect(mine.claims.recent).toHaveLength(5);
  expect(mine.claims.recent[0].id).toBe(claims.noAmount.id);
  expect(mine.policies.activeList).toEqual([
    expect.objectContaining({ id: policy.id, policyNumberMasked: '••••0001' }),
  ]);
  expect(theirs.finance.claimSpendMonthly).toEqual([]);
  expect(theirs.claims.recent).toEqual([]);
  expect(theirs.policies.activeList).toEqual([]);
  expect(await agentCounts()).toEqual(before);
});

test('el gasto de bolsillo aparece cuando el mes está resuelto y con pago al proveedor', async () => {
  const eventDate = day(-400);
  const row = await createClaim({
    status: 'rejected',
    amountRequested: '40.00',
    amountPaidProvider: '30.00',
    eventDate,
  });
  const { dashboard } = (await get('titular', '/api/dashboard')).body;
  await row.destroy();
  expect(dashboard.finance.claimSpendMonthly[0]).toMatchObject({
    month: eventDate.slice(0, 7),
    providerPaid: '30.00',
    requestedOnly: '0.00',
    outOfPocket: '30.00',
  });
});

test('cada grupo de la dona filtra «Mis reembolsos» sin salir del titular', async () => {
  const ids = async (who, group) =>
    (await get(who, `/api/claims?group=${group}`)).body.claims.map((claim) => claim.id).sort();
  expect(await ids('titular', 'preparing')).toEqual([claims.docs.id]);
  expect(await ids('titular', 'open')).toEqual([claims.info.id]);
  expect(await ids('titular', 'approved_pending')).toEqual([claims.paid.id, claims.usd.id].sort());
  expect(await ids('titular', 'paid')).toEqual([claims.noAmount.id]);
  expect(await ids('otro', 'approved_pending')).toEqual([]);
  expect((await get('titular', '/api/claims?group=inventado')).status).toBe(400);
});

test('los recordatorios son internos, neutros, idempotentes y enlazan solo registros propios', async () => {
  const userId = users.titular.id;
  await post('titular', '/api/notifications/preferences', { type: 'claim_deadline', emailEnabled: true });
  const before = await agentCounts();
  await notifications.dispatchClaimDeadlines();
  await notifications.dispatchClaimDeadlines();
  await notifications.dispatchRenewals();
  await notifications.dispatchProcessing();

  const rows = await models.Notification.findAll({ where: { userId, channel: 'in_app' } });
  const keys = rows.map((row) => row.dedupeKey.split(':').slice(0, 2).join(':')).sort();
  expect(keys).toEqual(
    [
      `claim:${claims.info.id}`,
      `claim-docs:${claims.docs.id}`,
      `claim-info:${claims.info.id}`,
      `claim-pay:${claims.paid.id}`,
      `claim-pay:${claims.usd.id}`,
      `processing:${job.id}`,
      `renewal:${policy.id}`,
    ].sort(),
  );
  // Solo el recordatorio por fecha tiene correo gemelo.
  const emails = await models.Notification.findAll({ where: { userId, channel: 'email' } });
  expect(emails.map((row) => row.dedupeKey.split(':')[0])).toEqual(['claim']);

  // Filas antiguas y destinos inexistentes.
  const old = { channel: 'in_app', type: 'policy_renewal', title: 'Renovación próxima', body: 'Texto anterior.' };
  await models.Notification.create({ ...old, userId, dedupeKey: `renewal:${policy.id}:2020-01-01:in_app` });
  await models.Notification.create({ ...old, userId, dedupeKey: `renewal:${randomUUID()}:2020-01-01:in_app` });
  // Un aviso de otra persona que apunte a un registro ajeno no recibe enlace.
  await models.Notification.create({
    ...old,
    userId: users.otro.id,
    dedupeKey: `claim:${claims.paid.id}:2020-01-01:in_app`,
  });

  const mine = (await get('titular', '/api/notifications')).body.notifications;
  const hrefs = mine.map((item) => item.href);
  expect(hrefs).toEqual(
    expect.arrayContaining([
      `/asegurado/reembolsos?reembolso=${claims.paid.id}`,
      `/asegurado/reembolsos?reembolso=${claims.docs.id}`,
      `/asegurado/polizas/${policy.id}`,
      `/asegurado/polizas/${policy.id}/analisis?versionId=${version.id}`,
    ]),
  );
  expect(hrefs.filter((href) => href === null)).toHaveLength(1);
  expect(mine.map((item) => `${item.title} ${item.body}`).join(' ')).not.toMatch(/renov|Texto anterior/i);

  const foreign = (await get('otro', '/api/notifications')).body.notifications;
  expect(foreign).toHaveLength(1);
  expect(foreign[0].href).toBeNull();

  const read = await post('titular', `/api/notifications/${mine[0].id}/read`);
  expect(read.body.notification).toHaveProperty('href');
  expect(await agentCounts()).toEqual(before);
});
