// Triage de emergencias sin póliza (ADR 0041): sin conversación, sin consentimiento de IA, sin cuota
// y sin modelo. Cuentas sintéticas contra seguria_test.
process.env.AGENT_JOBS_ENABLED = 'false';
process.env.AI_RATE_LIMIT_PER_MINUTE = '100';
const { Op } = require('sequelize');
const request = require('supertest');
const app = require('../../src/app');
const security = require('../../src/config/security');
const models = require('../../src/database/models');
const { hashPassword } = require('../../src/modules/identity-access/password.service');
const provider = require('../../src/modules/insurance-intelligence/deepseek.service');
const { decryptJson } = require('../../src/shared/crypto/field-crypto');
const { withTestDatabase } = require('../support/assert-test-database');
const { deleteAuthArtifacts } = require('../support/auth-fixtures');
const { createTestUser, releaseTestAdmins } = require('../support/test-admin');

jest.setTimeout(60_000);
const DOMAIN = '@emergencia.example.test';
const PASSWORD = 'Frase sintética de emergencia 2026';
const ORIGIN = security.CORS_ALLOWED_ORIGINS[0];
const { sequelize, User } = models;
const tokens = {};
const users = {};

async function clear() {
  await releaseTestAdmins();
  const found = await User.findAll({ where: { email: { [Op.endsWith]: DOMAIN } }, attributes: ['id'] });
  const userIds = found.map((row) => row.id);
  await withTestDatabase(sequelize, async (transaction) => {
    await sequelize.query('DELETE FROM ai_quota_usage WHERE user_id IN (:userIds)', {
      replacements: { userIds: [null, ...userIds] },
      transaction,
    });
    await models.AiInteraction.destroy({ where: { userId: userIds }, transaction });
    await models.UserConsent.destroy({ where: { userId: userIds }, transaction });
    await deleteAuthArtifacts(transaction, userIds);
    await User.destroy({ where: { id: userIds }, transaction });
  });
}

async function createAccount(local, role) {
  const user = await createTestUser(User, {
    fullName: `Persona Sintética ${local}`,
    email: `${local}${DOMAIN}`,
    passwordHash: await hashPassword(PASSWORD),
    role,
    status: 'active',
    emailVerifiedAt: new Date(),
  });
  const login = await request(app)
    .post('/api/auth/login')
    .set('Origin', ORIGIN)
    .send({ email: user.email, password: PASSWORD });
  expect(login.status).toBe(200);
  users[local] = user.id;
  tokens[local] = login.body.accessToken;
}

const triage = (who, message) =>
  request(app).post('/api/ai/emergency-triage').set('Authorization', `Bearer ${tokens[who]}`).send({ message });

beforeAll(async () => {
  await clear();
  await createAccount('titular', 'insured');
});
afterAll(async () => {
  await clear();
  await sequelize.close();
});

test('responde una emergencia sin póliza, sin consentimiento, sin cuota y sin modelo, y la registra', async () => {
  const decide = jest.spyOn(provider, 'decide');
  for (const [message, intent] of [
    ['Tuve un choque, ¿qué hago?', 'accident_howto'],
    ['Tengo fiebre muy alta y necesito un médico', 'urgent_care'],
    ['Mi papá está inconsciente', 'emergency_medical'],
  ]) {
    const response = await triage('titular', message);
    expect(response.status).toBe(200);
    expect(response.body.reply).toMatchObject({ kind: 'assistance', intent, mode: 'none', status: 'answered' });
    expect(response.body.reply.emergency.number).toBe('911');
    expect(response.body.reply.text).toMatch(/Ante peligro inmediato llame al 911\.$/);
  }
  expect(decide).not.toHaveBeenCalled();
  decide.mockRestore();
  const rows = await models.AiInteraction.findAll({ where: { userId: users.titular } });
  expect(rows).toHaveLength(3);
  for (const row of rows) {
    expect(row).toMatchObject({
      agent: 'seguro_chat',
      promptVersion: 'sin-llamada',
      isSimulated: false,
      model: null,
      policyId: null,
    });
    expect(decryptJson(row.resultEncrypted).engine).toBe('assistance-playbook.v1');
  }
  const [quota] = await sequelize.query('SELECT * FROM ai_quota_usage WHERE user_id = :userId', {
    replacements: { userId: users.titular },
  });
  expect(quota).toHaveLength(0);
});

test('lo que no es una emergencia devuelve reply null y no deja registro', async () => {
  const before = await models.AiInteraction.count({ where: { userId: users.titular } });
  for (const message of ['¿Qué cubre mi seguro?', '¿Mi póliza cubre un choque?', 'me duele la espalda']) {
    const response = await triage('titular', message);
    expect(response.body).toEqual({ reply: null });
  }
  expect(await models.AiInteraction.count({ where: { userId: users.titular } })).toBe(before);
});

test('sin sesión recibe 401 y el mensaje se valida', async () => {
  expect((await request(app).post('/api/ai/emergency-triage').send({ message: 'Tuve un choque' })).status).toBe(401);
  expect((await triage('titular', '')).status).toBe(400);
});
