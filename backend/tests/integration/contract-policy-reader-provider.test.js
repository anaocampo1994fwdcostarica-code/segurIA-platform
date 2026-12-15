// Fallos del proveedor externo durante la lectura contractual: proveedor «deepseek» con clave sintética,
// fetch interceptado y presupuesto simulado. No hay red ni consumo real registrado.
process.env.AGENT_JOBS_ENABLED = 'false';
process.env.RATE_LIMIT_MAX = '10000';
process.env.LLM_PROVIDER = 'deepseek';
process.env.DEEPSEEK_API_KEY = 'clave-sintetica-no-valida';
process.env.AI_REAL_EXECUTION = 'manual';
process.env.AI_EXTERNAL_LEDGER_FILE = '';
process.env.AI_SHARED_LEDGER_FILE = '';

jest.mock('../../src/modules/insurance-intelligence/budget.service', () => ({
  hasFunds: async () => true,
  reserve: async ({ model, amountNano }) => ({ id: 'sintetica', model, amountNano }),
  settle: async (reservation) => ({ status: 'settled', chargedNano: 0n, id: reservation.id }),
  snapshot: async () => ({ limitNano: 1_000_000n, committedNano: 0n, remainingNano: 1_000_000n }),
}));

const { Op } = require('sequelize');
const request = require('supertest');
const app = require('../../src/app');
const security = require('../../src/config/security');
const models = require('../../src/database/models');
const { hashPassword } = require('../../src/modules/identity-access/password.service');
const { resetAuthRateLimits } = require('../../src/modules/identity-access/auth.routes');
const storage = require('../../src/modules/document-management/document-storage.service');
const { createPolicyPdf } = require('../../scripts/synthetic-policy-pdf');
const { uniquePdf } = require('../../scripts/unique-pdf');
const aiSeeder = require('../../src/database/seeders/20261209000001-synthetic-ai-content');
const { withTestDatabase } = require('../support/assert-test-database');
const { deleteAuthArtifacts } = require('../support/auth-fixtures');
const { createTestUser, releaseTestAdmins } = require('../support/test-admin');

jest.setTimeout(120_000);
const DOMAIN = '@contract-provider.example.test';
const PASSWORD = 'Frase sintética de proveedor 2026';
const { sequelize, User, AgentRun, AiInteraction, PolicyContractClause } = models;
let token;
let userId;
let policyId;
let documentId;

// Sustitución directa (no un espía): la configuración de Jest restaura los espías entre casos.
const calls = [];
global.fetch = async (url) => {
  calls.push(String(url));
  return { ok: false, status: 401, json: async () => ({}) };
};

async function clear() {
  await releaseTestAdmins();
  await withTestDatabase(sequelize, async (transaction) => {
    const found = await User.findAll({ where: { email: { [Op.endsWith]: DOMAIN } }, attributes: ['id'], transaction });
    const userIds = found.map((row) => row.id);
    const where = { userId: userIds };
    for (const model of [models.AgentMemory, AgentRun, AiInteraction]) await model.destroy({ where, transaction });
    const policies = await models.Policy.findAll({ where: { ownerUserId: userIds }, attributes: ['id'], transaction });
    const policyIds = policies.map((row) => row.id);
    await PolicyContractClause.destroy({ where: { policyId: policyIds }, transaction });
    await models.PolicyContractDocument.destroy({ where: { policyId: policyIds }, transaction });
    await models.PolicyVersion.destroy({ where: { policyId: policyIds }, transaction });
    await models.Policy.destroy({ where: { id: policyIds }, transaction });
    const docs = await models.Document.findAll({ where: { uploadedByUserId: userIds }, transaction });
    for (const doc of docs) await storage.remove(doc.storageKey).catch(() => {});
    await models.DocumentProcessingJob.destroy({ where: { documentId: docs.map((d) => d.id) }, transaction });
    await models.Document.destroy({ where: { id: docs.map((d) => d.id) }, transaction });
    await models.UserConsent.destroy({ where, transaction });
    await deleteAuthArtifacts(transaction, userIds);
    await User.destroy({ where: { id: userIds }, transaction });
  });
}

const auth = (call) => call.set('Authorization', `Bearer ${token}`);

beforeAll(async () => {
  await clear();
  await sequelize.transaction((transaction) => aiSeeder.apply(sequelize, transaction));
  const user = await createTestUser(User, {
    fullName: 'Persona Sintética Proveedor',
    email: `titular${DOMAIN}`,
    passwordHash: await hashPassword(PASSWORD),
    role: 'insured',
    status: 'active',
    emailVerifiedAt: new Date(),
  });
  userId = user.id;
  await resetAuthRateLimits();
  const login = await request(app)
    .post('/api/auth/login')
    .set('Origin', security.CORS_ALLOWED_ORIGINS[0])
    .send({ email: `titular${DOMAIN}`, password: PASSWORD });
  token = login.body.accessToken;
  await auth(request(app).put('/api/privacy/consents/ai_processing')).send({ decision: 'granted' });
  const created = await auth(request(app).post('/api/policies'))
    .field('policyType', 'medical')
    .field('policyNumber', 'SINT-PROVEEDOR-1')
    .field('startDate', '2026-01-01')
    .field('currency', 'CRC')
    .attach('file', uniquePdf(createPolicyPdf()), { filename: 'sintetica.pdf', contentType: 'application/pdf' });
  expect(created.status).toBe(201);
  policyId = created.body.policy.id;
  const listed = await auth(request(app).get(`/api/policies/${policyId}/contract-documents`));
  documentId = listed.body.documents[0].id;
});

afterAll(async () => {
  await clear();
  await sequelize.close();
});

test('un rechazo del proveedor queda en el historial como real, sin cláusulas y con su ejecución', async () => {
  const reply = await auth(
    request(app).post(`/api/policies/${policyId}/contract-documents/${documentId}/analyze`),
  ).send({});

  expect(reply.status).toBe(502);
  expect(reply.body.error).toBe('AI_PROVIDER_ERROR');
  expect(calls).toEqual(['https://api.deepseek.com/chat/completions']);
  expect(await PolicyContractClause.count({ where: { policyId } })).toBe(0);
  const history = await AiInteraction.findAll({ where: { userId } });
  expect(history).toHaveLength(1);
  expect(history[0]).toMatchObject({
    agent: 'policy_reader',
    policyId,
    policyVersionId: null,
    status: 'provider_error',
    errorCode: 'AI_PROVIDER_ERROR',
    isSimulated: false,
  });
  expect(await AgentRun.findOne({ where: { userId } })).toMatchObject({ policyId, policyVersionId: null });
});
