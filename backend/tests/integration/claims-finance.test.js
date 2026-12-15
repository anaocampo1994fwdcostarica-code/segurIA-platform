// Fases 5 y 6: seguimiento, movimientos y agentes con datos sintéticos contra seguria_test.
// ADR 0034: este archivo prueba los agentes en directo; sin vaciado en segundo plano que mezcle llamadas.
process.env.AGENT_JOBS_ENABLED = 'false';
const { Op } = require('sequelize');
const request = require('supertest');
const { contextFromToken, isLegacyAgentRoute, legacyAgentCall } = require('../support/legacy-agent-calls');
const app = require('../../src/app');
const security = require('../../src/config/security');
const models = require('../../src/database/models');
const { hashPassword } = require('../../src/modules/identity-access/password.service');
const storage = require('../../src/modules/document-management/document-storage.service');
const aiSeeder = require('../../src/database/seeders/20261209000001-synthetic-ai-content');
const { withTestDatabase } = require('../support/assert-test-database');
const { deleteAuthArtifacts } = require('../support/auth-fixtures');
const { createSyntheticPdf } = require('../support/synthetic-pdf');
const { createTestUser, releaseTestAdmins } = require('../support/test-admin');

jest.setTimeout(60_000);
const DOMAIN = '@claims-finance.example.test';
const ORG_PREFIX = 'SINT-CLAIM-FIN-';
const PASSWORD = 'Frase completamente sintética 2026';
const ORIGIN = security.CORS_ALLOWED_ORIGINS[0];
let passwordHash;
let tokens;
let organization;

async function clear() {
  await releaseTestAdmins();
  await withTestDatabase(models.sequelize, async (transaction) => {
    const people = await models.User.findAll({
      where: { email: { [Op.endsWith]: DOMAIN } },
      attributes: ['id'],
      transaction,
    });
    const userIds = people.map((row) => row.id);
    const claims = await models.ClaimTracking.findAll({ where: { userId: userIds }, attributes: ['id'], transaction });
    const claimIds = claims.map((row) => row.id);
    await models.PersonalExpense.destroy({ where: { userId: userIds }, transaction });
    await models.ClaimTrackingDocument.destroy({ where: { claimTrackingId: claimIds }, transaction });
    await models.ClaimReceipt.destroy({ where: { claimTrackingId: claimIds }, transaction });
    await models.ClaimRequirement.destroy({ where: { claimTrackingId: claimIds }, transaction });
    await models.ClaimTrackingStep.destroy({ where: { claimTrackingId: claimIds }, transaction });
    await models.ClaimTracking.destroy({ where: { id: claimIds }, transaction });
    await models.ChatConversation.destroy({ where: { userId: userIds }, transaction });
    const interactionRows = await models.AiInteraction.findAll({
      where: { userId: userIds },
      attributes: ['id'],
      transaction,
    });
    const interactionIds = interactionRows.map((row) => row.id);
    await models.AiCitation.destroy({ where: { aiInteractionId: interactionIds }, transaction });
    await models.AiInteraction.destroy({ where: { id: interactionIds }, transaction });
    const policyRows = await models.Policy.findAll({
      where: { ownerUserId: userIds },
      attributes: ['id'],
      transaction,
    });
    const policyIds = policyRows.map((row) => row.id);
    const versionRows = await models.PolicyVersion.findAll({
      where: { policyId: policyIds },
      attributes: ['id'],
      transaction,
    });
    const versionIds = versionRows.map((row) => row.id);
    await models.ExtractedClause.destroy({ where: { policyVersionId: versionIds }, transaction });
    await models.PolicyVersion.destroy({ where: { policyId: policyIds }, transaction });
    await models.Policy.destroy({ where: { id: policyIds }, transaction });
    const docs = await models.Document.findAll({
      where: { uploadedByUserId: userIds },
      attributes: ['id', 'storageKey'],
      transaction,
    });
    const docIds = docs.map((row) => row.id);
    for (const row of docs) await storage.remove(row.storageKey).catch(() => {});
    await models.DocumentProcessingJob.destroy({ where: { documentId: docIds }, transaction });
    await models.Document.destroy({ where: { id: docIds }, transaction });
    await models.UserConsent.destroy({ where: { userId: userIds }, transaction });
    await deleteAuthArtifacts(transaction, userIds);
    await models.User.destroy({ where: { id: userIds }, transaction });
    const orgs = await models.Organization.findAll({
      where: { legalId: { [Op.startsWith]: ORG_PREFIX } },
      attributes: ['id'],
      transaction,
    });
    const orgIds = orgs.map((row) => row.id);
    await models.OrganizationMembership.destroy({ where: { organizationId: orgIds }, transaction });
    await models.Organization.destroy({ where: { id: orgIds }, transaction });
  });
}

async function createUser(local, role = 'insured', organizationId = null) {
  const user = await createTestUser(models.User, {
    fullName: `Persona Sintética ${local}`,
    email: `${local}${DOMAIN}`,
    passwordHash,
    role,
    status: 'active',
    emailVerifiedAt: new Date(),
  });
  if (organizationId) await models.OrganizationMembership.create({ userId: user.id, organizationId });
  return user;
}

async function tokenFor(local) {
  const response = await request(app)
    .post('/api/auth/login')
    .set('Origin', ORIGIN)
    .send({ email: `${local}${DOMAIN}`, password: PASSWORD });
  expect(response.status).toBe(200);
  return response.body.accessToken;
}

// ADR 0034: las rutas HTTP por agente se retiraron; esas llamadas invocan el servicio del agente.
const legacy = (who, method, url, body) =>
  isLegacyAgentRoute(method, url) ? legacyAgentCall(contextFromToken(tokens[who]), method, url, body) : null;
const as = (who) => ({
  get: (url) => legacy(who, 'get', url) ?? request(app).get(url).set('Authorization', `Bearer ${tokens[who]}`),
  post: (url, body) =>
    legacy(who, 'post', url, body) ?? request(app).post(url).set('Authorization', `Bearer ${tokens[who]}`).send(body),
  patch: (url, body) => request(app).patch(url).set('Authorization', `Bearer ${tokens[who]}`).send(body),
  delete: (url) => request(app).delete(url).set('Authorization', `Bearer ${tokens[who]}`),
  put: (url, body) => request(app).put(url).set('Authorization', `Bearer ${tokens[who]}`).send(body),
});

beforeAll(async () => {
  passwordHash = await hashPassword(PASSWORD);
  await clear();
  await models.sequelize.transaction((transaction) => aiSeeder.apply(models.sequelize, transaction));
  organization = await models.Organization.create({
    name: 'Aseguradora sintética de prueba',
    legalId: `${ORG_PREFIX}A`,
  });
  await Promise.all([
    createUser('titular'),
    createUser('otro-titular'),
    createUser('gestor', 'insurer_manager', organization.id),
    createUser('admin', 'platform_admin'),
  ]);
  tokens = {
    insured: await tokenFor('titular'),
    other: await tokenFor('otro-titular'),
    manager: await tokenFor('gestor'),
    admin: await tokenFor('admin'),
  };
});
afterAll(async () => {
  await clear();
  await models.sequelize.close();
});

test('flujo póliza → seguimiento → requisitos → abonos → resumen por moneda, con IDOR y roles bloqueados', async () => {
  await as('insured').put('/api/privacy/consents/ai_processing', { decision: 'granted' });
  const createdPolicy = await request(app)
    .post('/api/policies')
    .set('Authorization', `Bearer ${tokens.insured}`)
    .field('policyType', 'medical')
    .field('policyNumber', 'SINT-CLAIM-001')
    .field('currency', 'CRC')
    .field('premiumAmount', '200.10')
    .attach('file', createSyntheticPdf('Póliza médica sintética para pruebas.'), {
      filename: 'poliza.pdf',
      contentType: 'application/pdf',
    });
  expect(createdPolicy.status).toBe(201);
  const policyId = createdPolicy.body.policy.id;
  const versionId = createdPolicy.body.policy.versionId;
  expect((await as('insured').post(`/api/policies/${policyId}/versions/${versionId}/confirm`, {})).status).toBe(200);
  const clause = await models.ExtractedClause.create({
    policyVersionId: versionId,
    clauseType: 'requirement',
    title: 'Factura original',
    sectionRef: 'Sintético 1',
    pageNumber: 1,
    extractedValue: 'Requisito: factura original del servicio médico para el seguimiento sintético.',
    confirmedAt: new Date(),
  });

  const claimResponse = await as('insured').post('/api/claims', {
    policyId,
    claimType: 'reimbursement',
    title: 'Reembolso de prueba',
    eventDate: '2026-12-01',
    nextDeadline: '2026-12-20',
    amountRequested: '120.00',
    currency: 'CRC',
    externalReference: 'SINT-REF-001',
  });
  expect(claimResponse.status).toBe(201);
  const claimId = claimResponse.body.claim.id;
  expect(claimResponse.body.claim.requirements).toHaveLength(1);
  expect(claimResponse.body.claim.requirements[0]).toMatchObject({ sourceClauseId: clause.id, fulfilled: false });
  expect((await as('other').get(`/api/claims/${claimId}`)).status).toBe(404);
  expect((await as('manager').get(`/api/claims/${claimId}`)).status).toBe(403);
  expect((await as('admin').get(`/api/claims/${claimId}`)).status).toBe(403);
  expect((await as('other').patch(`/api/claims/${claimId}`, { status: 'submitted' })).status).toBe(404);
  expect((await as('insured').patch(`/api/claims/${claimId}`, { status: 'paid' })).status).toBe(409);

  const upload = await request(app)
    .post('/api/documents')
    .set('Authorization', `Bearer ${tokens.insured}`)
    .field('category', 'personal_private')
    .attach('file', createSyntheticPdf('Documento privado sintético de respaldo.'), {
      filename: 'factura.pdf',
      contentType: 'application/pdf',
    });
  expect(upload.status).toBe(201);
  const documentId = upload.body.document.id;
  const checked = await as('insured').post(`/api/ai/claims/${claimId}/document-check`, {
    items: [{ requirementClauseId: clause.id, documentId }],
  });
  expect(checked.status).toBe(200);
  expect(checked.body.status).toBe('answered');
  expect(checked.body.provided).toHaveLength(1);
  expect((await as('other').post(`/api/claims/${claimId}/documents`, { documentId })).status).toBe(404);
  // Regresión: el titular adjunta su documento y repetirlo no lo duplica.
  const documentType = await models.CatalogItem.findOne({
    where: { catalogCode: 'document_type', code: 'other', isActive: true },
  });
  expect(documentType).toBeTruthy();
  const attach = () =>
    as('insured').post(`/api/claims/${claimId}/documents`, { documentId, documentTypeItemId: documentType.id });
  expect((await attach()).status).toBeLessThan(300);
  expect((await attach()).status).toBeLessThan(300);
  expect(await models.ClaimTrackingDocument.count({ where: { claimTrackingId: claimId } })).toBe(1);
  expect(await models.ClaimTrackingDocument.findOne({ where: { claimTrackingId: claimId, documentId } })).toMatchObject(
    {
      documentTypeItemId: documentType.id,
      position: 0,
      includedInExpedient: true,
    },
  );
  expect(
    (
      await as('insured').patch(`/api/claims/${claimId}/requirements/${claimResponse.body.claim.requirements[0].id}`, {
        fulfilled: true,
      })
    ).status,
  ).toBe(200);

  const submitted = await as('insured').patch(`/api/claims/${claimId}`, {
    status: 'submitted',
    note: 'Registro sintético',
  });
  expect(submitted.body.claim.status).toBe('submitted');
  const approved = await as('insured').patch(`/api/claims/${claimId}`, {
    status: 'partially_approved',
    amountApproved: '120.00',
  });
  expect(approved.body.claim.amountApproved).toBe('120.00');
  const firstReceipt = await as('insured').post(`/api/claims/${claimId}/receipts`, {
    amount: '50.10',
    receivedOn: '2026-12-03',
    reference: 'ABONO-SINT-1',
  });
  expect(firstReceipt.status).toBe(201);
  expect(firstReceipt.body.claim.amountReceived).toBe('50.10');
  expect(
    (await as('insured').post(`/api/claims/${claimId}/receipts`, { amount: '70.01', receivedOn: '2026-12-04' })).status,
  ).toBe(400);
  const finalReceipt = await as('insured').post(`/api/claims/${claimId}/receipts`, {
    amount: '69.90',
    receivedOn: '2026-12-04',
    reference: 'ABONO-SINT-2',
  });
  expect(finalReceipt.body.claim).toMatchObject({ status: 'paid', amountReceived: '120.00' });
  expect(finalReceipt.body.claim.history.length).toBeGreaterThanOrEqual(5);

  const expense = await as('insured').post('/api/finance/expenses', {
    policyId,
    expenseType: 'premium',
    description: 'Prima sintética pagada',
    amount: '200.10',
    currency: 'CRC',
    incurredOn: '2026-12-03',
  });
  expect(expense.status).toBe(201);
  const copay = await as('insured').post('/api/finance/expenses', {
    policyId,
    claimTrackingId: claimId,
    expenseType: 'copay',
    description: 'Copago sintético',
    amount: '30.20',
    currency: 'CRC',
    incurredOn: '2026-12-03',
  });
  expect(copay.status).toBe(201);
  expect(
    (
      await as('insured').post('/api/finance/expenses', {
        policyId,
        expenseType: 'other',
        description: 'Moneda inconsistente',
        amount: '1.00',
        currency: 'USD',
        incurredOn: '2026-12-03',
      })
    ).status,
  ).toBe(400);

  const summary = await as('insured').get('/api/finance/summary?from=2026-12-01&to=2026-12-31&currency=CRC');
  expect(summary.status).toBe(200);
  expect(summary.body.summary.currencies).toEqual([
    expect.objectContaining({
      currency: 'CRC',
      expenses: '230.30',
      premiums: '200.10',
      copay: '30.20',
      reimbursementsReceived: '120.00',
    }),
  ]);
  expect(summary.body.summary.monthly).toEqual([
    expect.objectContaining({
      month: '2026-12',
      currency: 'CRC',
      expenses: '230.30',
      reimbursementsReceived: '120.00',
    }),
  ]);
  const otherSummary = await as('other').get('/api/finance/summary');
  expect(otherSummary.body.summary.currencies).toEqual([]);
  expect((await as('manager').get('/api/finance/summary')).status).toBe(403);
  expect((await as('admin').get('/api/finance/expenses')).status).toBe(403);

  const assistant = await as('insured').post(`/api/ai/claims/${claimId}/assistant`, {
    question: '¿Qué documento solicita el seguimiento?',
  });
  expect(assistant.status).toBe(200);
  expect(assistant.body).toMatchObject({ agent: 'claim_assistant', mode: 'simulated', status: 'answered' });
  expect(assistant.body.result.points[0].citations[0].id).toBe(clause.id);
  const chat = await as('insured').post('/api/ai/conversations', { policyId, versionId });
  expect(chat.status).toBe(201);
  const chatReply = await as('insured').post(`/api/ai/conversations/${chat.body.conversation.id}/messages`, {
    message: '¿Cómo sigo mi reembolso?',
  });
  expect(chatReply.body.reply).toMatchObject({ route: 'claim_assistant', mode: 'simulated' });
  const insights = await as('insured').get('/api/ai/financial-insights?currency=CRC');
  expect(insights.body).toMatchObject({
    mode: 'simulated',
    metrics: { currencies: [expect.objectContaining({ reimbursementsReceived: '120.00' })] },
  });
  // ADR 0034: el catálogo de agentes se retiró; los resultados se leen en las rutas de negocio.
  expect((await as('insured').get('/api/ai/agents')).status).toBe(404);
  expect((await as('insured').get(`/api/claims/${claimId}/insights`)).status).toBe(200);

  const exported = await as('insured').get('/api/privacy/export');
  expect(exported.body).toMatchObject({
    format: 'seguria.personal-data.v2',
    claimTrackings: [expect.objectContaining({ id: claimId, amountReceived: '120.00' })],
    financialMovements: [
      expect.objectContaining({ amount: '200.10', expenseType: 'premium' }),
      expect.objectContaining({ amount: '30.20', expenseType: 'copay' }),
    ],
  });
  expect(exported.body.policies[0].versions[0].clauses).toEqual([expect.objectContaining({ id: clause.id })]);
  expect(exported.body.documents.some((item) => item.id === documentId)).toBe(true);
  expect(exported.body.aiInteractions.some((item) => item.agent === 'claim_assistant')).toBe(true);
  expect(exported.body.conversations).toHaveLength(1);
  expect(JSON.stringify(exported.body)).not.toContain('passwordHash');
  expect(JSON.stringify(exported.body)).not.toContain(PASSWORD);
  expect((await as('other').delete(`/api/claims/${claimId}/expedient/documents/${documentId}`)).status).toBe(404);
  const unlinked = await as('insured').delete(`/api/claims/${claimId}/expedient/documents/${documentId}`);
  expect(unlinked.status).toBe(200);
  expect(await models.ClaimTrackingDocument.count({ where: { claimTrackingId: claimId, documentId } })).toBe(0);
  expect(await models.Document.findByPk(documentId)).not.toBeNull();
});
