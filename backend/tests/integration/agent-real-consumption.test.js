// ADR 0035 contra seguria_test con proveedor «deepseek» y clave sintética: fetch está interceptado y
// el presupuesto simulado, así que no hay red ni consumo registrado. Datos y PDF sintéticos.
process.env.AGENT_JOBS_ENABLED = 'true';
process.env.AGENT_JOBS_INLINE = 'true';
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
const crypto = require('node:crypto');
const request = require('supertest');
const app = require('../../src/app');
const security = require('../../src/config/security');
const models = require('../../src/database/models');
const { hashPassword } = require('../../src/modules/identity-access/password.service');
const storage = require('../../src/modules/document-management/document-storage.service');
const jobs = require('../../src/modules/insurance-intelligence/orchestration/agent-jobs.service');
const { buildAccessContext } = require('../../src/shared/access/access-context');
const { createPolicyPdf } = require('../../scripts/synthetic-policy-pdf');
const { uniquePdf } = require('../../scripts/unique-pdf');
const aiSeeder = require('../../src/database/seeders/20261209000001-synthetic-ai-content');
const { withTestDatabase } = require('../support/assert-test-database');
const { deleteAuthArtifacts } = require('../support/auth-fixtures');
const { createTestUser, releaseTestAdmins } = require('../support/test-admin');
const { resetAuthRateLimits } = require('../../src/modules/identity-access/auth.routes');

jest.setTimeout(120_000);
const DOMAIN = '@consumo.example.test';
const PASSWORD = 'Frase sintética de consumo 2026';
const { sequelize, User, AgentJob } = models;
let token;
let userId;
let target;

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
    for (const model of [models.AgentResult, AgentJob, models.AgentEvent, models.AgentMemory, models.AgentRun])
      await model.destroy({ where, transaction });
    const interactions = await models.AiInteraction.findAll({ where, attributes: ['id'], transaction });
    await models.AiCitation.destroy({ where: { aiInteractionId: interactions.map((row) => row.id) }, transaction });
    await models.AiInteraction.destroy({ where, transaction });
    const policies = await models.Policy.findAll({ where: { ownerUserId: userIds }, attributes: ['id'], transaction });
    const policyIds = policies.map((row) => row.id);
    const versions = await models.PolicyVersion.findAll({
      where: { policyId: policyIds },
      attributes: ['id'],
      transaction,
    });
    await models.ExtractedClause.destroy({ where: { policyVersionId: versions.map((row) => row.id) }, transaction });
    await models.PolicyVersion.destroy({ where: { policyId: policyIds }, transaction });
    await models.Policy.destroy({ where: { ownerUserId: userIds }, transaction });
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
const jobsOfUser = () => AgentJob.findAll({ where: { userId } });

beforeAll(async () => {
  await clear();
  // El texto de consentimiento de IA no puede depender de que otro archivo lo haya sembrado antes.
  await sequelize.transaction((transaction) => aiSeeder.apply(sequelize, transaction));
  const user = await createTestUser(User, {
    fullName: 'Persona Sintética Consumo',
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
});

afterAll(async () => {
  await clear();
  await sequelize.close();
});

test('un evento automático queda pendiente sin consumir intentos ni llamar al proveedor', async () => {
  const created = await auth(request(app).post('/api/policies'))
    .field('policyType', 'medical')
    .field('policyNumber', 'SINT-CONSUMO-1')
    .field('startDate', '2026-01-01')
    .field('currency', 'CRC')
    .attach('file', uniquePdf(createPolicyPdf()), { filename: 'sintetica.pdf', contentType: 'application/pdf' });
  expect(created.status).toBe(201);
  target = { policyId: created.body.policy.id, versionId: created.body.policy.versionId };
  // Comportamiento actual (ec532ba, 2026-12-10): el alta no emite evento, no encola nada y no llama al proveedor.
  expect(await jobsOfUser()).toHaveLength(0);
  expect(calls).toHaveLength(0);
  // El evento se emite de forma explícita, con la misma llamada que hacía la ruta antes de ec532ba.
  await jobs.emitSafely(
    buildAccessContext({ userId, sessionId: crypto.randomUUID(), role: 'insured' }),
    'policy_created',
    target,
  );
  const [job] = await jobsOfUser();
  expect(job).toMatchObject({ status: 'queued', skipReason: 'AWAITING_AUTHORIZATION', attempts: 0 });
  expect(calls).toHaveLength(0);
});

test('reinicio, reconciliación, vaciados repetidos y un huérfano recuperado no generan consumo', async () => {
  await jobs.bootstrap();
  await jobs.reconcile({ graceSeconds: 0 });
  await jobs.drain();
  await jobs.drain();
  await sequelize.query(
    `UPDATE agent_jobs SET status = 'running', attempts = 1, skip_reason = NULL,
       lease_expires_at = now() - interval '1 minute', lease_token = gen_random_uuid()
     WHERE user_id = :userId`,
    { replacements: { userId } },
  );
  await jobs.bootstrap();
  await jobs.drain();
  const [job] = await jobsOfUser();
  // El intento del huérfano (que pudo gastar) cuenta; el reclamo posterior se devuelve.
  expect(job).toMatchObject({ status: 'queued', skipReason: 'AWAITING_AUTHORIZATION', attempts: 1 });
  expect(calls).toHaveLength(0);
});

test('la solicitud de una persona sí está autorizada en modo manual', async () => {
  const url = `/api/ai/policies/${target.policyId}/versions/${target.versionId}/analysis`;
  const reply = await auth(request(app).post(url)).send({});
  expect(reply.body.error).toBe('AI_PROVIDER_ERROR');
  expect(calls).toEqual(['https://api.deepseek.com/chat/completions']);
  // Tras la acción de la persona, otro arranque sigue sin consumir.
  await jobs.bootstrap();
  await jobs.drain();
  expect(calls).toHaveLength(1);
});
