// SeguroChat con datos exactos (ADR 0034, enmienda 2026-12-14): PDF sintético con secciones y
// registros propios contra seguria_test, SIN modelo, sin consentimiento de IA y sin cuota.
process.env.AGENT_JOBS_ENABLED = 'false';
process.env.AI_RATE_LIMIT_PER_MINUTE = '100';
const { Op } = require('sequelize');
const request = require('supertest');
const app = require('../../src/app');
const security = require('../../src/config/security');
const models = require('../../src/database/models');
const { hashPassword } = require('../../src/modules/identity-access/password.service');
const storage = require('../../src/modules/document-management/document-storage.service');
const provider = require('../../src/modules/insurance-intelligence/deepseek.service');
const claims = require('../../src/modules/claims-tracking/claims.service');
const { settleClaimRecords } = require('../../src/modules/insurance-intelligence/agent-events.service');
const interactions = require('../../src/modules/insurance-intelligence/interaction.service');
const { createPolicyPdf } = require('../../scripts/synthetic-policy-pdf');
const { uniquePdf } = require('../../scripts/unique-pdf');
const { withTestDatabase } = require('../support/assert-test-database');
const { deleteAuthArtifacts } = require('../support/auth-fixtures');
const { createTestUser, releaseTestAdmins } = require('../support/test-admin');

jest.setTimeout(60_000);
const DOMAIN = '@chatdata.example.test';
const ORG_PREFIX = 'SINT-CHAT-';
const PASSWORD = 'Frase sintética del chat 2026';
const ORIGIN = security.CORS_ALLOWED_ORIGINS[0];
const { sequelize, User, Organization } = models;
const tokens = {};
const users = {};
const ids = {};

const PAGES = [
  [
    'DOCUMENTO FICTICIO DE DEMOSTRACION - SIN VALIDEZ LEGAL',
    '2. Resumen de condiciones económicas',
    'Concepto\tRed Preferente\tFuera de la red',
    'Deducible anual por persona\tCRC 150 000\tCRC 250 000',
    'Coaseguro (a cargo del asegurado)\t10 %\t30 %',
    'Tope de coaseguro por evento\tCRC 1 500 000\tCRC 3 000 000',
    'Copago por consulta de especialista\tCRC 15 000\tNo aplica',
    'Ejemplo: una factura de CRC 2 000 000 paga primero el deducible',
    'Red de proveedores\tRed Sintética y reembolso fuera de la red',
    '5. Beneficios y coberturas',
    'Beneficio\tLímite anual\tCondiciones',
    'Cirugía ambulatoria\tHasta CRC 8 000 000\tMenos de 24 horas.',
    'Consultas con especialista\t10 consultas por año\tRequiere referencia.',
    'Salud mental (psicología)\t20 sesiones por año\tCopago de CRC 12 000.',
  ],
  [
    '7. Períodos de espera',
    'Cobertura\tPeríodo de espera',
    'Maternidad\t10 meses',
    '8. Exclusiones',
    '8.1 Cirugía estética o cosmética, salvo por accidente.',
    '8.2 Tratamientos experimentales no autorizados.',
    '9. Obligaciones del asegurado',
    '9.1 Presentar el carnet en cada servicio de la red.',
    '9.2 Solicitar autorización previa al menos 3 días hábiles antes de cirugías programadas.',
    '10. Cómo presentar un reclamo de reembolso',
    '10.1 Formulario de reclamo completo y firmado.',
    '10.2 Facturas originales a nombre del asegurado.',
    'La aseguradora responderá en un plazo máximo de 15 días hábiles.',
  ],
];

async function clear() {
  await settleClaimRecords();
  await releaseTestAdmins();
  const found = await User.findAll({ where: { email: { [Op.endsWith]: DOMAIN } }, attributes: ['id'] });
  const userIds = found.map((row) => row.id);
  await withTestDatabase(sequelize, async (transaction) => {
    const organizations = await Organization.findAll({
      where: { legalId: { [Op.startsWith]: ORG_PREFIX } },
      attributes: ['id'],
      transaction,
    });
    const organizationIds = organizations.map((row) => row.id);
    const ofOrganizations = { replacements: { organizationIds: [null, ...organizationIds] }, transaction };
    // Antes que las cuentas: el proveedor referencia a quien lo verificó.
    for (const table of ['assistance_contacts', 'assistance_providers'])
      await sequelize.query(`DELETE FROM ${table} WHERE organization_id IN (:organizationIds)`, ofOrganizations);
    for (const userId of userIds) {
      await claims.eraseOwn(userId, transaction);
      for (const table of ['agent_events', 'agent_jobs', 'ai_quota_usage'])
        await sequelize.query(`DELETE FROM ${table} WHERE user_id = :userId`, {
          replacements: { userId },
          transaction,
        });
    }
    await models.ChatConversation.destroy({ where: { userId: userIds }, transaction });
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
    await models.InsuranceProduct.destroy({ where: { organizationId: organizationIds }, transaction });
    await models.OrganizationMembership.destroy({ where: { organizationId: organizationIds }, transaction });
    await Organization.destroy({ where: { id: organizationIds }, transaction });
  });
}

async function createAccount(local, role = 'insured', organizationId = null) {
  const user = await createTestUser(User, {
    fullName: `Persona Sintética ${local}`,
    email: `${local}${DOMAIN}`,
    passwordHash: await hashPassword(PASSWORD),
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
  users[local] = user.id;
  tokens[local] = response.body.accessToken;
}

const api = (who, method, url) => request(app)[method](url).set('Authorization', `Bearer ${tokens[who]}`);

async function createPolicy(number) {
  const response = await api('titular', 'post', '/api/policies')
    .field('policyType', 'medical')
    .field('policyNumber', number)
    .field('startDate', '2026-01-01')
    .attach('file', uniquePdf(createPolicyPdf(PAGES)), { filename: 'sintetica.pdf', contentType: 'application/pdf' });
  expect(response.status).toBe(201);
  return { policyId: response.body.policy.id, versionId: response.body.policy.versionId };
}

async function conversation(target) {
  const response = await api('titular', 'post', '/api/ai/conversations').send(target);
  expect(response.status).toBe(201);
  return response.body.conversation.id;
}

const send = (who, id, message) => api(who, 'post', `/api/ai/conversations/${id}/messages`).send({ message });

async function ask(message, id = ids.conversation) {
  const response = await send('titular', id, message);
  expect({ message, status: response.status }).toEqual({ message, status: 200 });
  return response.body.reply;
}

const statements = (reply) => reply.result.points.map((point) => point.statement).join(' | ');

beforeAll(async () => {
  await clear();
  const organization = await Organization.create({ name: 'Aseguradora Chat Sintética', legalId: `${ORG_PREFIX}1` });
  await createAccount('titular');
  await createAccount('otro');
  await createAccount('gestor', 'insurer_manager', organization.id);
  ids.policy = await createPolicy('SINT-CHAT-0001');
  ids.other = await createPolicy('SINT-CHAT-0002');
  ids.conversation = await conversation(ids.policy);
});

afterAll(async () => {
  await clear();
  await sequelize.close();
});

test('responde con datos guardados sin consentimiento, sin modelo y sin cuota, y deja traza', async () => {
  const decide = jest.spyOn(provider, 'decide');
  const cases = [
    ['¿Qué cubre mi seguro médico?', 'coverage_ai'],
    ['¿Cuáles son las exclusiones?', 'exclusion_ai'],
    ['¿Cuál es mi deducible?', 'cost_advisor'],
    ['¿Cómo funciona un reembolso?', 'claim_assistant'],
    ['¿Qué documentos necesito para un reembolso?', 'document_check'],
    ['¿Cuánto he recibido por reembolsos?', 'financial_insights'],
  ];
  for (const [message, route] of cases) {
    const reply = await ask(message);
    expect(reply).toMatchObject({ status: 'answered', mode: 'none', route });
    for (const item of reply.activity) expect(item.agent).toBe('seguro_chat');
    for (const point of reply.result.points.filter((p) => p.basis !== 'personal')) {
      expect(point.basis).toBe('contract_pending');
      expect(point.citations[0]).toMatchObject({ type: 'clause', id: expect.stringMatching(/^pdf:p\d+:\d+$/) });
    }
  }
  expect((await ask('¿Cubre consultas de psicología?')).text).toContain('20 sesiones por año');
  expect(decide).not.toHaveBeenCalled();
  const rows = await models.AiInteraction.findAll({ where: { userId: users.titular } });
  expect(rows).toHaveLength(cases.length + 1);
  for (const row of rows)
    expect(row).toMatchObject({ agent: 'seguro_chat', promptVersion: 'sin-llamada', isSimulated: false, model: null });
  // El modo se deriva: una ejecución determinista nunca figura como simulada ni real.
  const listed = await interactions.list({ userId: users.titular, role: 'insured', organizationId: null });
  expect(new Set(listed.map((item) => item.mode))).toEqual(new Set(['none']));
  const [quota] = await sequelize.query('SELECT * FROM ai_quota_usage WHERE user_id = :userId', {
    replacements: { userId: users.titular },
  });
  expect(quota).toEqual([]);
});

test('el historial se guarda cifrado y al borrar la conversación se limpia su traza', async () => {
  const id = await conversation(ids.policy);
  await ask('¿Cuál es mi deducible?', id);
  const rows = await models.ChatMessage.findAll({ where: { conversationId: id } });
  const [interactionId] = rows.map((row) => row.aiInteractionId).filter(Boolean);
  expect(interactionId).toBeTruthy();
  for (const row of rows) expect(row.contentEncrypted).not.toMatch(/deducible/i);
  expect((await api('titular', 'delete', `/api/ai/conversations/${id}`)).status).toBe(204);
  expect((await models.AiInteraction.findByPk(interactionId)).resultEncrypted).toBeNull();
});

test('una pregunta abierta sigue exigiendo consentimiento de IA', async () => {
  const response = await send('titular', ids.conversation, '¿Me conviene operarme este año?');
  expect(response.status).toBe(403);
  expect(response.body.error).toBe('AI_CONSENT_REQUIRED');
});

test('no calcula, no revisa expedientes ni lista la red: dirige al módulo', async () => {
  const general = await ask('¿Cuánto me cubriría el seguro y cuánto tendría que pagar?');
  expect(general.text).toContain('CRC 150 000');
  expect(general.module).toEqual({ label: 'Estimar costos', path: '/asegurado/estimar-costos' });
  const estimate = await ask('Una cirugía de 2000000 en la red, ¿cuánto pago?');
  expect(estimate.text).toContain('no calcula');
  expect(estimate.text).not.toMatch(/335 000/);
  expect(estimate.module.path).toBe('/asegurado/estimar-costos');
  const expedient = await ask('¿Qué documentos me faltan en mi expediente?');
  expect(expedient.module.path).toBe('/asegurado/documentos');
  expect(expedient.result.points).toEqual([]);
});

test('lo confirmado se rotula y una lectura confirmada anterior no oculta los datos nuevos', async () => {
  const before = await ask('¿Cuáles son las exclusiones?');
  const [first] = before.result.points.find((point) => point.statement.includes('8.1')).citations;
  await models.ExtractedClause.create({
    policyVersionId: ids.policy.versionId,
    clauseType: 'exclusion',
    title: first.title,
    pageNumber: first.pageNumber,
    extractedValue: first.quote,
    confirmedAt: new Date(),
  });
  const after = await ask('¿Cuáles son las exclusiones?');
  const basis = (text) => after.result.points.find((point) => point.statement.includes(text)).basis;
  expect(basis('8.1')).toBe('contract_confirmed');
  expect(basis('8.2')).toBe('contract_pending');
  expect(after.result.points).toHaveLength(before.result.points.length);
});

test('saldos por moneda: solo presentados; los borradores van aparte', async () => {
  const create = async (amountRequested) => {
    const claim = await api('titular', 'post', '/api/claims').send({
      policyId: ids.other.policyId,
      title: 'Trámite sintético de chat',
      eventDate: '2026-05-10',
      amountRequested,
      currency: 'CRC',
    });
    expect(claim.status).toBe(201);
    return claim.body.claim.id;
  };
  const url = `/api/claims/${await create('120000.45')}`;
  await create('545000.67');
  expect((await api('titular', 'patch', url).send({ status: 'submitted' })).status).toBe(200);
  expect((await api('titular', 'patch', url).send({ status: 'approved', amountApproved: '100000.45' })).status).toBe(
    200,
  );
  const receipt = await api('titular', 'post', `${url}/receipts`).send({
    amount: '60000.12',
    receivedOn: '2026-06-10',
  });
  expect(receipt.status).toBeLessThan(300);

  const finance = await api('titular', 'get', '/api/finance/summary');
  expect(finance.body.summary.balances).toEqual([
    {
      currency: 'CRC',
      requested: '120000.45',
      received: '60000.12',
      unrecognized: '20000.00',
      pendingBalance: '40000.33',
      notPresented: '545000.67',
    },
  ]);
  expect((await api('otro', 'get', '/api/finance/summary')).body.summary.balances).toEqual([]);

  // Un borrador descartado sin haberse presentado no cuenta como solicitado ni como pendiente.
  const discarded = `/api/claims/${await create('500000')}`;
  expect((await api('titular', 'patch', discarded).send({ status: 'closed' })).status).toBe(200);
  const after = await api('titular', 'get', '/api/finance/summary');
  expect(after.body.summary.balances).toEqual(finance.body.summary.balances);
  expect(after.body.summary.claimSpend).toEqual(finance.body.summary.claimSpend);

  // Rechazado y después cerrado: sigue siendo no reconocido, nunca saldo pendiente.
  const rejected = `/api/claims/${await create('300000')}`;
  for (const status of ['submitted', 'rejected', 'closed'])
    expect((await api('titular', 'patch', rejected).send({ status })).status).toBe(200);
  const closed = await api('titular', 'get', '/api/finance/summary');
  expect(closed.body.summary.balances[0]).toMatchObject({
    requested: '420000.45',
    unrecognized: '320000.00',
    pendingBalance: '40000.33',
  });

  const money = await ask('¿Cuánto tengo pendiente de recibir?');
  expect(money.private).toBe(true);
  const normalizedMoney = money.text.replace(/\s+/g, ' ');
  expect(normalizedMoney).toContain('Aprobado pendiente de pago: ₡ 40 000,33');
  expect(normalizedMoney).toContain('pendiente de presentar: ₡ 545 000,67');
  expect(statements(money).replace(/\s+/g, ' ')).toContain('No reconocido (estimado): ₡ 320 000');
});

test('las pantallas tienen respaldo determinista y la traza del trámite es sin modelo', async () => {
  const insights = await api(
    'titular',
    'get',
    `/api/policies/${ids.policy.policyId}/versions/${ids.policy.versionId}/insights`,
  );
  expect(insights.body.fallback.exclusions.length).toBeGreaterThan(0);
  expect(insights.body.fallback.label).toContain('sin análisis con IA');
  const documents = await api('titular', 'get', '/api/documents/insights');
  const [claim] = documents.body.claimRequirements;
  expect(claim.requirements.map((item) => item.status)).toEqual(['missing', 'missing']);
  await settleClaimRecords();
  const rows = await models.AiInteraction.findAll({
    where: { userId: users.titular, agent: ['document_check', 'claim_assistant'] },
  });
  expect(rows.length).toBeGreaterThan(0);
  for (const row of rows) expect(row).toMatchObject({ promptVersion: 'sin-llamada', isSimulated: false, model: null });
  const before = await models.AiInteraction.count();
  const own = await api('titular', 'get', `/api/claims/${claim.claimId}/insights`);
  expect(own.body.orientation.steps.length).toBeGreaterThan(0);
  // Una lectura no registra nada.
  expect(await models.AiInteraction.count()).toBe(before);
});

test('actualizar el análisis lo deja pendiente y guarda los datos interpretados', async () => {
  const base = `/api/ai/policies/${ids.policy.policyId}/versions/${ids.policy.versionId}`;
  const refreshed = await api('titular', 'post', `${base}/analysis/refresh`);
  expect(refreshed.body).toMatchObject({ status: 'needs_review', confirmed: false, mode: 'none' });
  const reply = await ask('¿Cuál es mi deducible?');
  expect(reply.activity[0].label).toBe('Consultó los datos guardados de su póliza');
});

test('la red se consulta en su módulo: el chat no lista proveedores', async () => {
  const reply = await ask('¿Dónde puedo atenderme en la red?');
  expect(reply.module).toEqual({ label: 'Red de atención', path: '/asegurado/red-atencion' });
  expect(reply.result.points.every((point) => point.basis !== 'institutional')).toBe(true);
});

test('las respuestas con montos o expediente no viajan al proveedor', async () => {
  const consent = await api('titular', 'put', '/api/privacy/consents/ai_processing').send({ decision: 'granted' });
  expect(consent.body.granted).toBe(true);
  const decide = jest.spyOn(provider, 'decide');
  await ask('¿Cuánto he recibido por reembolsos?');
  await ask('¿Me conviene revisar las cirugías estéticas?');
  expect(decide).toHaveBeenCalled();
  const sent = JSON.stringify(decide.mock.calls);
  expect(sent).not.toContain('₡ 60 000');
  expect(sent).not.toContain('saldo pendiente');
  expect(sent).not.toContain('Trámite sintético de chat');
});

test('con el consentimiento revocado los datos exactos se siguen respondiendo', async () => {
  const revoked = await api('titular', 'put', '/api/privacy/consents/ai_processing').send({ decision: 'revoked' });
  expect(revoked.body.granted).toBe(false);
  expect((await ask('¿Cómo uso mi seguro?')).mode).toBe('none');
});

test('otro titular recibe 404 y el gestor 403', async () => {
  const other = await send('otro', ids.conversation, '¿Cuál es mi deducible?');
  expect(other.status).toBe(404);
  expect((await send('otro', ids.conversation, '¿Me conviene?')).status).toBe(404);
  expect((await send('gestor', ids.conversation, '¿Cuál es mi deducible?')).status).toBe(403);
});
