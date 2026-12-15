// ADR 0034 contra seguria_test con proveedor SIMULADO: eventos de negocio reales -> agent_jobs ->
// agentes -> agent_results -> lecturas InsightView. Cuentas y PDF sintéticos; nunca DeepSeek.
// El vaciado se espera dentro de la solicitud (AGENT_JOBS_INLINE) para que las pruebas sean
// deterministas. Se fijan ANTES de cargar la aplicación, que lee el entorno al arrancar.
process.env.AGENT_JOBS_ENABLED = 'true';
process.env.AGENT_JOBS_INLINE = 'true';
process.env.AGENT_AUTO_DAILY_LIMIT = '40';
// Este archivo hace más de 100 solicitudes desde una misma IP: se amplía el límite global en memoria.
process.env.RATE_LIMIT_MAX = '10000';
const crypto = require('node:crypto');
const { Op, QueryTypes } = require('sequelize');
const request = require('supertest');
const app = require('../../src/app');
const security = require('../../src/config/security');
const env = require('../../src/config/env');
const models = require('../../src/database/models');
const AppError = require('../../src/shared/errors/AppError');
const { hashPassword } = require('../../src/modules/identity-access/password.service');
const storage = require('../../src/modules/document-management/document-storage.service');
const reader = require('../../src/modules/insurance-intelligence/policy-reader.service');
const provider = require('../../src/modules/insurance-intelligence/deepseek.service');
const jobs = require('../../src/modules/insurance-intelligence/orchestration/agent-jobs.service');
const queue = require('../../src/modules/insurance-intelligence/orchestration/job-queue');
const { buildAccessContext } = require('../../src/shared/access/access-context');
const seeder = require('../../src/database/seeders/20261209000001-synthetic-ai-content');
const { createPolicyPdf } = require('../../scripts/synthetic-policy-pdf');
const { uniquePdf } = require('../../scripts/unique-pdf');
const { withTestDatabase } = require('../support/assert-test-database');
const { deleteAuthArtifacts } = require('../support/auth-fixtures');
const { createSyntheticPdf } = require('../support/synthetic-pdf');
const { createTestUser, releaseTestAdmins } = require('../support/test-admin');
const { resetAuthRateLimits } = require('../../src/modules/identity-access/auth.routes');

jest.setTimeout(120_000);
const DOMAIN = '@insights.example.test';
const ORG_LEGAL_ID = 'SINT-INSIGHTS-ORG';
const PASSWORD = 'Frase sintética de insights 2026';
const ORIGIN = security.CORS_ALLOWED_ORIGINS[0];
const { sequelize, User, AgentJob, AgentResult, AgentRun } = models;
const tokens = {};
const users = {};
let passwordHash;

async function clear() {
  await releaseTestAdmins();
  await withTestDatabase(sequelize, async (transaction) => {
    const found = await User.findAll({ where: { email: { [Op.endsWith]: DOMAIN } }, attributes: ['id'], transaction });
    const userIds = found.map((row) => row.id);
    const where = { userId: userIds };
    await AgentResult.destroy({ where, transaction });
    await AgentJob.destroy({ where, transaction });
    await models.AgentMemory.destroy({ where, transaction });
    await AgentRun.destroy({ where, transaction });
    const claims = await models.ClaimTracking.findAll({ where, attributes: ['id'], transaction });
    const claimIds = claims.map((row) => row.id);
    await models.ClaimTrackingDocument.destroy({ where: { claimTrackingId: claimIds }, transaction });
    for (const model of [models.ClaimReceipt, models.ClaimRequirement, models.ClaimTrackingStep])
      await model.destroy({ where: { claimTrackingId: claimIds }, transaction });
    await models.PersonalExpense.destroy({ where, transaction });
    await models.ClaimTracking.destroy({ where: { id: claimIds }, transaction });
    await models.ChatConversation.destroy({ where, transaction });
    const interactions = await models.AiInteraction.findAll({ where, attributes: ['id'], transaction });
    await models.AiCitation.destroy({ where: { aiInteractionId: interactions.map((row) => row.id) }, transaction });
    await models.AiInteraction.destroy({ where, transaction });
    const policies = await models.Policy.findAll({ where: { ownerUserId: userIds }, attributes: ['id'], transaction });
    const versions = await models.PolicyVersion.findAll({
      where: { policyId: policies.map((row) => row.id) },
      attributes: ['id'],
      transaction,
    });
    await models.ExtractedClause.destroy({ where: { policyVersionId: versions.map((row) => row.id) }, transaction });
    await models.PolicyVersion.destroy({ where: { policyId: policies.map((row) => row.id) }, transaction });
    await models.Policy.destroy({ where: { ownerUserId: userIds }, transaction });
    const docs = await models.Document.findAll({ where: { uploadedByUserId: userIds }, transaction });
    for (const doc of docs) await storage.remove(doc.storageKey).catch(() => {});
    await models.DocumentProcessingJob.destroy({ where: { documentId: docs.map((d) => d.id) }, transaction });
    await models.Document.destroy({ where: { id: docs.map((d) => d.id) }, transaction });
    await models.UserConsent.destroy({ where, transaction });
    await deleteAuthArtifacts(transaction, userIds);
    await models.OrganizationMembership.destroy({ where, transaction });
    await User.destroy({ where: { id: userIds }, transaction });
    await models.Organization.destroy({ where: { legalId: ORG_LEGAL_ID }, transaction });
  });
}

async function createUser(who, { role = 'insured', consent = true, organizationId = null } = {}) {
  const user = await createTestUser(User, {
    fullName: `Persona Sintética ${who}`,
    email: `${who}${DOMAIN}`,
    passwordHash,
    role,
    status: 'active',
    emailVerifiedAt: new Date(),
  });
  if (organizationId) await models.OrganizationMembership.create({ userId: user.id, organizationId });
  users[who] = user.id;
  await resetAuthRateLimits();
  const login = await request(app)
    .post('/api/auth/login')
    .set('Origin', ORIGIN)
    .send({ email: `${who}${DOMAIN}`, password: PASSWORD });
  expect(login.status).toBe(200);
  tokens[who] = login.body.accessToken;
  if (consent)
    expect((await as(who).put('/api/privacy/consents/ai_processing', { decision: 'granted' })).status).toBe(200);
  return user;
}

const as = (who) => {
  const auth = (call) => call.set('Authorization', `Bearer ${tokens[who]}`);
  return {
    get: (url) => auth(request(app).get(url)),
    post: (url, body = {}) => auth(request(app).post(url)).send(body),
    patch: (url, body) => auth(request(app).patch(url)).send(body),
    put: (url, body) => auth(request(app).put(url)).send(body),
  };
};

const ctxOf = (who) => buildAccessContext({ userId: users[who], sessionId: crypto.randomUUID(), role: 'insured' });

/**
 * Desde ec532ba (2026-12-10) el alta de póliza y la subida de versión NO emiten policy_created ni
 * policy_version_added: el análisis lo pide la pantalla (POST .../analysis) si hay consentimiento.
 * La cola sigue soportando esos eventos; las pruebas que ejercitan el motor los emiten aquí de forma
 * explícita, con la misma llamada que hacía la ruta. «emit: false» deja el alta tal como es hoy.
 */
const emitPolicyEvent = (who, event, target) => jobs.emitSafely(ctxOf(who), event, target);

async function createPolicy(who, number, { confirm = false, emit = true } = {}) {
  const created = await request(app)
    .post('/api/policies')
    .set('Authorization', `Bearer ${tokens[who]}`)
    .field('policyType', 'medical')
    .field('policyNumber', number)
    .field('startDate', '2026-01-01')
    .field('currency', 'CRC')
    .attach('file', uniquePdf(createPolicyPdf()), { filename: 'sintetica.pdf', contentType: 'application/pdf' });
  expect(created.status).toBe(201);
  const target = { policyId: created.body.policy.id, versionId: created.body.policy.versionId };
  if (emit) await emitPolicyEvent(who, 'policy_created', target);
  if (confirm) {
    expect((await confirmByAnalysis(who, target)).status).toBe(200);
    // Activa la versión: los trámites toman sus requisitos de la versión vigente.
    expect((await as(who).post(`/api/policies/${target.policyId}/versions/${target.versionId}/confirm`)).status).toBe(
      200,
    );
  }
  return target;
}

const base = (target) => `/api/ai/policies/${target.policyId}/versions/${target.versionId}`;
const confirmByAnalysis = (who, target) => as(who).post(`${base(target)}/analysis/confirm`, {});
const insightsUrl = (target) => `/api/policies/${target.policyId}/versions/${target.versionId}/insights`;

const jobsOf = (who, where = {}) =>
  AgentJob.findAll({ where: { userId: users[who], ...where }, order: [['createdAt', 'ASC']] });
const runsOf = (who, agent) =>
  AgentRun.findAll({ where: { userId: users[who], ...(agent && { agent }) }, order: [['createdAt', 'ASC']] });
const resultsOf = (who, where = {}) =>
  AgentResult.findAll({ where: { userId: users[who], ...where }, order: [['createdAt', 'ASC']] });
const toolsOf = (run) => run.steps.filter((step) => step.kind === 'tool').map((step) => step.tool);
const countAll = async (who) => ({
  jobs: await AgentJob.count({ where: { userId: users[who] } }),
  runs: await AgentRun.count({ where: { userId: users[who] } }),
  results: await AgentResult.count({ where: { userId: users[who] } }),
});

/** Cuenta las llamadas al proveedor simulado, sin alterar su comportamiento. */
const spyProvider = () => jest.spyOn(provider, 'decide');
const callsOf = (spy, agent) => spy.mock.calls.filter(([request]) => !agent || request.agent === agent).length;

beforeAll(async () => {
  await clear();
  passwordHash = await hashPassword(PASSWORD);
  await sequelize.transaction((transaction) => seeder.apply(sequelize, transaction));
  const organization = await models.Organization.create({
    name: 'Aseguradora sintética de insights',
    legalId: ORG_LEGAL_ID,
  });
  await createUser('titular');
  await createUser('otro');
  await createUser('gestor', { role: 'insurer_manager', consent: false, organizationId: organization.id });
  await createUser('admin', { role: 'platform_admin', consent: false });
});

afterAll(async () => {
  await clear();
  await sequelize.close();
});

describe('alta de póliza y de versión: comportamiento actual (ec532ba, ADR 0034 enmienda del 14/12)', () => {
  test('subir una póliza o una versión no emite eventos, no encola trabajos ni llama al modelo', async () => {
    await createUser('alta');
    const spy = spyProvider();
    const target = await createPolicy('alta', 'SINT-INS-0013', { emit: false });
    const added = await request(app)
      .post(`/api/policies/${target.policyId}/versions`)
      .set('Authorization', `Bearer ${tokens.alta}`)
      .field('effectiveFrom', '2026-06-01')
      .attach('file', uniquePdf(createPolicyPdf()), { filename: 'v2.pdf', contentType: 'application/pdf' });
    expect(added.status).toBe(201);

    expect(await jobsOf('alta')).toHaveLength(0);
    expect(await runsOf('alta')).toHaveLength(0);
    expect(callsOf(spy)).toBe(0);
    const events = await sequelize.query('SELECT event FROM agent_events WHERE user_id = :userId', {
      replacements: { userId: users.alta },
      type: QueryTypes.SELECT,
    });
    expect(events).toEqual([]);
    // Sin lectura no hay nada que confirmar: es el 409 que ocurría antes de pedir el análisis.
    expect((await confirmByAnalysis('alta', target)).status).toBe(409);
    // Riesgo registrado: una versión nueva no se analiza hasta que la pantalla o el titular lo piden.
    const versionAnalysis = await as('alta').get(
      `/api/ai/policies/${target.policyId}/versions/${added.body.version.id}/analysis`,
    );
    expect(versionAnalysis.body).toMatchObject({ confirmed: false, status: 'not_started' });
  });
});

describe('flujo de póliza: incorporación, versión y análisis confirmado', () => {
  let policy;

  test('evento policy_created emitido: PolicyReader se ejecuta como evento automático y aún no hay perfil', async () => {
    const spy = spyProvider();
    policy = await createPolicy('titular', 'SINT-INS-0001');

    const [job] = await jobsOf('titular', { agent: 'policy_reader' });
    expect(job).toMatchObject({
      triggerEvent: 'policy_created',
      triggerMode: 'automatic',
      subjectType: 'policy_version',
      subjectId: policy.versionId,
      status: 'succeeded',
      attempts: 1,
    });
    expect(await runsOf('titular', 'policy_reader')).toHaveLength(1);
    expect(callsOf(spy, 'policy_reader')).toBeGreaterThan(0);
    expect(await jobsOf('titular', { agent: ['coverage_ai', 'exclusion_ai'] })).toHaveLength(0);

    const analysis = await as('titular').get(`${base(policy)}/analysis`);
    expect(analysis.body).toMatchObject({ confirmed: false, status: 'needs_review' });
    const view = await as('titular').get(insightsUrl(policy));
    expect(view.status).toBe(200);
    expect(view.headers['cache-control']).toContain('no-store');
    expect(view.body.coverage).toMatchObject({ kind: 'coverage', status: 'not_started', data: null });
    expect(view.body.exclusions).toMatchObject({ kind: 'exclusions', status: 'not_started', data: null });
  });

  test('evento policy_version_added emitido: una versión nueva activa su propia lectura', async () => {
    const added = await request(app)
      .post(`/api/policies/${policy.policyId}/versions`)
      .set('Authorization', `Bearer ${tokens.titular}`)
      .field('effectiveFrom', '2026-06-01')
      .attach('file', uniquePdf(createPolicyPdf()), { filename: 'v2.pdf', contentType: 'application/pdf' });
    expect(added.status).toBe(201);
    await emitPolicyEvent('titular', 'policy_version_added', {
      policyId: policy.policyId,
      versionId: added.body.version.id,
    });
    const [, second] = await jobsOf('titular', { agent: 'policy_reader' });
    expect(second).toMatchObject({
      triggerEvent: 'policy_version_added',
      subjectId: added.body.version.id,
      status: 'succeeded',
    });
    expect(second.subjectId).not.toBe(policy.versionId);
  });

  test('análisis confirmado: CoverageAI y ExclusionAI perfilan las cláusulas vigentes sin releer el PDF', async () => {
    const readerRuns = (await runsOf('titular', 'policy_reader')).length;
    const spy = spyProvider();
    const confirmed = await confirmByAnalysis('titular', policy);
    expect(confirmed.status).toBe(200);

    const profile = await jobsOf('titular', { agent: ['coverage_ai', 'exclusion_ai'], subjectId: policy.versionId });
    expect(profile.map((job) => job.agent).sort()).toEqual(['coverage_ai', 'exclusion_ai']);
    for (const job of profile)
      expect(job).toMatchObject({ triggerEvent: 'analysis_confirmed', triggerMode: 'automatic', status: 'succeeded' });
    // No se vuelve a leer el documento: ninguna ejecución nueva de PolicyReader ni herramientas de lectura.
    expect(await runsOf('titular', 'policy_reader')).toHaveLength(readerRuns);
    expect(callsOf(spy, 'policy_reader')).toBe(0);
    for (const agent of ['coverage_ai', 'exclusion_ai']) {
      const [run] = await runsOf('titular', agent);
      expect(run).toBeDefined();
      expect(toolsOf(run)).not.toEqual(expect.arrayContaining(['leer_paginas']));
      expect(toolsOf(run)).not.toContain('consultar_documento');
      expect(run.isSimulated).toBe(true);
    }

    const view = await as('titular').get(insightsUrl(policy));
    expect(view.body.analysis).toMatchObject({ confirmed: true });
    for (const kind of ['coverage', 'exclusions']) {
      expect(view.body[kind]).toMatchObject({
        kind,
        status: 'ready',
        stale: false,
        mode: 'simulated',
        canRequest: true,
      });
      expect(view.body[kind].generatedAt).toEqual(expect.any(String));
      expect(view.body[kind].data.points.length).toBeGreaterThan(0);
      expect(view.body[kind].data.points[0].citations.length).toBeGreaterThan(0);
    }
    // El cliente asegurado no recibe nombres técnicos de agente ni ids de trabajo.
    expect(JSON.stringify(view.body)).not.toMatch(/coverage_ai|exclusion_ai|policy_reader|jobId/);
  });

  test('confirmar de nuevo el mismo análisis no vuelve a gastar', async () => {
    const before = await countAll('titular');
    const spy = spyProvider();
    await confirmByAnalysis('titular', policy);
    expect(callsOf(spy)).toBe(0);
    expect(await countAll('titular')).toEqual(before);
  });
});

describe('trámites, finanzas y estimación de gasto', () => {
  let policy;
  let claimId;
  let requirementId;

  beforeAll(async () => {
    await createUser('tramites');
    policy = await createPolicy('tramites', 'SINT-INS-0002', { confirm: true });
  });

  test('trámite creado: DocumentCheck y luego ClaimAssistant encadenado', async () => {
    const created = await as('tramites').post('/api/claims', {
      policyId: policy.policyId,
      claimType: 'reimbursement',
      title: 'Reembolso sintético de insights',
      eventDate: '2026-12-01',
      amountRequested: '120.00',
      currency: 'CRC',
    });
    expect(created.status).toBe(201);
    claimId = created.body.claim.id;
    requirementId = created.body.claim.requirements[0].id;
    expect(created.body.claim.requirements.length).toBeGreaterThan(0);

    const [check, guidance] = await jobsOf('tramites', { subjectId: claimId });
    expect(check).toMatchObject({ agent: 'document_check', triggerEvent: 'claim_created', status: 'succeeded' });
    expect(guidance).toMatchObject({ agent: 'claim_assistant', parentJobId: check.id, status: 'succeeded' });
    expect(new Date(guidance.startedAt).getTime()).toBeGreaterThanOrEqual(new Date(check.finishedAt).getTime());

    const view = await as('tramites').get(`/api/claims/${claimId}/insights`);
    expect(view.status).toBe(200);
    expect(view.body.documentCheck).toMatchObject({ kind: 'document_check', status: 'ready', stale: false });
    expect(view.body.documentCheck.data.missingCount).toBeGreaterThan(0);
    expect(view.body.guidance).toMatchObject({ kind: 'claim_guidance', status: 'ready', stale: false });
    expect(view.body.guidance.data.points.length).toBeGreaterThan(0);
  });

  test('documento asociado y cambio de estado repiten la cadena; editar notas no activa nada', async () => {
    const upload = await request(app)
      .post('/api/documents')
      .set('Authorization', `Bearer ${tokens.tramites}`)
      .field('category', 'personal_private')
      .attach('file', createSyntheticPdf('Factura privada sintética.'), {
        filename: 'factura.pdf',
        contentType: 'application/pdf',
      });
    expect(upload.status).toBe(201);
    let total = (await jobsOf('tramites', { subjectId: claimId })).length;
    const grew = async (extra) => {
      const now = (await jobsOf('tramites', { subjectId: claimId })).length;
      expect(now).toBe(total + extra);
      total = now;
    };

    const attach = await as('tramites').post(`/api/claims/${claimId}/documents`, {
      documentId: upload.body.document.id,
    });
    expect(attach.status).toBeLessThan(300);
    await grew(2);
    expect((await jobsOf('tramites', { triggerEvent: 'claim_document_attached' }))[0].agent).toBe('document_check');

    const fulfilled = await as('tramites').patch(`/api/claims/${claimId}/requirements/${requirementId}`, {
      fulfilled: true,
    });
    expect(fulfilled.status).toBe(200);
    // Alternar un requisito justo después de un análisis reciente no reencola (antirrebote de 60 s).
    await grew(0);
    const status = await as('tramites').patch(`/api/claims/${claimId}`, { status: 'submitted', note: 'Presentado' });
    expect(status.status).toBe(200);
    const events = (await jobsOf('tramites', { subjectId: claimId })).map((job) => job.triggerEvent);
    expect(events).toContain('claim_status_changed');

    const fresh = (await as('tramites').get(`/api/claims/${claimId}/insights`)).body;
    expect(fresh.documentCheck).toMatchObject({ status: 'ready', stale: false });
    expect(fresh.guidance).toMatchObject({ status: 'ready', stale: false });
    // Edición sin cambio de estado: ningún trabajo, ninguna llamada al modelo.
    const before = await countAll('tramites');
    const spy = spyProvider();
    const edited = await as('tramites').patch(`/api/claims/${claimId}`, { description: 'Nota actualizada' });
    expect(edited.status).toBe(200);
    expect(callsOf(spy)).toBe(0);
    expect(await countAll('tramites')).toEqual(before);

    const guidance = (await as('tramites').get(`/api/claims/${claimId}/insights`)).body.guidance;
    // El cambio queda en el historial: la orientación se marca obsoleta, sin recalcularse.
    expect(guidance).toMatchObject({ status: 'ready', stale: true });
  });

  test('un trámite en estado terminal no activa ClaimAssistant', async () => {
    const approved = await as('tramites').patch(`/api/claims/${claimId}`, {
      status: 'partially_approved',
      amountApproved: '120.00',
    });
    expect(approved.status).toBe(200);
    const assistant = await jobsOf('tramites', { agent: 'claim_assistant', subjectId: claimId });
    expect(assistant.at(-1)).toMatchObject({ status: 'skipped', skipReason: 'TERMINAL_STATE' });
    const view = await as('tramites').get(`/api/claims/${claimId}/insights`);
    expect(view.body.guidance).toMatchObject({ status: 'ready', stale: true });
  });

  test('finanzas: el análisis es explícito, se reutiliza por huella y queda obsoleto sin llamar al modelo', async () => {
    const empty = await as('tramites').get('/api/finance/insights?currency=CRC');
    expect(empty.body.insights).toMatchObject({ kind: 'financial', status: 'not_started' });

    const expense = (amount, description) =>
      as('tramites').post('/api/finance/expenses', {
        policyId: policy.policyId,
        expenseType: 'premium',
        description,
        amount,
        currency: 'CRC',
        incurredOn: '2026-12-03',
      });
    expect((await expense('200.10', 'Prima sintética')).status).toBe(201);
    // Registrar un gasto no activa IA.
    expect(await jobsOf('tramites', { agent: 'financial_insights' })).toHaveLength(0);

    const spy = spyProvider();
    const first = await as('tramites').post('/api/finance/insights', { currency: 'CRC' });
    expect(first.status).toBe(200);
    expect(first.body).toMatchObject({
      cached: false,
      insights: { kind: 'financial', status: 'ready', mode: 'simulated' },
    });
    expect(first.body.insights.data.metrics.currencies[0]).toMatchObject({ currency: 'CRC', premiums: '200.10' });
    const used = callsOf(spy, 'financial_insights');
    expect(used).toBeGreaterThan(0);

    const again = await as('tramites').post('/api/finance/insights', { currency: 'CRC' });
    expect(again.body.cached).toBe(true);
    expect(callsOf(spy, 'financial_insights')).toBe(used);
    expect(await jobsOf('tramites', { agent: 'financial_insights' })).toHaveLength(1);

    expect((await expense('50.00', 'Otra prima')).status).toBe(201);
    // Un gasto nuevo no encola nada ni llama al modelo: el titular decide si actualiza.
    const afterChange = await as('tramites').get('/api/finance/insights?currency=CRC');
    expect(afterChange.body.insights).toMatchObject({ status: 'ready', stale: true });
    expect(callsOf(spy, 'financial_insights')).toBe(used);
    expect(await jobsOf('tramites', { agent: 'financial_insights' })).toHaveLength(1);
  });

  test('finanzas sin movimientos: cierre sin llamada al modelo', async () => {
    const spy = spyProvider();
    const response = await as('otro').post('/api/finance/insights', { currency: 'CRC' });
    expect(response.status).toBe(200);
    expect(callsOf(spy)).toBe(0);
    expect(response.body.insights).toMatchObject({ status: 'waiting_user', reason: 'NO_DATA', canRequest: false });
    expect((await jobsOf('otro', { agent: 'financial_insights' }))[0]).toMatchObject({
      status: 'skipped',
      skipReason: 'NO_DATA',
    });
  });

  test('estimación de gasto: el escenario repetido no gasta y cada escenario nuevo es otro resultado', async () => {
    const spy = spyProvider();
    const estimate = (body) => as('tramites').post(`/api/policies/${policy.policyId}/cost-estimate`, body);
    const first = await estimate({ amount: '500000.00', currency: 'CRC', scenario: 'Hospitalización' });
    expect(first.status).toBe(200);
    expect(first.body).toMatchObject({ cached: false, estimate: { kind: 'cost', status: 'ready', mode: 'none' } });
    expect(first.body.estimate.data).toMatchObject({ calculation: null, missingParameters: expect.any(Array) });
    const used = callsOf(spy, 'cost_advisor');
    expect(used).toBe(0);

    const same = await estimate({ amount: '500000.00', currency: 'CRC', scenario: '  hospitalización ' });
    expect(same.body.cached).toBe(true);
    expect(callsOf(spy, 'cost_advisor')).toBe(used);

    expect((await estimate({ amount: '900000.00', currency: 'CRC', scenario: 'Hospitalización' })).body.cached).toBe(
      false,
    );
    const list = await as('tramites').get(`/api/policies/${policy.policyId}/cost-estimates`);
    expect(list.body.estimates).toHaveLength(2);
    // Los importes del escenario no se duplican en metadatos; el dato personal no queda persistido aquí.
    expect(list.body.estimates.every((item) => item.amount === null)).toBe(true);

    expect((await estimate({ amount: '0', currency: 'CRC' })).status).toBe(400);
    expect((await estimate({ amount: '10.00', currency: 'CRC', userId: users.otro })).status).toBe(400);
  });

  test('ningún GET encola trabajos ni llama al modelo, aunque los datos estén obsoletos', async () => {
    const spy = spyProvider();
    const before = { titular: await countAll('tramites'), otro: await countAll('otro') };
    const urls = [
      insightsUrl(policy),
      `/api/claims/${claimId}/insights`,
      '/api/documents/insights',
      '/api/finance/insights',
      '/api/finance/insights?currency=USD&from=2026-01-01&to=2026-12-31',
      `/api/policies/${policy.policyId}/cost-estimates`,
      `${base(policy)}/analysis`,
      '/api/claims',
      '/api/finance/summary',
    ];
    for (const url of urls) {
      expect((await as('tramites').get(url)).status).toBe(200);
      expect((await as('tramites').get(url)).status).toBe(200);
    }
    expect(callsOf(spy)).toBe(0);
    expect({ titular: await countAll('tramites'), otro: await countAll('otro') }).toEqual(before);

    const documents = await as('tramites').get('/api/documents/insights');
    expect(documents.body.items.length).toBeGreaterThan(0);
    expect(documents.body.items.map((item) => item.context.type)).toEqual(expect.arrayContaining(['policy', 'claim']));
  });
});

describe('idempotencia y concurrencia', () => {
  let policy;

  beforeAll(async () => {
    await createUser('motor');
    policy = await createPolicy('motor', 'SINT-INS-0003', { confirm: true });
  });

  test('el mismo evento repetido colapsa en una sola ejecución', async () => {
    const before = await countAll('motor');
    const spy = spyProvider();
    const payload = { policyId: policy.policyId, versionId: policy.versionId };
    for (let i = 0; i < 3; i += 1) {
      expect(await jobs.emitSafely(ctxOf('motor'), 'analysis_confirmed', payload)).toEqual({
        queued: 0,
        skipped: ['RESULT_CURRENT', 'RESULT_CURRENT'],
      });
    }
    expect(callsOf(spy)).toBe(0);
    expect(await countAll('motor')).toEqual(before);
    const hashes = (await jobsOf('motor', { subjectId: policy.versionId, agent: 'coverage_ai' })).map(
      (job) => job.idempotencyKey,
    );
    expect(new Set(hashes).size).toBe(hashes.length);
  });

  test('la misma entrada insertada dos veces produce un solo trabajo (clave única)', async () => {
    const subjectId = crypto.randomUUID();
    const entry = {
      userId: users.motor,
      agent: 'coverage_ai',
      triggerEvent: 'insights_refresh_requested',
      triggerMode: 'explicit',
      subjectType: 'policy_version',
      subjectId,
      agentVersion: 'prueba.v1',
      inputHash: 'a'.repeat(64),
      idempotencyKey: crypto.createHash('sha256').update(`idem-${subjectId}`).digest('hex'),
      status: 'queued',
    };
    const results = await Promise.all([queue.enqueue(entry), queue.enqueue(entry), queue.enqueue(entry)]);
    expect(results.filter((item) => item.created)).toHaveLength(1);
    expect(new Set(results.map((item) => item.job.id)).size).toBe(1);
    expect(await AgentJob.count({ where: { userId: users.motor, subjectId } })).toBe(1);
    await AgentJob.destroy({ where: { subjectId } });
  });

  test('SKIP LOCKED: varios reclamos simultáneos del mismo trabajo solo tienen un ganador', async () => {
    const subjectId = crypto.randomUUID();
    const { job } = await queue.enqueue({
      userId: users.motor,
      agent: 'coverage_ai',
      triggerEvent: 'insights_refresh_requested',
      triggerMode: 'explicit',
      subjectType: 'policy_version',
      subjectId,
      agentVersion: 'prueba.v1',
      inputHash: 'b'.repeat(64),
      idempotencyKey: crypto.createHash('sha256').update(`skip-${subjectId}`).digest('hex'),
      status: 'queued',
    });
    const claims = await Promise.all(
      Array.from({ length: 8 }, () => queue.claim({ workerId: crypto.randomUUID(), events: [], id: job.id })),
    );
    expect(claims.filter(Boolean)).toHaveLength(1);
    const stored = await AgentJob.findByPk(job.id);
    expect(stored).toMatchObject({ status: 'running', attempts: 1 });
    expect(stored.leaseExpiresAt.getTime()).toBeGreaterThan(Date.now());
    await AgentJob.destroy({ where: { id: job.id } });
  });

  test('dos «Actualizar» simultáneos crean un único trabajo por agente y una sola ejecución', async () => {
    const fresh = await createPolicy('motor', 'SINT-INS-0004');
    // Se confirma sin pasar por la ruta, para que el perfil no se genere solo.
    await reader.confirm(ctxOf('motor'), fresh.policyId, fresh.versionId);
    expect(await jobsOf('motor', { subjectId: fresh.versionId, agent: ['coverage_ai', 'exclusion_ai'] })).toHaveLength(
      0,
    );

    const spy = spyProvider();
    const refresh = () => as('motor').post(`${insightsUrl(fresh)}/refresh`, {});
    const responses = await Promise.all([refresh(), refresh()]);
    expect(responses.map((response) => response.status)).toEqual([202, 202]);

    for (const agent of ['coverage_ai', 'exclusion_ai']) {
      const rows = await jobsOf('motor', { subjectId: fresh.versionId, agent });
      expect(rows).toHaveLength(1);
      expect(rows[0]).toMatchObject({ status: 'succeeded', attempts: 1, triggerMode: 'explicit' });
      expect(await resultsOf('motor', { agent, subjectId: fresh.versionId })).toHaveLength(1);
      expect(callsOf(spy, agent)).toBeGreaterThan(0);
    }
    const runs = await runsOf('motor', 'coverage_ai');
    expect(runs.filter((run) => run.policyVersionId === fresh.versionId)).toHaveLength(1);
  });
});

describe('reintentos y recuperación de huérfanos', () => {
  test('un fallo del proveedor se reintenta de forma explícita hasta 3 veces y se detiene', async () => {
    const target = await createPolicy('motor', 'SINT-INS-0005');
    await reader.confirm(ctxOf('motor'), target.policyId, target.versionId);
    const spy = spyProvider().mockRejectedValue(
      new AppError(502, 'AI_PROVIDER_ERROR', 'Fallo sintético del proveedor'),
    );
    const refresh = () => as('motor').post(`${insightsUrl(target)}/refresh`, {});

    for (let attempt = 1; attempt <= 3; attempt += 1) {
      const response = await refresh();
      expect(response.status).toBe(202);
      expect(response.body.coverage).toMatchObject({
        status: 'failed',
        reason: attempt === 3 ? 'ATTEMPTS_EXCEEDED' : 'PROVIDER_ERROR',
      });
      const [job] = await jobsOf('motor', { subjectId: target.versionId, agent: 'coverage_ai' });
      expect(job).toMatchObject({ status: 'failed', attempts: attempt });
      expect(job.errorCode).toBe('AI_PROVIDER_ERROR');
    }
    const callsAfterThree = callsOf(spy, 'coverage_ai');
    expect(callsAfterThree).toBeGreaterThanOrEqual(3);

    // El cuarto intento ya no llega al proveedor y la lectura dice que no se puede solicitar.
    const fourth = await refresh();
    expect(fourth.status).toBe(202);
    expect(fourth.body.coverage).toMatchObject({ status: 'failed', reason: 'ATTEMPTS_EXCEEDED', canRequest: false });
    expect(callsOf(spy, 'coverage_ai')).toBe(callsAfterThree);
    const rows = await jobsOf('motor', { subjectId: target.versionId, agent: 'coverage_ai' });
    expect(rows).toHaveLength(1);
    expect(rows[0].attempts).toBe(3);
    // Ninguna respuesta del cliente contiene texto del proveedor.
    expect(JSON.stringify(fourth.body)).not.toContain('Fallo sintético');
  });

  test('recuperación de huérfanos: vuelve a la cola, falla al agotar intentos y un trabajo en línea no se reanuda', async () => {
    const make = async (overrides) => {
      const subjectId = crypto.randomUUID();
      const { job } = await queue.enqueue({
        userId: users.motor,
        agent: 'coverage_ai',
        triggerEvent: 'insights_refresh_requested',
        triggerMode: 'explicit',
        subjectType: 'policy_version',
        subjectId,
        agentVersion: 'prueba.v1',
        inputHash: crypto.randomBytes(32).toString('hex'),
        idempotencyKey: crypto.randomBytes(32).toString('hex'),
        status: 'queued',
        ...overrides,
      });
      return job.id;
    };
    const expire = (id, attempts) =>
      sequelize.query(
        `UPDATE agent_jobs SET status = 'running', attempts = :attempts, locked_by = gen_random_uuid(),
           lease_expires_at = now() - interval '1 minute' WHERE id = :id`,
        { replacements: { id, attempts } },
      );
    const retry = await make({});
    const exhausted = await make({});
    const inline = await make({
      triggerEvent: 'cost_estimate_requested',
      agent: 'cost_advisor',
      subjectType: 'policy',
    });
    const alive = await make({});
    await expire(retry, 1);
    await expire(exhausted, 3);
    await expire(inline, 1);
    await sequelize.query(
      `UPDATE agent_jobs SET status = 'running', attempts = 1, lease_expires_at = now() + interval '60 seconds' WHERE id = :id`,
      { replacements: { id: alive } },
    );

    expect(await jobs.recover()).toBe(3);
    expect(await AgentJob.findByPk(retry)).toMatchObject({
      status: 'queued',
      errorCode: 'JOB_ORPHANED',
      lockedBy: null,
      attempts: 1,
    });
    expect(await AgentJob.findByPk(exhausted)).toMatchObject({
      status: 'failed',
      errorCode: 'JOB_ORPHANED',
      attempts: 3,
    });
    expect(await AgentJob.findByPk(inline)).toMatchObject({ status: 'failed', errorCode: 'JOB_ORPHANED' });
    expect(await AgentJob.findByPk(alive)).toMatchObject({ status: 'running' });

    // El reintento cuenta como intento y, al vaciar, el trabajo siempre se cierra (nunca queda en running).
    await sequelize.query("UPDATE agent_jobs SET status = 'failed', finished_at = now() WHERE id = :id", {
      replacements: { id: alive },
    });
    expect(await jobs.drain()).toBeGreaterThanOrEqual(1);
    const closed = await AgentJob.findByPk(retry);
    expect(closed.status).not.toBe('running');
    expect(closed.attempts).toBe(2);
    expect(closed.errorCode).toBe('NOT_FOUND');
    await AgentJob.destroy({ where: { id: [retry, exhausted, inline, alive] } });
  });
});

describe('consentimiento y límites', () => {
  test('sin consentimiento nada se ejecuta; otorgarlo después no lanza análisis retroactivos', async () => {
    await createUser('sin', { consent: false });
    const spy = spyProvider();
    const target = await createPolicy('sin', 'SINT-INS-0006');
    const rows = await jobsOf('sin');
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({
      agent: 'policy_reader',
      status: 'skipped',
      skipReason: 'CONSENT_REQUIRED',
      attempts: 0,
    });
    expect(callsOf(spy)).toBe(0);
    expect(await runsOf('sin')).toHaveLength(0);
    expect(await resultsOf('sin')).toHaveLength(0);

    const view = await as('sin').get(insightsUrl(target));
    expect(view.body.coverage).toMatchObject({ status: 'waiting_user', reason: 'CONSENT_REQUIRED', data: null });
    // Solicitar sin consentimiento responde 403 y no deja trabajos nuevos.
    const refresh = await as('sin').post(`${insightsUrl(target)}/refresh`, {});
    expect(refresh.status).toBe(403);
    expect(refresh.body.error).toBe('AI_CONSENT_REQUIRED');
    expect(
      (
        await as('sin').post(`/api/policies/${target.policyId}/cost-estimate`, {
          amount: '10.00',
          currency: 'CRC',
          versionId: target.versionId,
        })
      ).status,
    ).toBe(403);
    expect((await as('sin').post('/api/finance/insights', {})).status).toBe(403);

    const before = await countAll('sin');
    expect((await as('sin').put('/api/privacy/consents/ai_processing', { decision: 'granted' })).status).toBe(200);
    expect(await countAll('sin')).toEqual(before);
    expect(callsOf(spy)).toBe(0);
  });

  test('revocar el consentimiento cancela los trabajos en cola y detiene los eventos siguientes', async () => {
    await createUser('revoca');
    const confirmed = await createPolicy('revoca', 'SINT-INS-0007', { confirm: true });
    const subjectId = crypto.randomUUID();
    const { job } = await queue.enqueue({
      userId: users.revoca,
      agent: 'coverage_ai',
      triggerEvent: 'analysis_confirmed',
      triggerMode: 'automatic',
      subjectType: 'policy_version',
      subjectId,
      agentVersion: 'prueba.v1',
      inputHash: 'c'.repeat(64),
      idempotencyKey: 'd'.repeat(64),
      status: 'queued',
    });
    const revoked = await as('revoca').put('/api/privacy/consents/ai_processing', { decision: 'revoked' });
    expect(revoked.status).toBe(200);
    expect(await AgentJob.findByPk(job.id)).toMatchObject({ status: 'skipped', skipReason: 'CONSENT_REVOKED' });
    // Ya cancelado: el vaciado no lo toma.
    const spy = spyProvider();
    await jobs.drain();
    expect(callsOf(spy)).toBe(0);
    expect(await AgentJob.findByPk(job.id)).toMatchObject({ status: 'skipped', attempts: 0 });

    // Eventos posteriores a la revocación: se registran omitidos y no llegan al modelo.
    const runs = (await runsOf('revoca')).length;
    const other = await createPolicy('revoca', 'SINT-INS-0012');
    const claim = await as('revoca').post('/api/claims', {
      policyId: confirmed.policyId,
      claimType: 'reimbursement',
      title: 'Trámite tras revocar',
      eventDate: '2026-12-01',
      amountRequested: '10.00',
      currency: 'CRC',
    });
    expect(claim.status).toBe(201);
    expect(await jobsOf('revoca', { subjectId: other.versionId })).toEqual([
      expect.objectContaining({ agent: 'policy_reader', status: 'skipped', skipReason: 'CONSENT_REQUIRED' }),
    ]);
    expect(await jobsOf('revoca', { subjectId: claim.body.claim.id })).toEqual([
      expect.objectContaining({
        agent: 'document_check',
        status: 'skipped',
        skipReason: 'CONSENT_REQUIRED',
        attempts: 0,
      }),
    ]);
    expect(await runsOf('revoca')).toHaveLength(runs);
    expect(callsOf(spy)).toBe(0);
    const view = await as('revoca').get(`/api/claims/${claim.body.claim.id}/insights`);
    expect(view.body.documentCheck).toMatchObject({ status: 'waiting_user', reason: 'CONSENT_REQUIRED' });
  });

  test('el límite diario de activaciones automáticas omite el trabajo, pero lo explícito sigue disponible', async () => {
    await createUser('limite');
    const filler = Array.from({ length: env.AGENT_AUTO_DAILY_LIMIT }, (_, index) => ({
      userId: users.limite,
      agent: 'coverage_ai',
      triggerEvent: 'analysis_confirmed',
      triggerMode: 'automatic',
      subjectType: 'policy_version',
      subjectId: crypto.randomUUID(),
      agentVersion: 'prueba.v1',
      inputHash: String(index).padStart(64, '0'),
      idempotencyKey: String(index + 100).padStart(64, '0'),
      status: 'succeeded',
      attempts: 1,
      finishedAt: new Date(),
    }));
    await AgentJob.bulkCreate(filler);
    const spy = spyProvider();
    const target = await createPolicy('limite', 'SINT-INS-0008');
    expect((await jobsOf('limite', { agent: 'policy_reader' }))[0]).toMatchObject({
      status: 'skipped',
      skipReason: 'AUTO_LIMIT',
      triggerMode: 'automatic',
    });
    expect(callsOf(spy)).toBe(0);
    expect(await runsOf('limite')).toHaveLength(0);

    // La solicitud explícita del titular no cuenta contra el tope automático.
    const explicit = await as('limite').post(`${base(target)}/analysis`, {});
    expect(explicit.status).toBe(200);
    expect(explicit.body.status).toBe('needs_review');
    expect(callsOf(spy, 'policy_reader')).toBeGreaterThan(0);
  });
});

describe('resultados superados y citas históricas', () => {
  test('un resultado nuevo sustituye al vigente sin borrar las citas del anterior', async () => {
    await createUser('historia');
    const target = await createPolicy('historia', 'SINT-INS-0009', { confirm: true });
    const [first] = await resultsOf('historia', { agent: 'coverage_ai', subjectId: target.versionId });
    expect(first.supersededAt).toBeNull();
    const oldCitations = await models.AiCitation.findAll({ where: { aiInteractionId: first.interactionId } });
    expect(oldCitations.length).toBeGreaterThan(0);
    const cited = oldCitations.map((row) => row.extractedClauseId).filter(Boolean);
    expect(cited.length).toBeGreaterThan(0);

    // Una cláusula nueva cambia la huella: la lectura marca obsoleto y «Actualizar» genera otro resultado.
    await models.ExtractedClause.create({
      policyVersionId: target.versionId,
      clauseType: 'coverage',
      title: 'Cobertura odontológica',
      sectionRef: 'Sintético 9',
      pageNumber: 1,
      extractedValue: 'Cobertura: tratamiento odontológico preventivo hasta CRC 150000 por año.',
      confirmedAt: new Date(),
    });
    const stale = await as('historia').get(insightsUrl(target));
    expect(stale.body.coverage).toMatchObject({ status: 'ready', stale: true });
    const before = await countAll('historia');
    await as('historia').get(insightsUrl(target));
    expect(await countAll('historia')).toEqual(before);

    const refreshed = await as('historia').post(`${insightsUrl(target)}/refresh`, {});
    expect(refreshed.status).toBe(202);
    expect(refreshed.body.coverage).toMatchObject({ status: 'ready', stale: false });

    const all = await resultsOf('historia', { agent: 'coverage_ai', subjectId: target.versionId });
    expect(all).toHaveLength(2);
    const [old, current] = all;
    expect(old.id).toBe(first.id);
    expect(old.supersededAt).not.toBeNull();
    expect(current.supersededAt).toBeNull();
    expect(current.interactionId).not.toBe(old.interactionId);

    // Las citas del resultado superado siguen intactas y resuelven a sus cláusulas, aunque se sustituyan.
    expect(await models.AiCitation.count({ where: { aiInteractionId: old.interactionId } })).toBe(oldCitations.length);
    await models.ExtractedClause.update({ supersededAt: new Date() }, { where: { id: cited } });
    const still = await models.AiCitation.findAll({ where: { aiInteractionId: old.interactionId } });
    expect(still).toHaveLength(oldCitations.length);
    expect(await models.ExtractedClause.count({ where: { id: cited } })).toBe(cited.length);
    expect(await models.AiInteraction.count({ where: { id: old.interactionId } })).toBe(1);
    // Solo hay un resultado vigente por sujeto.
    expect(all.filter((row) => row.supersededAt === null)).toHaveLength(1);
  });
});

describe('aislamiento y roles', () => {
  let policy;
  let claimId;

  beforeAll(async () => {
    await createUser('aislado');
    policy = await createPolicy('aislado', 'SINT-INS-0010', { confirm: true });
    const claim = await as('aislado').post('/api/claims', {
      policyId: policy.policyId,
      claimType: 'reimbursement',
      title: 'Trámite para aislamiento',
      eventDate: '2026-12-01',
      amountRequested: '10.00',
      currency: 'CRC',
    });
    claimId = claim.body.claim.id;
  });

  const routes = () => [
    ['get', insightsUrl(policy)],
    ['post', `${insightsUrl(policy)}/refresh`, {}],
    ['post', `${base(policy)}/coverage`, { question: '¿Qué cubre la hospitalización?' }],
    ['post', `${base(policy)}/exclusions`, { question: '¿Qué exclusiones debo revisar?' }],
    ['post', `/api/policies/${policy.policyId}/cost-estimate`, { amount: '10.00', currency: 'CRC' }],
    ['get', `/api/policies/${policy.policyId}/cost-estimates`],
    ['get', `/api/claims/${claimId}/insights`],
    ['post', `/api/claims/${claimId}/insights/refresh`, {}],
    ['get', `/api/finance/insights?policyId=${policy.policyId}`],
    ['post', '/api/finance/insights', { policyId: policy.policyId }],
  ];

  test('un recurso ajeno responde 404 sin encolar ni llamar al modelo', async () => {
    const spy = spyProvider();
    const before = await countAll('otro');
    for (const [method, url, body] of routes()) {
      const response = await as('otro')[method](url, body);
      expect([method, url, response.status]).toEqual([method, url, 404]);
    }
    expect(callsOf(spy)).toBe(0);
    expect(await countAll('otro')).toEqual(before);
    // El inventario de documentos del otro titular no contiene nada del titular.
    const documents = await as('otro').get('/api/documents/insights');
    expect(documents.status).toBe(200);
    expect(documents.body.items).toEqual([]);
    expect((await as('otro').get('/api/policies/no-es-uuid/versions/x/insights')).status).toBe(404);
  });

  test('gestor y administrador reciben 403; sin sesión, 401', async () => {
    const all = [...routes(), ['get', '/api/documents/insights']];
    for (const who of ['gestor', 'admin']) {
      for (const [method, url, body] of all) {
        const response = await as(who)[method](url, body);
        expect([who, method, url, response.status]).toEqual([who, method, url, 403]);
      }
    }
    for (const [method, url, body] of all) {
      const response = await request(app)[method](url).send(body);
      expect([method, url, response.status]).toEqual([method, url, 401]);
    }
    expect(await AgentJob.count({ where: { userId: [users.gestor, users.admin] } })).toBe(0);
  });
});

describe('baja de cuenta', () => {
  test('la baja del titular borra sus trabajos y resultados y no toca los de otros', async () => {
    const user = await createUser('baja');
    const target = await createPolicy('baja', 'SINT-INS-0011', { confirm: true });
    expect((await jobsOf('baja')).length).toBeGreaterThan(2);
    expect((await resultsOf('baja')).length).toBeGreaterThan(1);
    const witness = await countAll('titular');

    const login = await request(app)
      .post('/api/auth/login')
      .set('Origin', ORIGIN)
      .send({ email: `baja${DOMAIN}`, password: PASSWORD });
    const response = await request(app)
      .post('/api/auth/account/delete')
      .set('Authorization', `Bearer ${login.body.accessToken}`)
      .set('Origin', ORIGIN)
      .set('x-csrf-token', login.body.csrfToken)
      .set('Cookie', login.headers['set-cookie'])
      .send({ password: PASSWORD, confirmation: 'ELIMINAR MI CUENTA' });
    expect(response.status).toBe(200);

    await user.reload();
    expect(user.status).not.toBe('active');
    expect(await AgentJob.count({ where: { userId: users.baja } })).toBe(0);
    expect(await AgentResult.count({ where: { userId: users.baja } })).toBe(0);
    expect(
      await sequelize.query('SELECT count(*)::int AS n FROM agent_results WHERE policy_version_id = :id', {
        replacements: { id: target.versionId },
        type: QueryTypes.SELECT,
      }),
    ).toEqual([{ n: 0 }]);
    expect(await countAll('titular')).toEqual(witness);
  });
});
