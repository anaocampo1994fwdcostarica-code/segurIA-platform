// Atomicidad real de presupuesto y cuota contra seguria_test. Sin llamadas externas.
process.env.AI_BUDGET_USD = '0.000001';
process.env.AI_DAILY_LIMIT = '3';

const { randomUUID } = require('node:crypto');
const { Op } = require('sequelize');
const { sequelize, User } = require('../../src/database/models');
const budget = require('../../src/modules/insurance-intelligence/budget.service');
const quota = require('../../src/modules/insurance-intelligence/quota.service');
const { hashPassword } = require('../../src/modules/identity-access/password.service');
const { withTestDatabase } = require('../support/assert-test-database');
const { releaseTestAdmins } = require('../support/test-admin');

const DOMAIN = '@budget.example.test';
let userId;

async function clear() {
  await releaseTestAdmins();
  await withTestDatabase(sequelize, async (transaction) => {
    await sequelize.query('DELETE FROM ai_provider_attempts', { transaction });
    await sequelize.query('UPDATE ai_budget SET committed_nano = 0 WHERE id = 1', { transaction });
    await User.destroy({ where: { email: { [Op.endsWith]: DOMAIN } }, transaction });
  });
}

const committed = async () => {
  const [rows] = await sequelize.query('SELECT committed_nano::text AS value FROM ai_budget WHERE id = 1');
  return rows[0].value;
};

// Límite de 1000 nano-USD y reservas de 300: solo caben tres.
const reserve = () =>
  budget.reserve({
    operationId: randomUUID(),
    attempt: 1,
    agent: 'coverage_ai',
    model: 'deepseek-flash',
    thinking: true,
    amountNano: 300n,
  });

beforeAll(async () => {
  await clear();
  const user = await User.create({
    fullName: 'Persona Sintética Presupuesto',
    email: `cuota${DOMAIN}`,
    passwordHash: await hashPassword('Frase sintética de presupuesto 2026'),
    role: 'insured',
    status: 'active',
    emailVerifiedAt: new Date(),
  });
  userId = user.id;
});

afterAll(async () => {
  await clear();
  await sequelize.close();
});

test('reservas simultáneas nunca superan el presupuesto', async () => {
  const results = await Promise.allSettled(Array.from({ length: 8 }, reserve));
  const accepted = results.filter((r) => r.status === 'fulfilled').map((r) => r.value);
  expect(accepted).toHaveLength(3);
  expect(results.filter((r) => r.status === 'rejected').every((r) => r.reason.code === 'AI_BUDGET_EXHAUSTED')).toBe(
    true,
  );
  expect(await committed()).toBe('900');

  // Reconciliación: consumo real, rechazo liberado y resultado incierto cobrado.
  const [first, second, third] = accepted;
  const usage = { prompt_tokens: 0, completion_tokens: 0 };
  await budget.settle(first, { status: 'settled', outcome: 'ok', usage });
  await budget.settle(first, { status: 'settled', outcome: 'ok', usage });
  await budget.settle(second, { status: 'released', outcome: 'http_429' });
  await budget.settle(third, { status: 'uncertain', outcome: 'timeout' });
  expect(await committed()).toBe('300');
  const [rows] = await sequelize.query('SELECT status, charged_nano::text AS charged FROM ai_provider_attempts');
  expect(rows.map((row) => `${row.status}:${row.charged}`).sort()).toEqual([
    'released:0',
    'settled:0',
    'uncertain:300',
  ]);
});

test('solicitudes simultáneas no superan el límite diario del titular', async () => {
  const ctx = { userId };
  const results = await Promise.allSettled(Array.from({ length: 10 }, () => quota.consume(ctx)));
  expect(results.filter((r) => r.status === 'fulfilled')).toHaveLength(3);
  expect(results.filter((r) => r.status === 'rejected').every((r) => r.reason.code === 'AI_QUOTA_EXCEEDED')).toBe(true);
  await expect(quota.assertAvailable(ctx)).rejects.toMatchObject({ code: 'AI_QUOTA_EXCEEDED' });
});
