// Estimar costos de extremo a extremo con PDF sintético (con tablas) contra seguria_test.
// Sin consentimiento de IA ni proveedor: el cálculo es determinista y no llama a ningún modelo.
process.env.AGENT_JOBS_ENABLED = 'false';
const { Op } = require('sequelize');
const request = require('supertest');
const app = require('../../src/app');
const security = require('../../src/config/security');
const models = require('../../src/database/models');
const { hashPassword } = require('../../src/modules/identity-access/password.service');
const storage = require('../../src/modules/document-management/document-storage.service');
const { createPolicyPdf } = require('../../scripts/synthetic-policy-pdf');
const { uniquePdf } = require('../../scripts/unique-pdf');
const { withTestDatabase } = require('../support/assert-test-database');
const { deleteAuthArtifacts } = require('../support/auth-fixtures');
const { createTestUser, releaseTestAdmins } = require('../support/test-admin');

jest.setTimeout(60_000);
const DOMAIN = '@cost-estimate.example.test';
const ORG_PREFIX = 'SINT-COST-';
const PASSWORD = 'Frase sintética de costos 2026';
const ORIGIN = security.CORS_ALLOWED_ORIGINS[0];
const { sequelize, User, Organization } = models;
const tokens = {};
let passwordHash;

const economic = [
  '1. Condiciones particulares',
  'Vigencia\tDesde el 1 de enero de 2026 hasta el 31 de diciembre de 2026',
  '2. Resumen de condiciones económicas',
  'Concepto\tRed Preferente\tFuera de la red',
  'Deducible anual por persona\tCRC 150000\tCRC 250000',
  'Coaseguro\t10 %\t30 %',
  'Tope de coaseguro por evento\tCRC 1500000\tCRC 3000000',
];
const benefits = [
  '5. Beneficios y coberturas',
  'Beneficio\tLimite anual\tCondiciones',
  'Cirugia ambulatoria\tHasta CRC 8000000\tProcedimientos ambulatorios.',
  'Consultas de medicina general\t12 consultas por ano\tSin copago adicional.',
];
const withExample = [
  [...economic, ...benefits],
  [
    '3. Definiciones',
    'Coaseguro: porcentaje del gasto cubierto que el asegurado asume después de aplicar el deducible.',
    'Una cirugía genera una factura de CRC 2000000 y el asegurado paga primero el deducible de CRC 150000.',
  ],
];
const withoutExample = [[...economic, ...benefits]];

async function clear() {
  await releaseTestAdmins();
  await withTestDatabase(sequelize, async (transaction) => {
    const users = await User.findAll({ where: { email: { [Op.endsWith]: DOMAIN } }, attributes: ['id'], transaction });
    const userIds = users.map((row) => row.id);
    const orgs = await Organization.findAll({
      where: { legalId: { [Op.startsWith]: ORG_PREFIX } },
      attributes: ['id'],
      transaction,
    });
    const organizationIds = orgs.map((row) => row.id);
    await models.AiInteraction.destroy({ where: { userId: userIds }, transaction });
    const policies = await models.Policy.findAll({ where: { ownerUserId: userIds }, transaction });
    await models.PolicyVersion.destroy({ where: { policyId: policies.map((p) => p.id) }, transaction });
    await models.Policy.destroy({ where: { ownerUserId: userIds }, transaction });
    const docs = await models.Document.findAll({ where: { uploadedByUserId: userIds }, transaction });
    for (const doc of docs) await storage.remove(doc.storageKey).catch(() => {});
    await models.DocumentProcessingJob.destroy({ where: { documentId: docs.map((d) => d.id) }, transaction });
    await models.Document.destroy({ where: { id: docs.map((d) => d.id) }, transaction });
    await models.UserConsent.destroy({ where: { userId: userIds }, transaction });
    await deleteAuthArtifacts(transaction, userIds);
    await User.destroy({ where: { id: userIds }, transaction });
    await models.OrganizationMembership.destroy({ where: { organizationId: organizationIds }, transaction });
    await Organization.destroy({ where: { id: organizationIds }, transaction });
  });
}

async function createAccount(local, role = 'insured', organizationId = null) {
  const user = await createTestUser(User, {
    fullName: `Persona Sintética ${local}`,
    email: `${local}${DOMAIN}`,
    passwordHash,
    role,
    status: 'active',
    emailVerifiedAt: new Date(),
  });
  if (organizationId) await models.OrganizationMembership.create({ userId: user.id, organizationId });
  const response = await request(app)
    .post('/api/auth/login')
    .set('Origin', ORIGIN)
    .send({ email: user.email, password: PASSWORD });
  expect(response.status).toBe(200);
  tokens[local] = response.body.accessToken;
}

const as = (who) => ({
  get: (url) => request(app).get(url).set('Authorization', `Bearer ${tokens[who]}`),
  post: (url, body) => request(app).post(url).set('Authorization', `Bearer ${tokens[who]}`).send(body),
});

async function createPolicy(who, number, pages) {
  const response = await request(app)
    .post('/api/policies')
    .set('Authorization', `Bearer ${tokens[who]}`)
    .field('policyType', 'medical')
    .field('policyNumber', number)
    .field('startDate', '2026-01-01')
    .attach('file', uniquePdf(createPolicyPdf(pages)), { filename: 'costos.pdf', contentType: 'application/pdf' });
  expect(response.status).toBe(201);
  return { policyId: response.body.policy.id, versionId: response.body.policy.versionId };
}

const ids = {};
let complete;
let plain;
beforeAll(async () => {
  await clear();
  passwordHash = await hashPassword(PASSWORD);
  const organization = await Organization.create({ name: 'Aseguradora Costos Sintética', legalId: `${ORG_PREFIX}1` });
  await createAccount('titular');
  await createAccount('otro');
  await createAccount('gestor', 'insurer_manager', organization.id);
  complete = await createPolicy('titular', 'SINT-COST-0001', withExample);
  plain = await createPolicy('titular', 'SINT-COST-0002', withoutExample);
});
afterAll(async () => {
  await clear();
  await sequelize.close();
});

const body = (extra = {}) => ({
  versionId: complete.versionId,
  serviceKey: ids.serviceKey,
  serviceDate: '2026-06-01',
  modality: 'in',
  ...extra,
});

describe('Estimar costos con PDF real', () => {
  test('el formulario sale de la póliza: servicios y moneda, sin consentimiento de IA', async () => {
    const response = await as('titular').get(
      `/api/policies/${complete.policyId}/cost-setup?versionId=${complete.versionId}`,
    );
    expect(response.status).toBe(200);
    expect(response.body.readable).toBe(true);
    expect(response.body.currency).toBe('CRC');
    const names = response.body.services.map((item) => item.name);
    expect(names).toEqual(expect.arrayContaining(['Cirugia ambulatoria']));
    ids.serviceKey = response.body.services.find((item) => item.name.startsWith('Cirugia')).key;
  });

  test('condiciones con su página y sin guardar nada', async () => {
    const before = await models.AiInteraction.count();
    const response = await as('titular').post(`/api/policies/${complete.policyId}/cost-conditions`, body());
    expect(response.status).toBe(200);
    expect(response.body.ready).toBe(true);
    const deductible = response.body.conditions.find((item) => item.key === 'deductible');
    expect(deductible).toMatchObject({ status: 'identified', value: 15_000_000, userEntered: false });
    expect(deductible.page).toBeGreaterThan(0);
    expect(await models.AiInteraction.count()).toBe(before);
  });

  test('cirugía de CRC 2 000 000 en la red: gasto a cargo 335 000 y aseguradora 1 665 000', async () => {
    const response = await as('titular').post(
      `/api/policies/${complete.policyId}/cost-calculations`,
      body({ amount: '2000000.00' }),
    );
    expect(response.status).toBe(201);
    expect(response.body.status).toBe('calculated');
    expect(response.body.calculation).toMatchObject({
      patientPays: '335000.00',
      insurerPays: '1665000.00',
      advance: null,
    });
  });

  test('fuera de la red hay adelanto y se aplican el deducible y el coaseguro de esa modalidad', async () => {
    const response = await as('titular').post(
      `/api/policies/${complete.policyId}/cost-calculations`,
      body({ amount: '2000000.00', modality: 'out' }),
    );
    expect(response.body.calculation).toMatchObject({ advance: '2000000.00', patientPays: '775000.00' });
  });

  test('sin tarifa ni ejemplo en factura no calcula: guarda un intento incompleto y dice qué falta', async () => {
    const setup = await as('titular').get(`/api/policies/${plain.policyId}/cost-setup?versionId=${plain.versionId}`);
    const serviceKey = setup.body.services.find((item) => item.name.startsWith('Cirugia')).key;
    const response = await as('titular').post(`/api/policies/${plain.policyId}/cost-calculations`, {
      versionId: plain.versionId,
      serviceKey,
      serviceDate: '2026-06-01',
      modality: 'in',
      amount: '500000.00',
    });
    expect(response.status).toBe(201);
    expect(response.body.status).toBe('incomplete');
    expect(response.body.calculation).toBeNull();
    expect(response.body.missing[0]).toMatchObject({ key: 'tariff' });
    const completed = await as('titular').post(`/api/policies/${plain.policyId}/cost-calculations`, {
      versionId: plain.versionId,
      serviceKey,
      serviceDate: '2026-06-01',
      modality: 'out',
      amount: '500000.00',
      recognizedTariff: '400000.00',
      deductiblePending: '0',
    });
    expect(completed.body.calculation.lines.find((line) => line.key === 'excess').amount).toBe('100000.00');
  });

  test('el historial persiste y separa lo calculado de los intentos incompletos', async () => {
    const full = await as('titular').get(`/api/policies/${complete.policyId}/cost-calculations`);
    expect(full.body.calculated.length).toBe(2);
    expect(full.body.calculated[0]).toMatchObject({ serviceName: 'Cirugia ambulatoria', currency: 'CRC' });
    expect(full.body.incomplete).toHaveLength(0);
    const partialHistory = await as('titular').get(`/api/policies/${plain.policyId}/cost-calculations`);
    expect(partialHistory.body.calculated).toHaveLength(1);
    expect(partialHistory.body.incomplete).toHaveLength(1);
    // Nada de lo ingresado se guardó como cláusula del contrato.
    expect(
      await models.ExtractedClause.count({ where: { policyId: [complete.policyId, plain.policyId] } }).catch(() => 0),
    ).toBe(0);
  });

  test('valida la entrada: servicio inexistente, campos de más y montos inválidos', async () => {
    const url = `/api/policies/${complete.policyId}/cost-calculations`;
    expect((await as('titular').post(url, body({ serviceKey: 'no-existe', amount: '1000.00' }))).status).toBe(400);
    expect((await as('titular').post(url, body({ amount: '1000.00', userId: 'x' }))).status).toBe(400);
    expect((await as('titular').post(url, body({ amount: '-5' }))).status).toBe(400);
  });

  test('aislamiento: otro titular recibe 404 y el gestor 403', async () => {
    const calls = (who) => [
      as(who).get(`/api/policies/${complete.policyId}/cost-setup?versionId=${complete.versionId}`),
      as(who).post(`/api/policies/${complete.policyId}/cost-conditions`, body()),
      as(who).post(`/api/policies/${complete.policyId}/cost-calculations`, body({ amount: '1000.00' })),
      as(who).get(`/api/policies/${complete.policyId}/cost-calculations`),
    ];
    for (const response of await Promise.all(calls('otro'))) expect(response.status).toBe(404);
    for (const response of await Promise.all(calls('gestor'))) expect(response.status).toBe(403);
  });
});
