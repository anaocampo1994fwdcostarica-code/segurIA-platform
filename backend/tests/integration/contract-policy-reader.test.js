// Análisis contractual de PolicyReader contra seguria_test: motor, herramientas, servicios y persistencia
// reales. Solo se simula el proveedor externo (LLM_PROVIDER=simulated). Datos y PDF sintéticos.
process.env.AGENT_JOBS_ENABLED = 'false';
process.env.RATE_LIMIT_MAX = '10000';

const { Op } = require('sequelize');
const request = require('supertest');
const app = require('../../src/app');
const security = require('../../src/config/security');
const models = require('../../src/database/models');
const { hashPassword } = require('../../src/modules/identity-access/password.service');
const { resetAuthRateLimits } = require('../../src/modules/identity-access/auth.routes');
const storage = require('../../src/modules/document-management/document-storage.service');
const interactions = require('../../src/modules/insurance-intelligence/interaction.service');
const { decryptJson } = require('../../src/shared/crypto/field-crypto');
const { createPolicyPdf } = require('../../scripts/synthetic-policy-pdf');
const { uniquePdf } = require('../../scripts/unique-pdf');
const aiSeeder = require('../../src/database/seeders/20261209000001-synthetic-ai-content');
const { withTestDatabase } = require('../support/assert-test-database');
const { deleteAuthArtifacts } = require('../support/auth-fixtures');
const { createTestUser, releaseTestAdmins } = require('../support/test-admin');

jest.setTimeout(120_000);
const DOMAIN = '@contract-reader.example.test';
const ORG_LEGAL_ID = 'SINT-CONTRACT-READER-A';
const PASSWORD = 'Frase sintética de contrato 2026';
const { sequelize, User, AgentRun, AiInteraction, PolicyContractClause } = models;
const tokens = {};
const ids = {};

async function clear() {
  await releaseTestAdmins();
  await withTestDatabase(sequelize, async (transaction) => {
    const found = await User.findAll({ where: { email: { [Op.endsWith]: DOMAIN } }, attributes: ['id'], transaction });
    const userIds = found.map((row) => row.id);
    const where = { userId: userIds };
    for (const model of [models.AgentMemory, AgentRun]) await model.destroy({ where, transaction });
    const rows = await AiInteraction.findAll({ where, attributes: ['id'], transaction });
    await models.AiCitation.destroy({ where: { aiInteractionId: rows.map((row) => row.id) }, transaction });
    await AiInteraction.destroy({ where, transaction });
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
    const organizations = await models.Organization.findAll({ where: { legalId: ORG_LEGAL_ID }, transaction });
    const organizationIds = organizations.map((row) => row.id);
    await models.OrganizationMembership.destroy({ where: { organizationId: organizationIds }, transaction });
    await models.Organization.destroy({ where: { id: organizationIds }, transaction });
  });
}

const as = (who, call) => call.set('Authorization', `Bearer ${tokens[who]}`);
const documentsUrl = (policyId) => `/api/policies/${policyId}/contract-documents`;
const clausesUrl = (policyId) => `/api/policies/${policyId}/contract-clauses`;
const analyze = (who, policyId, documentId) =>
  as(who, request(app).post(`${documentsUrl(policyId)}/${documentId}/analyze`)).send({});
const analyzeAll = (who, policyId) => as(who, request(app).post(`${documentsUrl(policyId)}/analyze`)).send({});

const attempts = async () => {
  const [[row]] = await sequelize.query('SELECT count(*)::int AS total FROM ai_provider_attempts');
  return row.total;
};

async function counts(policyId) {
  return {
    clauses: await PolicyContractClause.count({ where: { policyId } }),
    runs: await AgentRun.count({ where: { policyId } }),
    interactions: await AiInteraction.count({ where: { policyId } }),
  };
}

async function addDocument(policyId, documentType, pages, quote) {
  const added = await as('a', request(app).post(documentsUrl(policyId)))
    .field('documentType', documentType)
    .field('effectiveFrom', '2026-01-01')
    .attach('file', uniquePdf(createPolicyPdf(pages)), { filename: 'sintetico.pdf', contentType: 'application/pdf' });
  expect(added.status).toBe(201);
  const confirmed = await as(
    'a',
    request(app).post(`${documentsUrl(policyId)}/${added.body.document.id}/confirm`),
  ).send({ pageNumber: 1, quote });
  expect(confirmed.status).toBe(200);
  return added.body.document.id;
}

async function createPolicy(policyNumber) {
  const created = await as('a', request(app).post('/api/policies'))
    .field('policyType', 'medical')
    .field('policyNumber', policyNumber)
    .field('startDate', '2026-01-01')
    .field('currency', 'CRC')
    .attach('file', uniquePdf(createPolicyPdf()), { filename: 'sintetica.pdf', contentType: 'application/pdf' });
  expect(created.status).toBe(201);
  return { policyId: created.body.policy.id, versionId: created.body.policy.versionId };
}

beforeAll(async () => {
  await clear();
  await sequelize.transaction((transaction) => aiSeeder.apply(sequelize, transaction));
  const passwordHash = await hashPassword(PASSWORD);
  const organization = await models.Organization.create({
    name: 'Aseguradora Sintética Contratos',
    legalId: ORG_LEGAL_ID,
  });
  const people = { a: 'insured', b: 'insured', manager: 'insurer_manager' };
  await resetAuthRateLimits();
  for (const [local, role] of Object.entries(people)) {
    const user = await createTestUser(User, {
      fullName: `Persona Sintética ${local}`,
      email: `${local}${DOMAIN}`,
      passwordHash,
      role,
      status: 'active',
      emailVerifiedAt: new Date(),
    });
    ids[local] = user.id;
    if (role === 'insurer_manager')
      await models.OrganizationMembership.create({ userId: user.id, organizationId: organization.id });
    const login = await request(app)
      .post('/api/auth/login')
      .set('Origin', security.CORS_ALLOWED_ORIGINS[0])
      .send({ email: `${local}${DOMAIN}`, password: PASSWORD });
    expect(login.status).toBe(200);
    tokens[local] = login.body.accessToken;
  }
  for (const who of ['a', 'b'])
    await as(who, request(app).put('/api/privacy/consents/ai_processing')).send({ decision: 'granted' });
  Object.assign(ids, await createPolicy('SINT-READER-001'));
  ids.certificate = await addDocument(
    ids.policyId,
    'individual_certificate',
    [
      [
        'CERTIFICADO SINTETICO SIN VALIDEZ',
        'DEDUCIBLE: Deducible anual de CRC 150000 por persona asegurada.',
        'COPAGO: Copago del 15 por ciento en consultas ambulatorias.',
      ],
    ],
    'CERTIFICADO SINTETICO SIN VALIDEZ',
  );
});

afterAll(async () => {
  await clear();
  await sequelize.close();
});

test('el análisis individual guarda deducible, copago, ejecución e historial recuperables', async () => {
  const attemptsBefore = await attempts();
  const reply = await analyze('a', ids.policyId, ids.certificate);

  expect(reply.status).toBe(200);
  expect(reply.body).toMatchObject({ status: 'needs_review', mode: 'simulated' });
  expect(reply.body.clauses.map((clause) => clause.clauseType).sort()).toEqual(['copay', 'deductible']);
  const stored = await as('a', request(app).get(clausesUrl(ids.policyId)));
  expect(stored.body.clauses).toEqual(
    expect.arrayContaining([
      expect.objectContaining({
        clauseType: 'deductible',
        evidenceStatus: 'needs_review',
        sourceContractDocumentId: ids.certificate,
        sourcePage: 1,
        sourceQuote: 'DEDUCIBLE: Deducible anual de CRC 150000 por persona asegurada.',
        analysisRunId: reply.body.runId,
      }),
    ]),
  );
  const run = await AgentRun.findByPk(reply.body.runId);
  expect(run).toMatchObject({
    userId: ids.a,
    agent: 'policy_reader',
    policyId: ids.policyId,
    policyVersionId: null,
    stopReason: 'final',
    isSimulated: true,
  });
  const history = await AiInteraction.findAll({ where: { policyId: ids.policyId } });
  expect(history).toHaveLength(1);
  expect(history[0]).toMatchObject({
    userId: ids.a,
    agent: 'policy_reader',
    policyVersionId: null,
    status: 'answered',
    isSimulated: true,
    model: run.model,
    inputTokens: null,
    outputTokens: null,
    errorCode: null,
  });
  expect(decryptJson(history[0].resultEncrypted)).toMatchObject({
    runId: reply.body.runId,
    sourceContractDocumentIds: [ids.certificate],
  });
  // El proveedor simulado no registra intentos ni consumo real.
  expect(await attempts()).toBe(attemptsBefore);
});

test('la propuesta de deducible se confirma y se resuelve por fecha', async () => {
  const stored = await as('a', request(app).get(clausesUrl(ids.policyId)));
  const proposal = stored.body.clauses.find((clause) => clause.clauseType === 'deductible');
  const confirmed = await as('a', request(app).post(`${clausesUrl(ids.policyId)}/${proposal.id}/confirm`)).send({});
  expect(confirmed.status).toBe(200);
  const resolved = await as('a', request(app).get(`${clausesUrl(ids.policyId)}/resolution?asOf=2026-06-01`));
  // La propuesta confirmada ya aplica en esa fecha. El estado global sigue sin afirmarse porque el PDF
  // original de la póliza está sin clasificar: el resolvedor no inventa certeza.
  expect(resolved.body.clauses).toEqual([
    expect.objectContaining({
      clauseKey: proposal.clauseKey,
      status: 'insufficient_evidence',
      effective: [expect.objectContaining({ id: proposal.id, clauseType: 'deductible' })],
    }),
  ]);
});

test('repetir el análisis deja dos ejecuciones e historiales sin duplicar cláusulas', async () => {
  const before = await counts(ids.policyId);
  const reply = await analyze('a', ids.policyId, ids.certificate);

  expect(reply.status).toBe(200);
  expect(await counts(ids.policyId)).toEqual({
    clauses: before.clauses,
    runs: before.runs + 1,
    interactions: before.interactions + 1,
  });
});

test('el análisis conjunto conserva documento y página originales de cada cita', async () => {
  ids.general = await addDocument(
    ids.policyId,
    'general_conditions',
    [
      ['CONDICIONES SINTETICAS SIN VALIDEZ'],
      ['EXCLUSION: No se cubren cirugías estéticas ni tratamientos cosméticos.'],
    ],
    'CONDICIONES SINTETICAS SIN VALIDEZ',
  );
  const reply = await analyzeAll('a', ids.policyId);

  expect(reply.status).toBe(200);
  expect(reply.body).toMatchObject({ status: 'needs_review', sourceCount: 2 });
  expect(reply.body.clauses).toEqual(
    expect.arrayContaining([
      expect.objectContaining({ clauseType: 'deductible', sourceContractDocumentId: ids.certificate, sourcePage: 1 }),
      expect.objectContaining({ clauseType: 'exclusion', sourceContractDocumentId: ids.general, sourcePage: 2 }),
    ]),
  );
  expect(await AgentRun.findByPk(reply.body.runId)).toMatchObject({ policyId: ids.policyId, policyVersionId: null });
  const history = await AiInteraction.findAll({ where: { policyId: ids.policyId }, order: [['createdAt', 'DESC']] });
  expect(history[0].status).toBe('answered');
  expect(decryptJson(history[0].resultEncrypted).sourceContractDocumentIds.sort()).toEqual(
    [ids.certificate, ids.general].sort(),
  );
});

test('una lectura contractual no sustituye el análisis de la versión ni se mezcla con otra póliza', async () => {
  const url = `/api/ai/policies/${ids.policyId}/versions/${ids.versionId}/analysis`;
  const versionAnalysis = await as('a', request(app).get(url));
  expect(versionAnalysis.body).not.toHaveProperty('error');
  expect(JSON.stringify(versionAnalysis.body)).not.toContain('150000');
  // Sin versión no hay «análisis anterior»: evitaría traer el de otra póliza del mismo titular.
  expect(await interactions.findLatestResult({ userId: ids.a, role: 'insured' }, 'policy_reader', null)).toBeNull();
});

test('si falla el historial no queda ninguna propuesta a medias y el fallo se registra', async () => {
  const other = await createPolicy('SINT-READER-002');
  const documentId = await addDocument(
    other.policyId,
    'individual_certificate',
    [['CERTIFICADO SINTETICO SIN VALIDEZ', 'COPAGO: Copago del 10 por ciento en consultas ambulatorias.']],
    'CERTIFICADO SINTETICO SIN VALIDEZ',
  );
  const failing = jest.spyOn(AiInteraction, 'create').mockRejectedValueOnce(new Error('fallo sintético de escritura'));
  const reply = await analyze('a', other.policyId, documentId);
  failing.mockRestore();

  expect(reply.status).toBe(500);
  expect(await PolicyContractClause.count({ where: { policyId: other.policyId } })).toBe(0);
  const history = await AiInteraction.findAll({ where: { policyId: other.policyId } });
  expect(history.map((row) => [row.status, row.errorCode])).toEqual([['provider_error', 'PERSISTENCE_FAILED']]);
});

test('si falla el guardado de cláusulas del análisis conjunto no queda ninguna de ningún documento', async () => {
  await PolicyContractClause.destroy({ where: { policyId: ids.policyId } });
  const failing = jest
    .spyOn(PolicyContractClause, 'findAll')
    .mockRejectedValueOnce(new Error('fallo sintético de lectura dentro de la transacción'));
  const reply = await analyzeAll('a', ids.policyId);
  failing.mockRestore();

  expect(reply.status).toBe(500);
  expect(await PolicyContractClause.count({ where: { policyId: ids.policyId } })).toBe(0);
});

test('sin ser titular, con otro rol o sin consentimiento no se crea nada', async () => {
  const before = await counts(ids.policyId);

  expect((await analyze('b', ids.policyId, ids.certificate)).status).toBe(404);
  expect((await analyzeAll('b', ids.policyId)).status).toBe(404);
  expect((await analyze('manager', ids.policyId, ids.certificate)).status).toBe(403);
  await as('a', request(app).put('/api/privacy/consents/ai_processing')).send({ decision: 'revoked' });
  expect((await analyze('a', ids.policyId, ids.certificate)).status).toBe(403);

  expect(await counts(ids.policyId)).toEqual(before);
});

test('el titular puede registrar a mano un deducible con su cita', async () => {
  const reply = await as('a', request(app).post(clausesUrl(ids.policyId))).send({
    sourceContractDocumentId: ids.certificate,
    clauseKey: 'deducible_manual',
    clauseType: 'deductible',
    title: 'Deducible anual',
    sourcePage: 1,
    sourceQuote: 'DEDUCIBLE: Deducible anual de CRC 150000 por persona asegurada.',
  });
  expect(reply.status).toBe(201);
});
