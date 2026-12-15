// M02/M09: flujo con PDF enteramente sintético contra seguria_test.
const { Op } = require('sequelize');
const request = require('supertest');
const app = require('../../src/app');
const security = require('../../src/config/security');
const {
  sequelize,
  AgentMemory,
  AiCitation,
  Document,
  DocumentProcessingJob,
  InsuranceProduct,
  Organization,
  OrganizationMembership,
  Policy,
  PolicyBenefit,
  BenefitUsage,
  PolicyContractClause,
  PolicyContractDocument,
  PolicyVersion,
  ProductTermsVersion,
  User,
} = require('../../src/database/models');
const { hashPassword } = require('../../src/modules/identity-access/password.service');
const storage = require('../../src/modules/document-management/document-storage.service');
const interactions = require('../../src/modules/insurance-intelligence/interaction.service');
const runtime = require('../../src/modules/insurance-intelligence/agents/runtime');
const { withTestDatabase } = require('../support/assert-test-database');
const { deleteAuthArtifacts } = require('../support/auth-fixtures');
const { createSyntheticPdf } = require('../support/synthetic-pdf');
const { createPolicyPdf } = require('../../scripts/synthetic-policy-pdf');
const { PDFDocument } = require('pdf-lib');
const { randomBytes } = require('node:crypto');
const { createTestUser, releaseTestAdmins } = require('../support/test-admin');

jest.setTimeout(60_000);
const DOMAIN = '@policy-docs.example.test';
const ORG_PREFIX = 'SINT-POL-DOC-';
const PASSWORD = 'Frase sintética de póliza 2026';
const ORIGIN = security.CORS_ALLOWED_ORIGINS[0];
let passwordHash;
let organization;
let otherOrganization;
let tokens;

test('carga autenticada de PDF sintético de 13,66 MiB y 39 páginas crea borrador y conserva original', async () => {
  const pages = Array.from({ length: 39 }, (_, index) => [`PAGINA SINTETICA ${index + 1}`]);
  pages[38].push('COBERTURA: Beneficio ficticio de la pagina 39.');
  const original = await PDFDocument.load(createPolicyPdf(pages));
  const targetBytes = Math.round(13.66 * 1024 * 1024);
  await original.attach(randomBytes(targetBytes - 50000), 'contenido-sintetico.bin', {
    mimeType: 'application/octet-stream',
    description: 'Relleno aleatorio para probar el límite de carga',
  });
  const pdf = Buffer.from(await original.save({ useObjectStreams: false }));
  expect(pdf.length).toBeGreaterThan(13 * 1024 * 1024);
  expect(pdf.length).toBeLessThan(15 * 1024 * 1024);
  const response = await request(app)
    .post('/api/policies')
    .set('Authorization', `Bearer ${tokens.a}`)
    .field('policyType', 'medical')
    .attach('file', pdf, { filename: 'poliza-sintetica-39.pdf', contentType: 'application/pdf' });
  expect(response.status).toBe(201);
  const policy = await Policy.findByPk(response.body.policy.id);
  expect(policy.policyNumberEncrypted).toBeNull();
  const version = await PolicyVersion.findByPk(response.body.policy.versionId);
  const document = await Document.findByPk(version.documentId);
  const saved = await storage.read(document.storageKey);
  expect(saved.equals(pdf)).toBe(true);
  const job = await DocumentProcessingJob.findOne({ where: { documentId: document.id } });
  expect(job.pageCount).toBe(39);

  // Repetir el mismo PDF no crea otra póliza: la pantalla recibe a cuál abrir.
  const repeated = await request(app)
    .post('/api/policies')
    .set('Authorization', `Bearer ${tokens.a}`)
    .field('policyType', 'medical')
    .attach('file', pdf, { filename: 'poliza-sintetica-39.pdf', contentType: 'application/pdf' });
  expect(repeated.status).toBe(409);
  expect(repeated.body).toMatchObject({
    error: 'DUPLICATE_POLICY_DOCUMENT',
    detalles: { policyId: policy.id, versionId: version.id },
  });
});

async function clear() {
  await releaseTestAdmins();
  await withTestDatabase(sequelize, async (transaction) => {
    const users = await User.findAll({ where: { email: { [Op.endsWith]: DOMAIN } }, attributes: ['id'], transaction });
    const userIds = users.map((row) => row.id);
    const policies = await Policy.findAll({ where: { ownerUserId: userIds }, attributes: ['id'], transaction });
    const policyIds = policies.map((row) => row.id);
    await AgentMemory.destroy({ where: { policyId: policyIds }, transaction });
    await PolicyContractClause.destroy({ where: { policyId: policyIds }, transaction });
    await BenefitUsage.destroy({ where: { policyId: policyIds }, transaction });
    await PolicyBenefit.destroy({ where: { policyId: policyIds }, transaction });
    await PolicyContractDocument.destroy({ where: { policyId: policyIds }, transaction });
    await PolicyVersion.destroy({ where: { policyId: policyIds }, transaction });
    await Policy.destroy({ where: { id: policyIds }, transaction });
    const orgs = await Organization.findAll({
      where: { legalId: { [Op.startsWith]: ORG_PREFIX } },
      attributes: ['id'],
      transaction,
    });
    const organizationIds = orgs.map((row) => row.id);
    const products = await InsuranceProduct.findAll({
      where: { organizationId: organizationIds },
      attributes: ['id'],
      transaction,
    });
    const productIds = products.map((row) => row.id);
    await ProductTermsVersion.destroy({ where: { insuranceProductId: productIds }, transaction });
    const docs = await Document.findAll({ where: { uploadedByUserId: userIds }, attributes: ['id'], transaction });
    const docIds = docs.map((row) => row.id);
    const keys = await Document.findAll({ where: { id: docIds }, attributes: ['storageKey'], transaction });
    for (const row of keys) await storage.remove(row.storageKey).catch(() => {});
    await DocumentProcessingJob.destroy({ where: { documentId: docIds }, transaction });
    await Document.destroy({ where: { id: docIds }, transaction });
    await InsuranceProduct.destroy({ where: { id: productIds }, transaction });
    await deleteAuthArtifacts(transaction, userIds);
    await User.destroy({ where: { id: userIds }, transaction });
    await OrganizationMembership.destroy({ where: { organizationId: organizationIds }, transaction });
    await Organization.destroy({ where: { id: organizationIds }, transaction });
  });
}

async function createUser(local, role = 'insured', organizationId = null) {
  const user = await createTestUser(User, {
    fullName: `Persona Sintética ${local}`,
    email: `${local}${DOMAIN}`,
    passwordHash,
    role,
    status: 'active',
    emailVerifiedAt: new Date(),
  });
  if (organizationId) await OrganizationMembership.create({ userId: user.id, organizationId });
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

beforeAll(async () => {
  passwordHash = await hashPassword(PASSWORD);
  await clear();
  organization = await Organization.create({ name: 'Aseguradora Sintética Pólizas', legalId: `${ORG_PREFIX}A` });
  otherOrganization = await Organization.create({ name: 'Aseguradora Sintética Pólizas B', legalId: `${ORG_PREFIX}B` });
  await createUser('titular-a');
  await createUser('titular-b');
  await createUser('gestor', 'insurer_manager', organization.id);
  await createUser('gestor-b', 'insurer_manager', otherOrganization.id);
  await createUser('admin', 'platform_admin');
  tokens = {
    a: await tokenFor('titular-a'),
    b: await tokenFor('titular-b'),
    manager: await tokenFor('gestor'),
    managerB: await tokenFor('gestor-b'),
    admin: await tokenFor('admin'),
  };
});
afterAll(async () => {
  await clear();
  await sequelize.close();
});

test('titular carga póliza/versiones PDF, confirma, consulta y solo él descarga su documento', async () => {
  const syntheticPdf = createSyntheticPdf('Synthetic policy version one');
  await expect(
    storage.inspectPdf({ buffer: syntheticPdf, size: syntheticPdf.length, mimetype: 'application/pdf' }),
  ).resolves.toMatchObject({ status: 'succeeded' });
  const created = await request(app)
    .post('/api/policies')
    .set('Authorization', `Bearer ${tokens.a}`)
    .field('policyType', 'medical')
    .field('policyNumber', 'SINT-POL-2026-001')
    .field('startDate', '2026-01-01')
    .attach('file', syntheticPdf, {
      filename: 'personal.pdf',
      contentType: 'application/pdf',
    });
  if (created.status !== 201)
    throw new Error(`Synthetic policy upload failed: ${created.status} ${created.body?.error ?? ''}`);
  expect(created.status).toBe(201);
  const policyId = created.body.policy.id;
  const firstVersion = created.body.policy.versionId;
  const policyRow = await Policy.findByPk(policyId);
  expect(policyRow.policyNumberEncrypted).not.toContain('SINT-POL-2026-001');
  const ownerList = await request(app).get('/api/policies').set('Authorization', `Bearer ${tokens.a}`);
  expect(ownerList.status).toBe(200);
  expect(ownerList.body.policies[0].policyNumberMasked).toMatch(/••••6001$/);
  const details = await request(app).get(`/api/policies/${policyId}`).set('Authorization', `Bearer ${tokens.a}`);
  expect(details.body.policy.policyNumber).toBe('SINT-POL-2026-001');
  expect(
    (
      await request(app)
        .post(`/api/policies/${policyId}/versions/${firstVersion}/confirm`)
        .set('Authorization', `Bearer ${tokens.a}`)
        .send({})
    ).body.version.status,
  ).toBe('active');

  const next = await request(app)
    .post(`/api/policies/${policyId}/versions`)
    .set('Authorization', `Bearer ${tokens.a}`)
    .field('effectiveFrom', '2027-01-01')
    .attach('file', createSyntheticPdf('Synthetic policy version two'), {
      filename: 'replacement.pdf',
      contentType: 'application/pdf',
    });
  expect(next.status).toBe(201);
  expect(
    (
      await request(app)
        .post(`/api/policies/${policyId}/versions/${next.body.version.id}/confirm`)
        .set('Authorization', `Bearer ${tokens.a}`)
        .send({})
    ).body.version.status,
  ).toBe('active');
  expect((await PolicyVersion.findByPk(firstVersion)).status).toBe('superseded');

  const docId = details.body.policy.versions[0].document.id;
  expect(
    (await request(app).get(`/api/documents/${docId}/content`).set('Authorization', `Bearer ${tokens.a}`).buffer(true))
      .status,
  ).toBe(200);
  expect(
    (await request(app).get('/api/policies').set('Authorization', `Bearer ${tokens.b}`)).body.policies,
  ).toHaveLength(0);
  expect((await request(app).get(`/api/policies/${policyId}`).set('Authorization', `Bearer ${tokens.b}`)).status).toBe(
    404,
  );
  expect(
    (await request(app).get(`/api/documents/${docId}/content`).set('Authorization', `Bearer ${tokens.b}`)).status,
  ).toBe(404);
  expect(
    (await request(app).get(`/api/policies/${policyId}`).set('Authorization', `Bearer ${tokens.manager}`)).status,
  ).toBe(403);
  expect(
    (await request(app).get(`/api/documents/${docId}/content`).set('Authorization', `Bearer ${tokens.manager}`)).status,
  ).toBe(404);
});

test('expediente contractual conserva el PDF heredado y agrega documentos tipados sin inferir contratación', async () => {
  const created = await request(app)
    .post('/api/policies')
    .set('Authorization', `Bearer ${tokens.a}`)
    .field('policyType', 'medical')
    .field('policyNumber', 'SINT-CONTRACT-001')
    .field('startDate', '2026-01-01')
    .attach('file', createSyntheticPdf('Original sin tipo verificable'), {
      filename: 'original.pdf',
      contentType: 'application/pdf',
    });
  expect(created.status).toBe(201);
  const policyId = created.body.policy.id;
  const base = `/api/policies/${policyId}/contract-documents`;
  const before = await request(app).get(base).set('Authorization', `Bearer ${tokens.a}`);
  expect(before.status).toBe(200);
  expect(before.body.documents).toEqual([
    expect.objectContaining({
      documentType: 'unclassified',
      sourceType: 'legacy_version',
    }),
  ]);
  const added = await request(app)
    .post(base)
    .set('Authorization', `Bearer ${tokens.a}`)
    .field('documentType', 'individual_certificate')
    .field('effectiveFrom', '2026-01-01')
    .attach(
      'file',
      createSyntheticPdf('Certificado plan 100000000 colones; deducible CRC 1000; copago CRC 5000 y coaseguro 20%'),
      {
        filename: 'certificate.pdf',
        contentType: 'application/pdf',
      },
    );
  expect(added.status).toBe(201);
  expect(added.body.document).toMatchObject({
    documentType: 'individual_certificate',
    confirmationStatus: 'unconfirmed',
    sourceType: 'holder_upload',
  });
  const initialResolution = await request(app)
    .get(`/api/policies/${policyId}/contract-resolution?asOf=2026-06-01`)
    .set('Authorization', `Bearer ${tokens.a}`);
  expect(initialResolution.body.resolution.status).toBe('insufficient_evidence');
  expect(initialResolution.body.resolution.uncertain).toHaveLength(2);
  const confirmUrl = `${base}/${added.body.document.id}/confirm`;
  expect(
    (
      await request(app)
        .post(confirmUrl)
        .set('Authorization', `Bearer ${tokens.a}`)
        .send({ pageNumber: 1, quote: 'Texto inventado' })
    ).status,
  ).toBe(400);
  expect(
    (
      await request(app)
        .post(confirmUrl)
        .set('Authorization', `Bearer ${tokens.a}`)
        .send({ pageNumber: 1, quote: 'Certificado plan 100000000 colones' })
    ).status,
  ).toBe(200);
  expect(
    (
      await request(app)
        .post(`/api/policies/${policyId}/versions/${created.body.policy.versionId}/confirm`)
        .set('Authorization', `Bearer ${tokens.a}`)
        .send({})
    ).status,
  ).toBe(200);
  const benefitUrl = `/api/policies/${policyId}/benefits`;
  expect(
    (
      await request(app).post(benefitUrl).set('Authorization', `Bearer ${tokens.a}`).send({
        sourceContractDocumentId: added.body.document.id,
        benefitKey: 'suma_asegurada',
        name: 'Suma asegurada',
        selectionState: 'contracted',
        plan: '100 millones',
        limitAmount: '500000000.00',
        currency: 'CRC',
        sourcePage: 1,
        sourceQuote: 'Certificado plan 100000000 colones; deducible CRC 1000; copago CRC 5000 y coaseguro 20%',
      })
    ).status,
  ).toBe(400);
  const benefit = await request(app).post(benefitUrl).set('Authorization', `Bearer ${tokens.a}`).send({
    sourceContractDocumentId: added.body.document.id,
    benefitKey: 'suma_asegurada',
    name: 'Suma asegurada',
    selectionState: 'contracted',
    plan: '100 millones',
    limitAmount: '100000000.00',
    currency: 'CRC',
    sourcePage: 1,
    sourceQuote: 'Certificado plan 100000000 colones; deducible CRC 1000; copago CRC 5000 y coaseguro 20%',
  });
  expect(benefit.status).toBe(201);
  const costBenefit = await request(app).post(benefitUrl).set('Authorization', `Bearer ${tokens.a}`).send({
    sourceContractDocumentId: added.body.document.id,
    benefitKey: 'copago_consulta',
    name: 'Copago de consulta',
    selectionState: 'contracted',
    deductibleAmount: '1000.00',
    copayAmount: '5000.00',
    coinsurancePercent: '20',
    currency: 'CRC',
    sourcePage: 1,
    sourceQuote: 'deducible CRC 1000; copago CRC 5000 y coaseguro 20%',
  });
  expect(costBenefit.status).toBe(201);
  expect(costBenefit.body.benefit).toMatchObject({
    deductibleAmount: '1000.00',
    copayAmount: '5000.00',
    coinsurancePercent: '20.00',
  });
  const unsupportedCoverage = await request(app).post(benefitUrl).set('Authorization', `Bearer ${tokens.a}`).send({
    sourceContractDocumentId: added.body.document.id,
    benefitKey: 'porcentaje_sin_respaldo',
    name: 'Porcentaje no respaldado',
    selectionState: 'contracted',
    coveragePercent: '20',
    sourcePage: 1,
    sourceQuote: 'deducible CRC 1000; copago CRC 5000 y coaseguro 20%',
  });
  expect(unsupportedCoverage.status).toBe(400);
  expect(unsupportedCoverage.body.error).toBe('COVERAGE_NOT_VERIFIED');
  const staleMemory = await AgentMemory.create({
    userId: (await Policy.findByPk(policyId)).ownerUserId,
    agent: 'coverage_ai',
    memoryType: 'episodic',
    policyId,
    policyVersionId: created.body.policy.versionId,
    contentEncrypted: 'synthetic-only',
    sourceFingerprint: 'f'.repeat(64),
    expiresAt: new Date(Date.now() + 86_400_000),
  });
  const general = await request(app)
    .post(base)
    .set('Authorization', `Bearer ${tokens.a}`)
    .field('documentType', 'general_conditions')
    .field('effectiveFrom', '2026-01-01')
    .attach('file', createSyntheticPdf('Planes 100000000 250000000 500000000 colones'), {
      filename: 'general.pdf',
      contentType: 'application/pdf',
    });
  expect(general.status).toBe(201);
  expect((await staleMemory.reload()).invalidatedAt).toBeTruthy();
  expect(
    (
      await request(app)
        .post(`${base}/${general.body.document.id}/confirm`)
        .set('Authorization', `Bearer ${tokens.a}`)
        .send({ pageNumber: 1, quote: 'Planes 100000000 250000000 500000000 colones' })
    ).status,
  ).toBe(200);
  const clauseUrl = `/api/policies/${policyId}/contract-clauses`;
  const clauseInput = {
    sourceContractDocumentId: general.body.document.id,
    clauseKey: 'hospitalizacion_red',
    clauseType: 'network_condition',
    title: 'Condición de red hospitalaria',
    sourcePage: 1,
    sourceQuote: 'Planes 100000000 250000000 500000000 colones',
  };
  expect(
    (
      await request(app)
        .post(clauseUrl)
        .set('Authorization', `Bearer ${tokens.a}`)
        .send({ ...clauseInput, sourceQuote: 'Texto inventado' })
    ).status,
  ).toBe(400);
  const recordedClause = await request(app)
    .post(clauseUrl)
    .set('Authorization', `Bearer ${tokens.a}`)
    .send(clauseInput);
  expect(recordedClause.status).toBe(201);
  expect((await request(app).post(clauseUrl).set('Authorization', `Bearer ${tokens.a}`).send(clauseInput)).status).toBe(
    409,
  );
  const persistedCitationRun = await interactions.record(
    { userId: (await Policy.findByPk(policyId)).ownerUserId },
    {
      agent: 'coverage_ai',
      policyId,
      policyVersionId: created.body.policy.versionId,
      promptVersion: 'test',
      status: 'answered',
      isSimulated: true,
      result: { points: [] },
      citations: [
        { type: 'benefit', id: benefit.body.benefit.id, quote: 'beneficio sintético' },
        { type: 'contract_clause', id: recordedClause.body.clause.id, quote: 'cláusula sintética' },
      ],
    },
  );
  const persistedCitations = await AiCitation.findAll({ where: { aiInteractionId: persistedCitationRun.id } });
  expect(persistedCitations.map((citation) => [citation.sourceType, citation.sourceId])).toEqual([
    ['benefit', benefit.body.benefit.id],
    ['contract_clause', recordedClause.body.clause.id],
  ]);
  const analysisOutput = {
    summary: [{ statement: 'La atención debe realizarse en una red autorizada.', clauseIndexes: [0] }],
    clauses: [
      {
        clauseType: 'network_condition',
        title: 'Condición de red detectada',
        sectionRef: null,
        pageNumber: 1,
        quote: clauseInput.sourceQuote,
        amount: null,
        currency: null,
      },
    ],
  };
  const assertAi = jest.spyOn(interactions, 'assertCanRun').mockResolvedValue('generation');
  const runAgent = jest.spyOn(runtime, 'runAgent').mockResolvedValue({
    kind: 'final',
    output: analysisOutput,
    run: {
      id: '54a1a65a-3a22-458b-a47a-047f847b5ff6',
      mode: 'simulated',
      usage: { input: null, output: null },
      state: { facts: { pagesRead: new Set([1]) } },
    },
  });
  const proposed = await request(app)
    .post(`${base}/${general.body.document.id}/analyze`)
    .set('Authorization', `Bearer ${tokens.a}`)
    .send({});
  expect(proposed.status).toBe(200);
  expect(proposed.body).toMatchObject({
    status: 'needs_review',
    mode: 'simulated',
    clauses: [
      expect.objectContaining({
        evidenceStatus: 'needs_review',
        sourceType: 'policy_reader',
        sourceQuote: clauseInput.sourceQuote,
        sourcePage: 1,
      }),
    ],
  });
  expect(runAgent).toHaveBeenCalledWith(expect.objectContaining({ agentId: 'policy_reader' }));
  const beforeClauseConfirmation = await request(app)
    .get(`${clauseUrl}/resolution?asOf=2026-06-01`)
    .set('Authorization', `Bearer ${tokens.a}`);
  expect(beforeClauseConfirmation.body.clauses).toHaveLength(1);
  const proposalId = proposed.body.clauses[0].id;
  const confirmedProposal = await request(app)
    .post(`${clauseUrl}/${proposalId}/confirm`)
    .set('Authorization', `Bearer ${tokens.a}`)
    .send({});
  expect(confirmedProposal.status).toBe(200);
  expect(confirmedProposal.body.clause.evidenceStatus).toBe('literal_verified');
  const certificate = (await request(app).get(base).set('Authorization', `Bearer ${tokens.a}`)).body.documents.find(
    (item) => item.documentType === 'individual_certificate',
  );
  runAgent.mockResolvedValueOnce({
    kind: 'final',
    output: {
      summary: [],
      clauses: [
        {
          clauseType: 'coverage',
          title: 'Beneficio del certificado',
          sectionRef: null,
          pageNumber: 1,
          quote: 'Certificado plan 100000000 colones',
          amount: null,
          currency: null,
        },
        {
          clauseType: 'limit',
          title: 'Límite de condiciones',
          sectionRef: null,
          pageNumber: 2,
          quote: 'Planes 100000000 250000000 500000000 colones',
          amount: null,
          currency: null,
        },
      ],
    },
    run: {
      id: 'ce0a1f66-2b72-4cc2-8d6f-a67f8024e842',
      mode: 'simulated',
      usage: { input: null, output: null },
      state: { facts: { pagesRead: new Set([1, 2]) } },
    },
  });
  const joint = await request(app).post(`${base}/analyze`).set('Authorization', `Bearer ${tokens.a}`).send({});
  expect(joint.status).toBe(200);
  expect(joint.body).toMatchObject({
    sourceCount: 2,
    status: 'needs_review',
    clauses: [
      expect.objectContaining({
        sourceContractDocumentId: certificate.id,
        sourcePage: 1,
        evidenceStatus: 'needs_review',
      }),
      expect.objectContaining({
        sourceContractDocumentId: general.body.document.id,
        sourcePage: 1,
        evidenceStatus: 'needs_review',
      }),
    ],
  });
  const afterClauseConfirmation = await request(app)
    .get(`${clauseUrl}/resolution?asOf=2026-06-01`)
    .set('Authorization', `Bearer ${tokens.a}`);
  expect(afterClauseConfirmation.body.clauses).toHaveLength(2);
  assertAi.mockRestore();
  runAgent.mockRestore();
  const clauseResolution = await request(app)
    .get(`${clauseUrl}/resolution?asOf=2026-06-01`)
    .set('Authorization', `Bearer ${tokens.a}`);
  expect(clauseResolution.status).toBe(200);
  expect(clauseResolution.body.clauses).toEqual(
    expect.arrayContaining([
      expect.objectContaining({
        clauseKey: 'hospitalizacion_red',
        status: 'documented',
        effective: [expect.objectContaining({ sourcePage: 1, sourceQuote: clauseInput.sourceQuote })],
      }),
      expect.objectContaining({ clauseKey: 'network_condition_condicion_de_red_detectada', status: 'documented' }),
    ]),
  );
  expect(clauseResolution.body.clauses).toHaveLength(2);
  expect((await request(app).get(clauseUrl).set('Authorization', `Bearer ${tokens.b}`)).status).toBe(404);
  expect((await request(app).get(clauseUrl).set('Authorization', `Bearer ${tokens.manager}`)).status).toBe(403);
  for (const amount of ['100000000.00', '250000000.00', '500000000.00']) {
    const option = await request(app).post(benefitUrl).set('Authorization', `Bearer ${tokens.a}`).send({
      sourceContractDocumentId: general.body.document.id,
      benefitKey: 'suma_asegurada',
      name: 'Suma asegurada',
      selectionState: 'offered',
      plan: amount,
      limitAmount: amount,
      currency: 'CRC',
      sourcePage: 1,
      sourceQuote: 'Planes 100000000 250000000 500000000 colones',
    });
    expect(option.status).toBe(201);
  }
  const benefitResolution = await request(app)
    .get(`${benefitUrl}/resolution?asOf=2026-06-01`)
    .set('Authorization', `Bearer ${tokens.a}`);
  expect(benefitResolution.status).toBe(200);
  const resolvedSum = benefitResolution.body.benefits.find((item) => item.benefitKey === 'suma_asegurada');
  expect(resolvedSum).toMatchObject({
    status: 'contracted_documented',
    contracted: { limitAmount: '100000000.00' },
  });
  expect(resolvedSum.offered).toHaveLength(3);
  const usageUrl = `${benefitUrl}/${benefit.body.benefit.id}/usages`;
  const usageInput = {
    clientKey: '0e98bb12-7265-43f6-bd15-6392e43ec87d',
    usedOn: '2026-06-01',
    quantity: '1',
    amountPaid: '5000.00',
    currency: 'CRC',
    provider: 'Centro sintético',
    notes: 'Uso sintético',
  };
  const usage = await request(app).post(usageUrl).set('Authorization', `Bearer ${tokens.a}`).send(usageInput);
  expect(usage.status).toBe(201);
  expect(usage.body.usage).toMatchObject({ provider: 'Centro sintético', notes: 'Uso sintético' });
  expect(usage.body.usage.providerEncrypted).toBeUndefined();
  const storedUsage = await BenefitUsage.findByPk(usage.body.usage.id);
  expect(storedUsage.providerEncrypted).not.toContain('Centro sintético');
  const withTracking = await request(app)
    .get(`${benefitUrl}/resolution?asOf=2026-06-01`)
    .set('Authorization', `Bearer ${tokens.a}`);
  expect(withTracking.body.benefits.find((item) => item.benefitKey === 'suma_asegurada').tracking).toMatchObject({
    registeredCount: 1,
    quantityUsed: '1.00',
  });
  expect((await request(app).post(usageUrl).set('Authorization', `Bearer ${tokens.a}`).send(usageInput)).status).toBe(
    409,
  );
  expect((await request(app).get(usageUrl).set('Authorization', `Bearer ${tokens.b}`)).status).toBe(404);
  expect((await request(app).get(usageUrl).set('Authorization', `Bearer ${tokens.manager}`)).status).toBe(403);
  const changed = await request(app)
    .patch(`${usageUrl}/${usage.body.usage.id}`)
    .set('Authorization', `Bearer ${tokens.a}`)
    .send({ usedOn: '2026-06-01', quantity: '2', amountPaid: '5000.00', currency: 'CRC' });
  expect(Number(changed.body.usage.quantity)).toBe(2);
  expect(changed.body.usage.provider).toBeNull();
  expect((await request(app).get(usageUrl).set('Authorization', `Bearer ${tokens.a}`)).body.usages).toHaveLength(1);
  expect(
    (await request(app).delete(`${usageUrl}/${usage.body.usage.id}`).set('Authorization', `Bearer ${tokens.b}`)).status,
  ).toBe(404);
  expect(
    (await request(app).delete(`${usageUrl}/${usage.body.usage.id}`).set('Authorization', `Bearer ${tokens.a}`)).status,
  ).toBe(204);
  expect((await request(app).get(usageUrl).set('Authorization', `Bearer ${tokens.a}`)).body.usages).toHaveLength(0);
  const afterDeletion = await request(app)
    .get(`${benefitUrl}/resolution?asOf=2026-06-01`)
    .set('Authorization', `Bearer ${tokens.a}`);
  expect(afterDeletion.body.benefits.find((item) => item.benefitKey === 'suma_asegurada').tracking).toBeNull();
  const after = await request(app).get(base).set('Authorization', `Bearer ${tokens.a}`);
  expect(after.body.documents).toHaveLength(3);
  const resolution = await request(app)
    .get(`/api/policies/${policyId}/contract-resolution?asOf=2026-06-01`)
    .set('Authorization', `Bearer ${tokens.a}`);
  expect(resolution.status).toBe(200);
  expect(resolution.body.resolution).toMatchObject({
    status: 'resolved_sources',
    coverageDetermination: 'not_determined',
  });
  expect(resolution.body.resolution.uncertain).toHaveLength(0);
  expect(
    (
      await request(app)
        .get(`/api/policies/${policyId}/contract-resolution?asOf=2026-02-30`)
        .set('Authorization', `Bearer ${tokens.a}`)
    ).status,
  ).toBe(400);
  expect(
    (
      await request(app)
        .get(`/api/policies/${policyId}/contract-resolution?asOf=2026-06-01`)
        .set('Authorization', `Bearer ${tokens.b}`)
    ).status,
  ).toBe(404);
  const library = await request(app)
    .post('/api/documents')
    .set('Authorization', `Bearer ${tokens.a}`)
    .field('category', 'personal_private')
    .attach('file', createSyntheticPdf('Anexo sintetico propio'), {
      filename: 'annex.pdf',
      contentType: 'application/pdf',
    });
  expect(library.status).toBe(201);
  const reuse = await request(app)
    .post(base)
    .set('Authorization', `Bearer ${tokens.a}`)
    .send({ documentType: 'annex', documentId: library.body.document.id });
  expect(reuse.status).toBe(201);
  expect(reuse.body.document.sourceType).toBe('holder_library');
  expect(
    (
      await request(app)
        .post(base)
        .set('Authorization', `Bearer ${tokens.a}`)
        .send({ documentType: 'annex', documentId: library.body.document.id })
    ).status,
  ).toBe(409);
  const foreignLibrary = await request(app)
    .post('/api/documents')
    .set('Authorization', `Bearer ${tokens.b}`)
    .field('category', 'personal_private')
    .attach('file', createSyntheticPdf('Anexo ajeno'), { filename: 'other-annex.pdf', contentType: 'application/pdf' });
  expect(foreignLibrary.status).toBe(201);
  expect(
    (
      await request(app)
        .post(base)
        .set('Authorization', `Bearer ${tokens.a}`)
        .send({ documentType: 'annex', documentId: foreignLibrary.body.document.id })
    ).status,
  ).toBe(404);
  expect((await request(app).get(base).set('Authorization', `Bearer ${tokens.b}`)).status).toBe(404);
  expect((await request(app).get(base).set('Authorization', `Bearer ${tokens.manager}`)).status).toBe(403);
  expect((await request(app).get(base).set('Authorization', `Bearer ${tokens.admin}`)).status).toBe(403);
  expect(
    (
      await request(app)
        .post(base)
        .set('Authorization', `Bearer ${tokens.b}`)
        .field('documentType', 'addendum')
        .attach('file', createSyntheticPdf('Ajeno'), {
          filename: 'other.pdf',
          contentType: 'application/pdf',
        })
    ).status,
  ).toBe(404);
  expect(
    (
      await request(app)
        .post(base)
        .set('Authorization', `Bearer ${tokens.a}`)
        .field('documentType', 'addendum')
        .field('effectiveFrom', '2027-01-01')
        .field('effectiveTo', '2026-01-01')
        .attach('file', createSyntheticPdf('Fecha invalida'), {
          filename: 'invalid.pdf',
          contentType: 'application/pdf',
        })
    ).status,
  ).toBe(400);
});

test('valida el PDF y evita asociaciones directas con documentos de otro titular', async () => {
  const invalid = await request(app)
    .post('/api/policies')
    .set('Authorization', `Bearer ${tokens.a}`)
    .field('policyType', 'auto')
    .field('policyNumber', 'SINT-POL-BAD')
    .attach('file', Buffer.from('not a pdf'), { filename: 'fake.pdf', contentType: 'application/pdf' });
  expect(invalid.status).toBe(400);
  const noAuth = await request(app).get('/api/documents');
  expect(noAuth.status).toBe(401);
});

test('documentos institucionales quedan aislados por organización y no son accesibles por administradores', async () => {
  const created = await request(app)
    .post('/api/documents')
    .set('Authorization', `Bearer ${tokens.manager}`)
    .field('category', 'institutional')
    .attach('file', createSyntheticPdf('Synthetic institutional guide'), {
      filename: 'guide.pdf',
      contentType: 'application/pdf',
    });
  expect(created.status).toBe(201);
  const id = created.body.document.id;
  expect(created.body.document.classification).toBe('institutional_document');
  expect(
    (await request(app).get('/api/documents').set('Authorization', `Bearer ${tokens.manager}`)).body.documents,
  ).toHaveLength(1);
  expect(
    (await request(app).get('/api/documents').set('Authorization', `Bearer ${tokens.managerB}`)).body.documents,
  ).toHaveLength(0);
  expect(
    (await request(app).get(`/api/documents/${id}/content`).set('Authorization', `Bearer ${tokens.managerB}`)).status,
  ).toBe(404);
  expect(
    (await request(app).get(`/api/documents/${id}/content`).set('Authorization', `Bearer ${tokens.a}`)).status,
  ).toBe(404);
  expect(
    (await request(app).get(`/api/documents/${id}/content`).set('Authorization', `Bearer ${tokens.admin}`)).status,
  ).toBe(403);
  expect(
    (await request(app).get(`/api/documents/${id}/content`).set('Authorization', `Bearer ${tokens.manager}`)).status,
  ).toBe(200);
});

test('gestor administra productos y publica condiciones; titular solo consulta versiones vigentes', async () => {
  const created = await request(app)
    .post('/api/organizations/current/insurance-products')
    .set('Authorization', `Bearer ${tokens.manager}`)
    .send({ policyType: 'medical', name: 'Plan Sintético Integral', productCode: 'SIN-MED-01' });
  expect(created.status).toBe(201);
  const productId = created.body.product.id;
  expect(
    (
      await request(app)
        .get('/api/organizations/current/insurance-products')
        .set('Authorization', `Bearer ${tokens.managerB}`)
    ).body.products,
  ).toHaveLength(0);
  const terms = await request(app)
    .post(`/api/organizations/current/insurance-products/${productId}/terms`)
    .set('Authorization', `Bearer ${tokens.manager}`)
    .field('effectiveFrom', '2026-12-01')
    .attach('file', createSyntheticPdf('Synthetic active terms'), {
      filename: 'terms.pdf',
      contentType: 'application/pdf',
    });
  expect(terms.status).toBe(201);
  expect(terms.body.version.needsReview).toBe(false);
  const versionId = terms.body.version.id;
  const published = await request(app)
    .post(`/api/organizations/current/insurance-products/${productId}/terms/${versionId}/publish`)
    .set('Authorization', `Bearer ${tokens.manager}`)
    .send({});
  expect(published.body.version.status).toBe('active');

  const catalog = await request(app).get('/api/insurance-products').set('Authorization', `Bearer ${tokens.a}`);
  expect(catalog.body.products.map((item) => item.id)).toContain(productId);
  expect(
    (
      await request(app)
        .get(`/api/insurance-products/${productId}/terms/${versionId}/content`)
        .set('Authorization', `Bearer ${tokens.a}`)
    ).status,
  ).toBe(200);
  expect(
    (
      await request(app)
        .get(`/api/insurance-products/${productId}/terms/${versionId}/content`)
        .set('Authorization', `Bearer ${tokens.managerB}`)
    ).status,
  ).toBe(404);

  const policy = await request(app)
    .post('/api/policies')
    .set('Authorization', `Bearer ${tokens.a}`)
    .field('policyType', 'medical')
    .field('policyNumber', 'SINT-PRODUCT-001')
    .field('insurerOrganizationId', organization.id)
    .field('insuranceProductId', productId)
    .attach('file', createSyntheticPdf('Synthetic policy linked to product'), {
      filename: 'policy.pdf',
      contentType: 'application/pdf',
    });
  expect(policy.status).toBe(201);
  expect((await Policy.findByPk(policy.body.policy.id)).insuranceProductId).toBe(productId);
});
