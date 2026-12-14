// Preanálisis de cobertura de extremo a extremo con PDF sintético (con tablas) contra seguria_test.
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
const DOMAIN = '@preanalysis.example.test';
const ORG_PREFIX = 'SINT-PRE-';
const PASSWORD = 'Frase sintética de preanálisis 2026';
const ORIGIN = security.CORS_ALLOWED_ORIGINS[0];
const { sequelize, User, Organization } = models;
const tokens = {};
let passwordHash;

const economic = [
  'Aseguradora Ejemplo Preanálisis, S. A.',
  '2. Resumen de condiciones económicas',
  'Concepto\tRed Preferente\tFuera de la red',
  'Deducible anual por persona\tCRC 150000\tCRC 250000',
  'Coaseguro\t10 %\t30 %',
];
const benefits = [
  '5. Beneficios y coberturas',
  'Beneficio\tLímite anual\tCondiciones',
  'Exámenes de laboratorio y gabinete\tHasta CRC 2500000\tCon orden médica. Resonancia y TAC requieren autorización previa.',
  'Consultas de medicina general\t12 consultas por año\tSin copago adicional.',
];
const duties = [
  '9. Obligaciones del asegurado',
  '9.1 Presentar el carnet de identificación en cada servicio de la Red Preferente.',
  '9.2 Solicitar autorización previa 3 días hábiles antes de resonancias. Se puede reducir el pago en un 30 %.',
  '10. Cómo presentar un reclamo de reembolso',
  'Para servicios fuera de la red, presente los documentos dentro de los 90 días naturales del servicio:',
  '10.1 Formulario de reclamo completo y firmado.',
  '10.2 Facturas originales a nombre del asegurado.',
];
const pdfPages = [[...economic, ...benefits], duties];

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
    .attach('file', uniquePdf(createPolicyPdf(pages)), { filename: 'preanalisis.pdf', contentType: 'application/pdf' });
  expect(response.status).toBe(201);
  return { policyId: response.body.policy.id, versionId: response.body.policy.versionId };
}

let policy;
beforeAll(async () => {
  await clear();
  passwordHash = await hashPassword(PASSWORD);
  const organization = await Organization.create({
    name: 'Aseguradora Preanálisis Sintética',
    legalId: `${ORG_PREFIX}1`,
  });
  await createAccount('titular');
  await createAccount('otro');
  await createAccount('gestor', 'insurer_manager', organization.id);
  policy = await createPolicy('titular', 'SINT-PRE-0001', pdfPages);
});
afterAll(async () => {
  await clear();
  await sequelize.close();
});

const PHRASE = 'Solicitada tras mi caída junto al faro zafiro.';
const url = (path) => `/api/policies/${policy.policyId}/${path}`;
const body = (extra = {}) => ({
  versionId: policy.versionId,
  serviceText: 'Resonancia magnética',
  stage: 'before',
  serviceDate: '2026-12-15',
  ...extra,
});

describe('Preanálisis de cobertura con PDF real', () => {
  test('el formulario sale de la póliza aunque no esté analizada, sin consentimiento de IA', async () => {
    const response = await as('titular').get(url(`preanalysis-setup?versionId=${policy.versionId}`));
    expect(response.status).toBe(200);
    expect(response.body.analysis.status).toBe('not_started');
    expect(response.body.services.map((item) => item.label)).toEqual(
      expect.arrayContaining(['Exámenes de laboratorio y gabinete', 'Resonancias']),
    );
  });

  test('resonancia antes de la atención: autorización previa, reducción del 30 % y documentos con página', async () => {
    const aiBefore = await models.AiInteraction.count();
    const response = await as('titular').post(url('preanalysis'), body({ situation: PHRASE }));
    expect(response.status).toBe(200);
    expect(response.body.coverage.statement).toMatch(/no consta como beneficio específico/);
    expect(response.body.authorization).toMatchObject({ status: 'required', leadDays: 3, reductionPercent: 30 });
    expect(response.body.authorization.citations.some((item) => item.page === 2)).toBe(true);
    expect(response.body.documents.forReimbursement.map((item) => item.title)).toEqual([
      'Formulario de reclamo completo y firmado',
      'Facturas originales a nombre del asegurado',
    ]);
    expect(response.body.deadlines.some((item) => /90 días naturales/.test(item.text))).toBe(true);
    expect(response.body.disclaimer).toMatch(/No aprueba ni garantiza/);
    // Un envío, un registro técnico sin modelo y sin el texto de la persona.
    expect(await models.AiInteraction.count()).toBe(aiBefore + 1);
    const rows = await models.AiInteraction.findAll({ order: [['createdAt', 'DESC']], limit: 1, raw: true });
    expect(rows[0]).toMatchObject({
      agent: 'coverage_ai',
      promptVersion: 'deterministic-reader.preanalysis.v1',
      isSimulated: false,
      model: null,
      resultEncrypted: null,
    });
    const stored = await Promise.all(
      [models.AiInteraction, models.AiCitation, models.AuditLog, models.AgentRun]
        .filter(Boolean)
        .map((model) => model.findAll({ raw: true })),
    );
    expect(JSON.stringify(stored)).not.toContain('zafiro');
    for (const path of ['/api/ai/interactions', '/api/privacy/export'])
      expect(JSON.stringify((await as('titular').get(path)).body)).not.toContain('zafiro');
  });

  test('ya recibí la atención y autorización previa cambian los pasos', async () => {
    const after = await as('titular').post(url('preanalysis'), body({ stage: 'after' }));
    expect(after.body.steps[0].text).toMatch(/reúna los documentos del reclamo/);
    const authorization = await as('titular').post(url('preanalysis'), body({ stage: 'authorization' }));
    expect(authorization.body.steps.some((item) => /no detalla el procedimiento/.test(item.text))).toBe(true);
  });

  test('servicio no encontrado: formulación correcta', async () => {
    const response = await as('titular').post(url('preanalysis'), body({ serviceText: 'Trasplante de córnea' }));
    expect(response.body.coverage.status).toBe('not_specific');
    expect(response.body.coverage.statement).toMatch(/no consta como beneficio específico en su póliza/);
  });

  test('valida la entrada', async () => {
    expect(
      (await as('titular').post(url('preanalysis'), body({ situation: 'Escríbame a ana@example.test' }))).status,
    ).toBe(400);
    expect((await as('titular').post(url('preanalysis'), body({ stage: 'otra' }))).status).toBe(400);
    expect((await as('titular').post(url('preanalysis'), body({ userId: 'x' }))).status).toBe(400);
  });

  test('aislamiento: otro titular recibe 404 y el gestor 403', async () => {
    const calls = (who) => [
      as(who).get(url(`preanalysis-setup?versionId=${policy.versionId}`)),
      as(who).post(url('preanalysis'), body()),
    ];
    for (const response of await Promise.all(calls('otro'))) expect(response.status).toBe(404);
    for (const response of await Promise.all(calls('gestor'))) expect(response.status).toBe(403);
  });
});
