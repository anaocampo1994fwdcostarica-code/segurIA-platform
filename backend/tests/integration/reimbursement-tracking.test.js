// Mis reembolsos (bitácora manual M07) por HTTP contra seguria_test, con datos 100 % sintéticos:
// alta, envío, número de seguimiento, búsqueda, aprobación, pagos parciales y totales, cálculos,
// persistencia, resumen por moneda, correo preparado, expediente y aislamiento entre asegurados.
process.env.AGENT_JOBS_ENABLED = 'false';
process.env.RATE_LIMIT_MAX = '10000';

const { randomUUID } = require('node:crypto');
const { Op } = require('sequelize');
const request = require('supertest');

const app = require('../../src/app');
const security = require('../../src/config/security');
const models = require('../../src/database/models');
const { hashPassword } = require('../../src/modules/identity-access/password.service');
const storage = require('../../src/modules/document-management/document-storage.service');
const { withTestDatabase } = require('../support/assert-test-database');
const { deleteAuthArtifacts } = require('../support/auth-fixtures');
const { createSyntheticPdf } = require('../support/synthetic-pdf');
const { createSyntheticPng } = require('../support/synthetic-image');
const { uniquePdf } = require('../../scripts/unique-pdf');
const { createTestUser, releaseTestAdmins } = require('../support/test-admin');
const { resetAuthRateLimits } = require('../../src/modules/identity-access/auth.routes');

jest.setTimeout(90_000);
const DOMAIN = '@reembolsos.example.test';
const ORG_PREFIX = 'SINT-REEMB-';
const PASSWORD = 'Frase completamente sintética 2026';
const ORIGIN = security.CORS_ALLOWED_ORIGINS[0];
const PDF = 'application/pdf';

let tokens;
let users;
let organizationId;
let crcPolicyId;
let usdPolicyId;
const ids = {};

const call = (who, method, url, body) => {
  const req = request(app)[method](url).set('Authorization', `Bearer ${tokens[who]}`);
  return body === undefined ? req : req.send(body);
};
const get = (who, url) => call(who, 'get', url);
const post = (who, url, body) => call(who, 'post', url, body);
const patch = (who, url, body) => call(who, 'patch', url, body);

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
    await models.ClaimExpedientVersion.destroy({ where: { claimTrackingId: claimIds }, transaction });
    await models.ClaimRequirementEvidence.destroy({ where: { claimTrackingId: claimIds }, transaction });
    await models.ClaimTrackingDocument.destroy({ where: { claimTrackingId: claimIds }, transaction });
    await models.ClaimReceipt.destroy({ where: { claimTrackingId: claimIds }, transaction });
    await models.ClaimRequirement.destroy({ where: { claimTrackingId: claimIds }, transaction });
    await models.ClaimTrackingStep.destroy({ where: { claimTrackingId: claimIds }, transaction });
    await models.ClaimTracking.destroy({ where: { id: claimIds }, transaction });
    const policies = await models.Policy.findAll({ where: { ownerUserId: userIds }, attributes: ['id'], transaction });
    const policyIds = policies.map((row) => row.id);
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
    const orgs = await models.Organization.findAll({
      where: { legalId: { [Op.startsWith]: ORG_PREFIX } },
      attributes: ['id'],
      transaction,
    });
    const orgIds = orgs.map((row) => row.id);
    await models.AssistanceContact.destroy({ where: { organizationId: orgIds }, transaction });
    await models.AssistanceProvider.destroy({ where: { organizationId: orgIds }, transaction });
    await models.InsuranceProduct.destroy({ where: { organizationId: orgIds }, transaction });
    await models.User.destroy({ where: { id: userIds, status: { [Op.ne]: 'deleted' } }, transaction });
    await models.OrganizationMembership.destroy({ where: { organizationId: orgIds }, transaction });
    await models.Organization.destroy({ where: { id: orgIds }, transaction });
  });
}

async function createPolicy(who, number, currency, insurer = {}) {
  const request_ = call(who, 'post', '/api/policies');
  for (const [key, value] of Object.entries(insurer)) request_.field(key, value);
  const response = await request_
    .field('policyType', 'medical')
    .field('policyNumber', number)
    .field('currency', currency)
    .field('premiumAmount', '100.00')
    .attach('file', uniquePdf(createSyntheticPdf('Poliza sintetica')), { filename: 'poliza.pdf', contentType: PDF });
  if (response.status !== 201) throw new Error(JSON.stringify(response.body));
  return response.body.policy.id;
}

const newClaim = (overrides = {}) => ({
  policyId: crcPolicyId,
  careType: 'psychology',
  eventDate: '2026-12-01',
  providerName: 'Clínica Sintética Bienestar',
  amountPaidProvider: '45000.00',
  amountRequested: '45000.00',
  currency: 'CRC',
  description: 'Sesión de prueba',
  ...overrides,
});

beforeAll(async () => {
  await clear();
  resetAuthRateLimits?.();
  const passwordHash = await hashPassword(PASSWORD);
  organizationId = (
    await models.Organization.create({ name: 'Aseguradora sintética reembolsos', legalId: `${ORG_PREFIX}A` })
  ).id;
  users = {};
  tokens = {};
  for (const key of ['titular', 'otro']) {
    const user = await createTestUser(models.User, {
      fullName: `Persona Sintética ${key}`,
      email: `${key}${DOMAIN}`,
      passwordHash,
      role: 'insured',
      status: 'active',
      emailVerifiedAt: new Date(),
    });
    users[key] = user.id;
    const login = await request(app)
      .post('/api/auth/login')
      .set('Origin', ORIGIN)
      .send({ email: `${key}${DOMAIN}`, password: PASSWORD });
    expect(login.status).toBe(200);
    tokens[key] = login.body.accessToken;
  }
  const product = await models.InsuranceProduct.create({
    organizationId,
    policyType: 'medical',
    name: 'Producto sintético de reembolsos',
    productCode: `SINT-REEMB-${randomUUID()}`,
  });
  crcPolicyId = await createPolicy('titular', 'SINT-REEMB-001', 'CRC', {
    insurerOrganizationId: organizationId,
    insuranceProductId: product.id,
  });
  usdPolicyId = await createPolicy('titular', 'SINT-REEMB-002', 'USD');
});

afterAll(async () => {
  await clear();
  await models.sequelize.close();
});

describe('Mis reembolsos (HTTP)', () => {
  test('crea psicología, fisioterapia y consulta general sin número de seguimiento ni fecha de presentación', async () => {
    const created = {};
    for (const [key, body] of Object.entries({
      psych: newClaim(),
      physio: newClaim({
        careType: 'physiotherapy',
        providerName: 'Centro Sintético de Terapia',
        amountPaidProvider: '60000.00',
        amountRequested: '60000.00',
        eventDate: '2026-12-03',
      }),
      general: newClaim({
        careType: 'general',
        providerName: 'Consultorio Sintético',
        amountPaidProvider: '35000.00',
        amountRequested: '35000.00',
        eventDate: '2026-12-05',
      }),
    })) {
      const response = await post('titular', '/api/claims', body);
      expect(response.status).toBe(201);
      created[key] = response.body.claim;
      ids[key] = response.body.claim.id;
    }
    expect(created.psych).toMatchObject({
      title: 'Consulta de psicología',
      careType: 'psychology',
      careLabel: 'Consulta de psicología',
      providerName: 'Clínica Sintética Bienestar',
      status: 'draft',
      trackingNumber: null,
      submittedOn: null,
      amountPaidProvider: '45000.00',
      amountReceived: '0.00',
    });
    expect(created.psych.finance).toMatchObject({
      costOriginal: '45000.00',
      unrecovered: '45000.00',
      recoveredPercent: 0,
    });
    expect(created.physio.title).toBe('Fisioterapia');
    expect(created.general.title).toBe('Consulta general');
  });

  test('valida el alta: solicitado ≤ pagado, tipo de atención, moneda de la póliza y póliza propia', async () => {
    expect((await post('titular', '/api/claims', newClaim({ amountRequested: '45000.01' }))).status).toBe(400);
    expect((await post('titular', '/api/claims', newClaim({ careType: 'estetica' }))).status).toBe(400);
    expect((await post('titular', '/api/claims', newClaim({ currency: 'USD' }))).status).toBe(400);
    expect((await post('otro', '/api/claims', newClaim())).status).toBe(404);
  });

  test('sigue aceptando el alta anterior (título y tipo de reclamo) para datos históricos', async () => {
    const legacy = await post('titular', '/api/claims', {
      policyId: crcPolicyId,
      claimType: 'reimbursement',
      title: 'Seguimiento histórico sintético',
      eventDate: '2026-11-20',
      amountRequested: '10000',
      currency: 'CRC',
    });
    expect(legacy.status).toBe(201);
    expect(legacy.body.claim).toMatchObject({ careType: null, amountPaidProvider: null });
    // Sin monto pagado se usa lo solicitado como costo original.
    expect(legacy.body.claim.finance).toMatchObject({ costSource: 'requested', costOriginal: '10000.00' });
    ids.legacy = legacy.body.claim.id;
  });

  test('estados: no salta de preparación a pagado ni fija el pago parcial a mano', async () => {
    expect((await patch('titular', `/api/claims/${ids.psych}`, { status: 'paid' })).status).toBe(409);
    expect((await patch('titular', `/api/claims/${ids.psych}`, { status: 'partially_paid' })).status).toBe(409);
    expect((await patch('titular', `/api/claims/${ids.psych}`, { status: 'ready_to_send' })).status).toBe(200);
    const back = await patch('titular', `/api/claims/${ids.psych}`, { status: 'draft' });
    expect(back.body.claim.status).toBe('draft');
  });

  test('registra el envío con fecha y número de seguimiento y valida las fechas', async () => {
    const url = `/api/claims/${ids.psych}`;
    expect((await patch('titular', url, { status: 'submitted', submittedOn: '2026-11-30' })).status).toBe(400);
    expect((await patch('titular', url, { status: 'submitted', submittedOn: '2999-01-01' })).status).toBe(400);
    const sent = await patch('titular', url, {
      status: 'submitted',
      submittedOn: '2026-12-02',
      externalReference: 'RE-TEST-00125',
      note: 'Presentado en línea',
    });
    expect(sent.status).toBe(200);
    expect(sent.body.claim).toMatchObject({
      status: 'submitted',
      submittedOn: '2026-12-02',
      trackingNumber: 'RE-TEST-00125',
    });
    expect(sent.body.claim.history.at(-1)).toMatchObject({ toStatus: 'submitted', note: 'Presentado en línea' });
  });

  test('el número de seguimiento puede llegar después, sin cambiar el estado', async () => {
    const response = await patch('titular', `/api/claims/${ids.physio}`, {
      status: 'submitted',
      submittedOn: '2026-12-04',
    });
    expect(response.body.claim).toMatchObject({ status: 'submitted', trackingNumber: null });
    const later = await patch('titular', `/api/claims/${ids.physio}`, { externalReference: 'RE-TEST-00138' });
    expect(later.body.claim).toMatchObject({ status: 'submitted', trackingNumber: 'RE-TEST-00138' });
  });

  test('busca por número de seguimiento, tipo de consulta y proveedor, y filtra por tipo y fechas', async () => {
    const titles = async (query) =>
      (await get('titular', `/api/claims?${query}`)).body.claims.map((claim) => claim.careType ?? 'legacy').sort();
    expect(await titles('q=RE-TEST-00125')).toEqual(['psychology']);
    expect(await titles('q=re-test-00138')).toEqual(['physiotherapy']);
    expect(await titles('q=psicologia')).toEqual(['psychology']);
    expect(await titles('q=Terapia')).toEqual(['physiotherapy']);
    expect(await titles('q=inexistente-xyz')).toEqual([]);
    expect(await titles('careType=general')).toEqual(['general']);
    expect(await titles('from=2026-12-02&to=2026-12-04')).toEqual(['physiotherapy']);
    expect(await titles(`insurerId=${organizationId}`)).toHaveLength(4);
    expect(await titles(`insurerId=${randomUUID()}`)).toEqual([]);
  });

  test('aprobado, pago parcial y pago restante: cálculos exactos (₡45 000 → ₡36 000 recibidos y ₡9 000 asumidos)', async () => {
    const url = `/api/claims/${ids.psych}`;
    expect((await post('titular', `${url}/receipts`, { amount: '1000', receivedOn: '2026-12-10' })).status).toBe(409);
    expect((await patch('titular', url, { status: 'approved' })).status).toBe(400);
    expect((await patch('titular', url, { status: 'approved', amountApproved: '45000.01' })).status).toBe(400);
    expect((await patch('titular', url, { status: 'in_review' })).status).toBe(200);
    const approved = await patch('titular', url, { status: 'approved', amountApproved: '36000.00' });
    expect(approved.status).toBe(200);
    expect(approved.body.claim.finance).toMatchObject({
      amountApproved: '36000.00',
      amountReceived: '0.00',
      approvedPending: '36000.00',
      recoveredPercent: 0,
    });

    const partial = await post('titular', `${url}/receipts`, {
      amount: '20000.00',
      receivedOn: '2026-12-10',
      reference: 'TRANSF-1',
    });
    expect(partial.status).toBe(201);
    expect(partial.body.claim).toMatchObject({ status: 'partially_paid', amountReceived: '20000.00' });
    expect(partial.body.claim.finance).toMatchObject({ approvedPending: '16000.00', unrecoveredIsFinal: false });
    // Doble clic: el mismo abono no se duplica; un abono mayor al saldo aprobado se rechaza.
    expect(
      (
        await post('titular', `${url}/receipts`, {
          amount: '20000.00',
          receivedOn: '2026-12-10',
          reference: 'TRANSF-1',
        })
      ).status,
    ).toBe(409);
    expect((await post('titular', `${url}/receipts`, { amount: '16000.01', receivedOn: '2026-12-11' })).status).toBe(
      400,
    );
    expect((await get('titular', url)).body.claim.receipts).toHaveLength(1);

    const rest = await post('titular', `${url}/receipts`, {
      amount: '16000.00',
      receivedOn: '2026-12-12',
      reference: 'TRANSF-2',
    });
    expect(rest.status).toBe(201);
    expect(rest.body.claim).toMatchObject({ status: 'paid', amountReceived: '36000.00' });
    expect(rest.body.claim.finance).toMatchObject({
      costOriginal: '45000.00',
      amountReceived: '36000.00',
      approvedPending: '0.00',
      unrecovered: '9000.00',
      unrecoveredIsFinal: true,
      recoveredPercent: 80,
    });
    expect((await post('titular', `${url}/receipts`, { amount: '1.00', receivedOn: '2026-12-13' })).status).toBe(409);
  });

  test('persiste al recargar: el detalle y la lista devuelven lo mismo desde la base', async () => {
    const detail = (await get('titular', `/api/claims/${ids.psych}`)).body.claim;
    expect(detail.receipts.map((r) => r.amount)).toEqual(['20000.00', '16000.00']);
    expect(detail.history.map((step) => step.toStatus)).toEqual([
      'draft',
      'ready_to_send',
      'draft',
      'submitted',
      'in_review',
      'approved',
      'partially_paid',
      'paid',
    ]);
    const row = await models.ClaimTracking.findByPk(ids.psych);
    expect(row).toMatchObject({ status: 'paid', amountReceived: '36000.00', externalReference: 'RE-TEST-00125' });
    const listed = (await get('titular', '/api/claims?q=RE-TEST-00125')).body.claims[0];
    expect(listed.finance).toEqual(detail.finance);
  });

  test('indicadores: separados por moneda, con abiertos distintos de aprobado pendiente', async () => {
    const usd = await post(
      'titular',
      '/api/claims',
      newClaim({
        policyId: usdPolicyId,
        careType: 'laboratory',
        currency: 'USD',
        amountPaidProvider: '80.00',
        amountRequested: '80.00',
      }),
    );
    expect(usd.status).toBe(201);
    ids.usd = usd.body.claim.id;
    // Aprobado sin pagar: cuenta como saldo pendiente, no como trámite abierto.
    await patch('titular', `/api/claims/${ids.general}`, { status: 'submitted', submittedOn: '2026-12-06' });
    await patch('titular', `/api/claims/${ids.general}`, { status: 'approved', amountApproved: '28000.00' });

    const { summary } = (await get('titular', '/api/claims/summary')).body;
    const crc = summary.byCurrency.find((item) => item.currency === 'CRC');
    expect(summary.byCurrency.map((item) => item.currency)).toEqual(['CRC', 'USD']);
    expect(crc).toMatchObject({
      count: 4,
      paidCount: 1,
      totalRequested: '150000.00',
      totalReceived: '36000.00',
      openRequested: '60000.00',
      approvedPending: '28000.00',
    });
    expect(summary.byCurrency.find((item) => item.currency === 'USD')).toMatchObject({
      count: 1,
      totalRequested: '80.00',
      totalReceived: '0.00',
      openRequested: '0.00',
    });
    expect(summary).toMatchObject({ totalCount: 5, paidCount: 1, openCount: 1 });
    const group = async (name) => (await get('titular', `/api/claims?group=${name}`)).body.claims.length;
    expect(await group('paid')).toBe(1);
    expect(await group('pending')).toBe(4);
  });

  test('Mis finanzas usa los mismos registros: pagos recibidos sin duplicar y gasto asumido por moneda', async () => {
    const { summary } = (await get('titular', '/api/finance/summary')).body;
    const crc = summary.claimSpend.find((item) => item.currency === 'CRC');
    // 45 000 + 60 000 + 35 000 + 10 000 pagados al proveedor (el histórico usa lo solicitado).
    expect(crc).toMatchObject({ medicalSpend: '150000.00', received: '36000.00', assumed: '9000.00' });
    expect(summary.claimSpend.find((item) => item.currency === 'USD')).toMatchObject({ medicalSpend: '80.00' });
    // Lo recibido proviene de claim_receipts y no se copia como gasto personal.
    expect(summary.currencies.find((item) => item.currency === 'CRC')).toMatchObject({
      reimbursementsReceived: '36000.00',
      expenses: '0.00',
    });
    expect(await models.PersonalExpense.count({ where: { userId: users.titular } })).toBe(0);
    expect((await get('otro', '/api/finance/summary')).body.summary.claimSpend).toEqual([]);
  });

  test('correo: sin contacto de reembolsos no inventa destinatario y muestra los disponibles', async () => {
    const empty = (await get('titular', `/api/claims/${ids.psych}/email-draft`)).body.draft;
    expect(empty.recipient).toBeNull();
    expect(empty.contacts).toEqual([]);
    const provider = await models.AssistanceProvider.create({
      organizationId,
      dataOrigin: 'synthetic',
      name: 'Aseguradora sintética: oficina',
      category: 'insurer',
      services: [],
      sourceName: 'Dato sintético de prueba',
      sourceUpdatedAt: '2026-12-01',
      verifiedAt: new Date(),
      verifiedByUserId: users.titular,
      effectiveFrom: '2026-01-01',
      visibility: 'insured',
      status: 'active',
    });
    const contact = (attributes) =>
      models.AssistanceContact.create({
        providerId: provider.id,
        organizationId,
        dataOrigin: 'synthetic',
        sourceName: 'Dato sintético de prueba',
        sourceUpdatedAt: '2026-12-01',
        verifiedAt: new Date(),
        verifiedByUserId: users.titular,
        ...attributes,
      });
    await contact({
      name: 'Servicio general',
      role: 'Atención al cliente',
      email: 'servicio@aseguradora.example.test',
    });
    const withoutOfficial = (await get('titular', `/api/claims/${ids.psych}/email-draft`)).body.draft;
    expect(withoutOfficial.recipient).toBeNull();
    expect(withoutOfficial.contacts).toHaveLength(1);
    await contact({ name: 'Reembolsos', role: 'Contacto de reembolsos', email: 'reembolsos@aseguradora.example.test' });
    const draft = (await get('titular', `/api/claims/${ids.psych}/email-draft`)).body.draft;
    expect(draft.recipient).toMatchObject({ email: 'reembolsos@aseguradora.example.test' });
    expect(draft.subject).toContain('RE-TEST-00125');
    expect(draft.subject).toContain('01/12/2026');
    expect(draft.body).toMatch(/45[\s.]000,00/);
    expect(draft.body).toContain('confirmar la recepción');
    // Preparar el correo no envía ni cambia nada.
    expect((await get('titular', `/api/claims/${ids.psych}`)).body.claim.status).toBe('paid');
  });

  test('vincula documentos, ordena y consolida un expediente PDF', async () => {
    const types = await models.CatalogItem.findAll({
      where: { catalogCode: 'document_type', organizationId: null, code: ['invoice', 'exam_results'] },
    });
    const byCode = Object.fromEntries(types.map((row) => [row.code, row.id]));
    const uploaded = await call('titular', 'post', `/api/claims/${ids.physio}/expedient/files`)
      .field('documentTypeIds', JSON.stringify([byCode.invoice, byCode.exam_results]))
      .attach('files', createSyntheticPdf('Factura sintética', 2), { filename: 'factura.pdf', contentType: PDF })
      .attach('files', createSyntheticPng(40, 20), { filename: 'informe.png', contentType: 'image/png' });
    expect(uploaded.status).toBe(201);
    const documents = uploaded.body.expedient.documents;
    expect(documents).toHaveLength(2);
    const manifest = {
      schemaVersion: 1,
      documents: [
        {
          documentId: documents[0].id,
          position: 0,
          pages: [
            { sourcePage: 1, position: 0, included: true, rotation: 0 },
            { sourcePage: 2, position: 1, included: true, rotation: 90 },
          ],
        },
        {
          documentId: documents[1].id,
          position: 1,
          pages: [{ sourcePage: 1, position: 0, included: true, rotation: 0 }],
        },
      ],
    };
    const generated = await post('titular', `/api/claims/${ids.physio}/expedient/generate`, {
      generationKey: randomUUID(),
      manifest,
    });
    expect(generated.status).toBe(201);
    expect(generated.body.expedient.versions).toHaveLength(1);
    expect((await get('titular', `/api/claims/${ids.physio}`)).body.claim.documents).toHaveLength(2);
    // El reembolso de otro asegurado no puede ver ni consolidar estos documentos.
    expect((await get('otro', `/api/claims/${ids.physio}/expedient`)).status).toBe(404);
    expect(
      (await post('otro', `/api/claims/${ids.physio}/expedient/generate`, { generationKey: randomUUID(), manifest }))
        .status,
    ).toBe(404);
    expect((await get('otro', `/api/documents/${documents[0].id}/content`)).status).toBe(404);
  });

  test('aislamiento: otro asegurado no ve, edita, paga ni prepara correo de estos reembolsos', async () => {
    expect((await get('otro', '/api/claims')).body.claims).toEqual([]);
    expect((await get('otro', '/api/claims?q=RE-TEST-00125')).body.claims).toEqual([]);
    expect((await get('otro', '/api/claims/summary')).body.summary).toMatchObject({ totalCount: 0, byCurrency: [] });
    for (const [method, url, body] of [
      ['get', `/api/claims/${ids.psych}`],
      ['get', `/api/claims/${ids.psych}/email-draft`],
      ['patch', `/api/claims/${ids.psych}`, { externalReference: 'ROBO' }],
      ['post', `/api/claims/${ids.general}/receipts`, { amount: '1.00', receivedOn: '2026-12-13' }],
    ])
      expect((await call('otro', method, url, body)).status).toBe(404);
    expect((await request(app).get('/api/claims')).status).toBe(401);
  });
});
