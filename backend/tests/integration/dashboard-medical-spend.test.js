// El inicio del asegurado suma al gasto de «Mis reembolsos» el gasto médico propio de «Mis finanzas»
// (deducibles, copagos y gasto directo SIN trámite asociado), contra seguria_test y datos sintéticos.
const { randomUUID } = require('node:crypto');
const { Op } = require('sequelize');
const models = require('../../src/database/models');
const { buildAccessContext } = require('../../src/shared/access/access-context');
const { hashPassword } = require('../../src/modules/identity-access/password.service');
const finance = require('../../src/modules/insurance-finance/finance.service');
const { getInsuredDashboard } = require('../../src/modules/dashboard/dashboard.service');
const { withTestDatabase } = require('../support/assert-test-database');
const { deleteAuthArtifacts } = require('../support/auth-fixtures');

jest.setTimeout(60_000);
const DOMAIN = '@dash-gasto-medico.example.test';
const { sequelize, User, Policy, PersonalExpense, ClaimTracking } = models;
let passwordHash;
let owner;
let other;
let ctx;

async function clear() {
  await withTestDatabase(sequelize, async (transaction) => {
    const found = await User.findAll({ where: { email: { [Op.endsWith]: DOMAIN } }, attributes: ['id'], transaction });
    const userIds = found.map((row) => row.id);
    await PersonalExpense.destroy({ where: { userId: userIds }, transaction });
    await ClaimTracking.destroy({ where: { userId: userIds }, transaction });
    await Policy.destroy({ where: { ownerUserId: userIds }, transaction });
    await deleteAuthArtifacts(transaction, userIds);
    await User.destroy({ where: { id: userIds }, transaction });
  });
}

const createUser = (local) =>
  User.create({
    fullName: `Persona Sintética ${local}`,
    email: `${local}${DOMAIN}`,
    passwordHash,
    role: 'insured',
    status: 'active',
    emailVerifiedAt: new Date(),
  });
const expense = (user, expenseType, amount, incurredOn, extra = {}) =>
  PersonalExpense.create({
    userId: user.id,
    expenseType,
    description: `Gasto sintético ${expenseType}`,
    amount,
    currency: 'CRC',
    incurredOn,
    ...extra,
  });

beforeAll(async () => {
  passwordHash = await hashPassword('Frase sintética del inicio 2026');
  await clear();
  owner = await createUser('titular');
  other = await createUser('ajena');
  ctx = buildAccessContext({ userId: owner.id, sessionId: randomUUID(), role: 'insured' });
});

afterAll(async () => {
  await clear();
  await sequelize.close();
});

test('solo cuenta deducibles, copagos y gasto directo propios sin trámite, por mes y moneda', async () => {
  const policy = await Policy.create({ ownerUserId: owner.id, policyType: 'medical' });
  const claim = await ClaimTracking.create({
    userId: owner.id,
    policyId: policy.id,
    claimType: 'reimbursement',
    insuranceType: 'medical',
    title: 'Trámite sintético',
    status: 'draft',
    currency: 'CRC',
    eventDate: '2026-12-03',
    amountRequested: '40000.00',
    amountPaidProvider: '45000.00',
  });
  await expense(owner, 'out_of_pocket', '65000.00', '2026-12-15');
  await expense(owner, 'copay', '1500.50', '2026-12-20');
  await expense(owner, 'deductible', '500.00', '2026-11-10');
  // No son gasto médico: prima y «otros». Ligado a un trámite: ya está en su monto.
  await expense(owner, 'premium', '45000.00', '2026-12-15');
  await expense(owner, 'other', '999.00', '2026-12-15');
  await expense(owner, 'copay', '700.00', '2026-12-16', { claimTrackingId: claim.id, policyId: policy.id });
  // De otra persona: nunca entra.
  await expense(other, 'out_of_pocket', '123456.00', '2026-12-15');

  await expect(finance.dashboardMedicalExpenses(ctx)).resolves.toEqual([
    { month: '2026-11', currency: 'CRC', total: '500.00' },
    { month: '2026-12', currency: 'CRC', total: '66500.50' },
  ]);
});

test('el inicio lo suma al gasto médico y al gráfico, y «Mis finanzas» conserva sus propias cifras', async () => {
  const dashboard = await getInsuredDashboard(ctx, new Date('2026-12-21T12:00:00.000Z'));
  const spend = dashboard.finance.claimSpend.find((row) => row.currency === 'CRC');
  const monthly = dashboard.finance.claimSpendMonthly.filter((row) => row.currency === 'CRC');
  // Gasto médico del inicio = trámite (45 000,00 pagado al proveedor) + lo propio de Finanzas (500,00 + 66 500,50).
  expect(spend.providerPaid).toBe('112000.50');
  expect(monthly.map((row) => row.month)).toEqual(expect.arrayContaining(['2026-11', '2026-12']));
  const december = monthly.find((row) => row.month === '2026-12');
  expect(december.providerPaid).toBe('111500.50');
  // «Mis finanzas» (resumen sin mezclar) sigue sumando todos sus gastos, primas incluidas.
  const own = (await finance.summary(ctx)).currencies.find((row) => row.currency === 'CRC');
  expect(own.premiums).toBe('45000.00');
  expect(own.outOfPocket).toBe('65000.00');
});

test('otra persona no ve ni suma gasto ajeno', async () => {
  const otherCtx = buildAccessContext({ userId: other.id, sessionId: randomUUID(), role: 'insured' });
  await expect(finance.dashboardMedicalExpenses(otherCtx)).resolves.toEqual([
    { month: '2026-12', currency: 'CRC', total: '123456.00' },
  ]);
});
