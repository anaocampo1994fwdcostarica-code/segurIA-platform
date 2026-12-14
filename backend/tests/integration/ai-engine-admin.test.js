// ADR 0034 §10 contra seguria_test con proveedor SIMULADO: GET /api/admin/ai-engine solo para
// platform_admin, con agregados reales y sin contenido privado. Ninguna cifra se compara con un valor
// «de memoria»: las cuentas se calculan como diferencia entre lecturas antes y después de sembrar
// ejecuciones conocidas, de modo que el archivo no depende de lo que haya en la base.
process.env.AGENT_JOBS_ENABLED = 'true';
process.env.AGENT_JOBS_INLINE = 'true';
process.env.AGENT_AUTO_DAILY_LIMIT = '40';
// Este archivo supera las 100 solicitudes del límite global en memoria desde una misma IP.
process.env.RATE_LIMIT_MAX = '10000';
const crypto = require('node:crypto');
const { Op, QueryTypes } = require('sequelize');
const request = require('supertest');
const app = require('../../src/app');
const env = require('../../src/config/env');
const security = require('../../src/config/security');
const models = require('../../src/database/models');
const { hashPassword } = require('../../src/modules/identity-access/password.service');
const { resetAuthRateLimits } = require('../../src/modules/identity-access/auth.routes');
const storage = require('../../src/modules/document-management/document-storage.service');
const seeder = require('../../src/database/seeders/20261209000001-synthetic-ai-content');
const jobs = require('../../src/modules/insurance-intelligence/orchestration/agent-jobs.service');
const { buildAccessContext } = require('../../src/shared/access/access-context');
const { createPolicyPdf } = require('../../scripts/synthetic-policy-pdf');
const { uniquePdf } = require('../../scripts/unique-pdf');
const { withTestDatabase } = require('../support/assert-test-database');
const { deleteAuthArtifacts } = require('../support/auth-fixtures');
const { createTestUser, releaseTestAdmins } = require('../support/test-admin');

jest.setTimeout(120_000);
const DOMAIN = '@motor-ia.example.test';
const ORG_LEGAL_ID = 'SINT-MOTOR-IA-ORG';
const PASSWORD = 'Frase sintética del motor de IA 2026';
const ORIGIN = security.CORS_ALLOWED_ORIGINS[0];
const POLICY_NUMBER = 'SINT-MOTOR-IA-0001';
const SENTINEL = {
  chat: 'CENTINELA-CHAT-8841',
  step: 'CENTINELA-PASO-7312',
  memory: 'CENTINELA-MEMORIA-5520',
  result: 'CENTINELA-RESULTADO-9047',
  error: 'CENTINELA-ERROR-LIBRE-1163',
};
const { sequelize, User, AgentJob, AgentRun } = models;
const tokens = {};
const users = {};
const attemptIds = [];
let passwordHash;
let titularPolicy;

async function clear() {
  await releaseTestAdmins();
  await withTestDatabase(sequelize, async (transaction) => {
    const found = await User.findAll({ where: { email: { [Op.endsWith]: DOMAIN } }, attributes: ['id'], transaction });
    const userIds = found.map((row) => row.id);
    const where = { userId: userIds };
    await models.AgentResult.destroy({ where, transaction });
    await AgentJob.destroy({ where, transaction });
    await models.AgentMemory.destroy({ where, transaction });
    await AgentRun.destroy({ where, transaction });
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
  await sequelize.query('DELETE FROM ai_provider_attempts WHERE operation_id = ANY(CAST(:ids AS uuid[]))', {
    replacements: { ids: `{${attemptIds.join(',')}}` },
  });
}

async function createUser(who, { role = 'insured', consent = false, organizationId = null } = {}) {
  const user = await createTestUser(User, {
    fullName: `Persona Sintética ${who}`,
    email: `${who}${DOMAIN}`,
    passwordHash,
    role,
    status: 'active',
    emailVerifiedAt: new Date(),
  });
  if (organizationId) await models.OrganizationMembership.create({ userId: user.id, organizationId });
  users[who] = user;
  await resetAuthRateLimits();
  const login = await request(app)
    .post('/api/auth/login')
    .set('Origin', ORIGIN)
    .send({ email: `${who}${DOMAIN}`, password: PASSWORD });
  expect(login.status).toBe(200);
  tokens[who] = login.body.accessToken;
  if (consent)
    expect((await as(who).put('/api/privacy/consents/ai_processing', { decision: 'granted' })).status).toBe(200);
}

const as = (who) => {
  const auth = (call) => call.set('Authorization', `Bearer ${tokens[who]}`);
  return {
    get: (url) => auth(request(app).get(url)),
    post: (url, body = {}) => auth(request(app).post(url)).send(body),
    put: (url, body) => auth(request(app).put(url)).send(body),
  };
};

const overview = async (days = 7) => {
  const response = await as('admin').get(`/api/admin/ai-engine?days=${days}`);
  expect(response.status).toBe(200);
  return response;
};
const agentOf = (response, id) => response.body.agents.find((item) => item.agent === id);
/** Cadena decimal con 9 decimales -> nano-USD (entero exacto). */
const toNano = (usd) => BigInt(usd.replace('.', ''));

const seededJob = (overrides) => ({
  userId: users.sembrado.id,
  agent: 'cost_advisor',
  triggerEvent: 'cost_estimate_requested',
  triggerMode: 'explicit',
  subjectType: 'policy',
  subjectId: crypto.randomUUID(),
  agentVersion: 'prueba.v1',
  inputHash: crypto.randomBytes(32).toString('hex'),
  idempotencyKey: crypto.randomBytes(32).toString('hex'),
  status: 'succeeded',
  attempts: 1,
  finishedAt: new Date(),
  ...overrides,
});
const seededRun = (overrides) => ({
  id: crypto.randomUUID(),
  userId: users.sembrado.id,
  agent: 'cost_advisor',
  stopReason: 'final',
  promptVersion: 'prueba.v1',
  isSimulated: true,
  model: 'simulador-local',
  decisions: 2,
  toolCalls: 2,
  steps: [],
  inputTokens: 100,
  outputTokens: 20,
  latencyMs: 100,
  ...overrides,
});

beforeAll(async () => {
  await clear();
  passwordHash = await hashPassword(PASSWORD);
  await sequelize.transaction((transaction) => seeder.apply(sequelize, transaction));
  const organization = await models.Organization.create({
    name: 'Aseguradora sintética del motor',
    legalId: ORG_LEGAL_ID,
  });
  await createUser('admin', { role: 'platform_admin' });
  await createUser('gestor', { role: 'insurer_manager', organizationId: organization.id });
  await createUser('titular', { consent: true });
  await createUser('sembrado');

  // Actividad real con el proveedor simulado: lectura, perfil, conversación con texto identificable.
  const created = await request(app)
    .post('/api/policies')
    .set('Authorization', `Bearer ${tokens.titular}`)
    .field('policyType', 'medical')
    .field('policyNumber', POLICY_NUMBER)
    .field('startDate', '2026-01-01')
    .field('currency', 'CRC')
    .attach('file', uniquePdf(createPolicyPdf()), { filename: 'sintetica.pdf', contentType: 'application/pdf' });
  expect(created.status).toBe(201);
  titularPolicy = { policyId: created.body.policy.id, versionId: created.body.policy.versionId };
  // Desde ec532ba (2026-12-10) el alta de póliza no emite policy_created: se emite aquí de forma
  // explícita, con la misma llamada que hacía la ruta, para ejercitar la cola y el panel.
  await jobs.emitSafely(
    buildAccessContext({ userId: users.titular.id, sessionId: crypto.randomUUID(), role: 'insured' }),
    'policy_created',
    titularPolicy,
  );
  const base = `/api/ai/policies/${titularPolicy.policyId}/versions/${titularPolicy.versionId}`;
  expect((await as('titular').post(`${base}/analysis/confirm`)).status).toBe(200);
  const chat = await as('titular').post('/api/ai/conversations', titularPolicy);
  expect(chat.status).toBe(201);
  const reply = await as('titular').post(`/api/ai/conversations/${chat.body.conversation.id}/messages`, {
    message: `¿Qué cobertura tengo por hospitalización? ${SENTINEL.chat}`,
  });
  expect(reply.status).toBe(200);
});

afterAll(async () => {
  await clear();
  await sequelize.close();
});

describe('acceso', () => {
  test('solo platform_admin: asegurado y gestor reciben 403 y sin sesión 401', async () => {
    for (const who of ['titular', 'gestor']) {
      const response = await as(who).get('/api/admin/ai-engine');
      expect([who, response.status]).toEqual([who, 403]);
      expect(response.body).not.toHaveProperty('agents');
    }
    expect((await request(app).get('/api/admin/ai-engine')).status).toBe(401);
    const allowed = await as('admin').get('/api/admin/ai-engine');
    expect(allowed.status).toBe(200);
    expect(allowed.headers['cache-control']).toContain('no-store');
    expect(allowed.body.windowDays).toBe(7);
  });

  test('la ventana solo admite 1, 7 o 30 días', async () => {
    for (const days of [1, 7, 30]) expect((await overview(days)).body.windowDays).toBe(days);
    for (const days of ['0', '2', '365', 'abc', '7;DROP TABLE agent_runs', '']) {
      const response = await as('admin').get(`/api/admin/ai-engine?days=${encodeURIComponent(days)}`);
      expect([days, response.status]).toEqual([days, 400]);
    }
    expect((await as('admin').get('/api/admin/ai-engine?days=7&days=30')).status).toBe(400);
  });
});

describe('contenido y coherencia con ejecuciones sembradas', () => {
  const stepsWithSecrets = [
    { kind: 'tool', tool: 'calcular_estimacion', ok: true, text: SENTINEL.step, args: { nota: SENTINEL.step } },
    { kind: 'tool', tool: 'consultar_memoria', ok: false, result: SENTINEL.step },
    { kind: 'tool', tool: 'calcular_estimacion', ok: true },
    { kind: 'invalid_decision' },
    { kind: 'message', text: SENTINEL.step },
  ];
  let before;
  let after;
  let afterDay;

  beforeAll(async () => {
    const sembrado = users.sembrado.id;
    // Un trabajo en cola antiguo, uno en ejecución con arrendamiento vigente y uno huérfano ya cerrado.
    await AgentJob.bulkCreate([
      seededJob({ status: 'queued', attempts: 0, finishedAt: null }),
      seededJob({ status: 'running', leaseExpiresAt: new Date(Date.now() + 60_000), finishedAt: null }),
      seededJob({ status: 'failed', errorCode: 'JOB_ORPHANED' }),
    ]);
    await sequelize.query(
      "UPDATE agent_jobs SET created_at = now() - interval '5 minutes' WHERE user_id = :sembrado AND status = 'queued'",
      { replacements: { sembrado } },
    );
    before = await overview(7);

    await AgentRun.bulkCreate([
      seededRun({ latencyMs: 100, steps: stepsWithSecrets }),
      seededRun({ latencyMs: 200 }),
      seededRun({ latencyMs: 300, stopReason: 'step_limit', errorCode: 'AI_TIMEOUT' }),
      // Un código libre (con texto) no debe aparecer jamás en el panel.
      seededRun({ latencyMs: 400, stopReason: 'error', errorCode: SENTINEL.error, isSimulated: false }),
    ]);
    const old = seededRun({ latencyMs: 9000 });
    await AgentRun.create(old);
    await sequelize.query("UPDATE agent_runs SET created_at = now() - interval '10 days' WHERE id = :id", {
      replacements: { id: old.id },
    });
    await AgentJob.bulkCreate([
      seededJob({}),
      seededJob({ triggerEvent: 'insights_refresh_requested' }),
      seededJob({ status: 'skipped', skipReason: 'QUOTA', attempts: 0 }),
      seededJob({ status: 'failed', errorCode: 'PROCESSING_ERROR' }),
    ]);
    const operationId = crypto.randomUUID();
    attemptIds.push(operationId);
    await sequelize.query(
      `INSERT INTO ai_provider_attempts (operation_id, attempt, agent, model, thinking, status, reserved_nano, charged_nano)
       VALUES (:operationId, 1, 'cost_advisor', 'prueba', false, 'settled', 2000000, 1234567)`,
      { replacements: { operationId } },
    );
    await models.AgentMemory.create({
      userId: sembrado,
      agent: 'cost_advisor',
      memoryType: 'episodic',
      contentEncrypted: SENTINEL.memory,
      sourceFingerprint: 'f'.repeat(64),
      expiresAt: new Date(Date.now() + 86_400_000),
    });
    await models.AiInteraction.create({
      userId: sembrado,
      agent: 'cost_advisor',
      promptVersion: 'prueba.v1',
      status: 'answered',
      isSimulated: true,
      resultEncrypted: SENTINEL.result,
    });
    after = await overview(7);
    afterDay = await overview(1);
  });

  test('forma estable: solo conteos, códigos y etiquetas, con los ocho agentes', () => {
    expect(Object.keys(after.body).sort()).toEqual(
      ['agents', 'budget', 'privacy', 'provider', 'queue', 'windowDays'].sort(),
    );
    expect(after.body.agents.map((item) => item.agent)).toEqual([
      'policy_reader',
      'coverage_ai',
      'exclusion_ai',
      'cost_advisor',
      'document_check',
      'seguro_chat',
      'claim_assistant',
      'financial_insights',
    ]);
    for (const item of after.body.agents) {
      expect(Object.keys(item).sort()).toEqual(
        [
          'agent',
          'durationMs',
          'errorCodes',
          'jobs',
          'kind',
          'label',
          'origin',
          'runs',
          'stopReasons',
          'succeeded',
          'failed',
          'successRate',
          'tokens',
          'tools',
          'costUsd',
        ].sort(),
      );
      expect(item.runs).toBe(item.succeeded + item.failed);
      expect(item.origin.live + item.origin.simulated).toBe(item.runs);
    }
    expect(agentOf(after, 'cost_advisor')).toMatchObject({ label: 'CostAdvisor', kind: 'hybrid' });
    expect(agentOf(after, 'coverage_ai')).toMatchObject({ label: 'CoverageAI', kind: 'model' });
    expect(after.body.privacy).toMatch(/Sin contenido de documentos, conversaciones, memoria ni prompts/);
  });

  test('la respuesta no contiene texto de documentos, conversaciones, memoria ni ids de titular', () => {
    const text = JSON.stringify(after.body);
    const everything = JSON.stringify([after.body, afterDay.body]);
    for (const secret of Object.values(SENTINEL)) expect(everything).not.toContain(secret);
    const privateValues = [
      POLICY_NUMBER,
      titularPolicy.policyId,
      titularPolicy.versionId,
      'POLIZA SINTETICA',
      'Hospitalización',
      'hospitalización',
      'Factura original',
      'Persona Sintética',
      DOMAIN,
      ...Object.values(users).map((user) => user.id),
    ];
    for (const value of privateValues) expect(text).not.toContain(value);
    // Ningún identificador (UUID) en toda la respuesta: solo conteos.
    expect(text).not.toMatch(/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/i);
    expect(text).not.toMatch(/userId|user_id|email|contentEncrypted|resultEncrypted|result_encrypted|message/i);
  });

  test('las ejecuciones sembradas se reflejan con cifras exactas', () => {
    const [b, a] = [agentOf(before, 'cost_advisor'), agentOf(after, 'cost_advisor')];
    const delta = (pick) => pick(a) - pick(b);
    // 4 ejecuciones en la ventana (la de hace 10 días solo cuenta en 30 días).
    expect(delta((x) => x.runs)).toBe(4);
    expect(delta((x) => x.succeeded)).toBe(2);
    expect(delta((x) => x.failed)).toBe(2);
    expect(delta((x) => x.origin.simulated)).toBe(3);
    expect(delta((x) => x.origin.live)).toBe(1);
    expect(delta((x) => x.tokens.input)).toBe(400);
    expect(delta((x) => x.tokens.output)).toBe(80);
    expect(delta((x) => x.stopReasons.final ?? 0)).toBe(2);
    expect(delta((x) => x.stopReasons.step_limit ?? 0)).toBe(1);
    expect(delta((x) => x.stopReasons.error ?? 0)).toBe(1);
    // Solo herramientas de la traza, con llamadas y fallos; ninguna otra clase de paso.
    const tool = (item, name) => item.tools.find((entry) => entry.tool === name) ?? { calls: 0, failed: 0 };
    expect(tool(a, 'calcular_estimacion').calls - tool(b, 'calcular_estimacion').calls).toBe(2);
    expect(tool(a, 'calcular_estimacion').failed - tool(b, 'calcular_estimacion').failed).toBe(0);
    expect(tool(a, 'consultar_memoria').calls - tool(b, 'consultar_memoria').calls).toBe(1);
    expect(tool(a, 'consultar_memoria').failed - tool(b, 'consultar_memoria').failed).toBe(1);
    expect(a.tools.map((entry) => entry.tool)).not.toEqual(expect.arrayContaining(['invalid_decision', 'message']));
    // Costo: exacto en nano-USD y calculado del registro de intentos, no inventado.
    expect(toNano(a.costUsd) - toNano(b.costUsd)).toBe(1_234_567n);
    expect(a.costUsd).toMatch(/^\d+\.\d{9}$/);
    // Códigos de error: lista blanca; el texto libre queda fuera.
    const codes = a.errorCodes.map((entry) => entry.code);
    expect(codes).toContain('AI_TIMEOUT');
    expect(JSON.stringify(a.errorCodes)).not.toContain('CENTINELA');
    expect(a.errorCodes).toEqual([...a.errorCodes].sort((x, y) => y.count - x.count));
    expect(a.successRate).toBeCloseTo(a.succeeded / a.runs, 10);
  });

  test('latencias y ventanas: la ejecución de hace 10 días solo cuenta con 30 días', async () => {
    const [b, a] = [agentOf(before, 'cost_advisor'), agentOf(after, 'cost_advisor')];
    if (b.runs === 0) {
      // Base limpia: percentiles exactos de 100, 200, 300 y 400 ms.
      expect(a.durationMs).toEqual({ p50: 250, p95: 385 });
    }
    expect(a.durationMs.p50).toBeLessThanOrEqual(a.durationMs.p95);
    const month = await overview(30);
    expect(agentOf(month, 'cost_advisor').runs - a.runs).toBe(1);
    // Ventana de un día: las mismas cuatro ejecuciones recientes.
    expect(agentOf(afterDay, 'cost_advisor').runs).toBeGreaterThanOrEqual(4);
    expect(agentOf(afterDay, 'cost_advisor').runs).toBeLessThanOrEqual(a.runs);
  });

  test('trabajos y cola reflejan lo sembrado', () => {
    const [b, a] = [agentOf(before, 'cost_advisor').jobs, agentOf(after, 'cost_advisor').jobs];
    const count = (jobs, key, name) => jobs[key][name] ?? 0;
    expect(count(a, 'byStatus', 'succeeded') - count(b, 'byStatus', 'succeeded')).toBe(2);
    expect(count(a, 'byStatus', 'skipped') - count(b, 'byStatus', 'skipped')).toBe(1);
    expect(count(a, 'byStatus', 'failed') - count(b, 'byStatus', 'failed')).toBe(1);
    expect(count(a, 'byStatus', 'queued') - count(b, 'byStatus', 'queued')).toBe(0);
    expect(count(a, 'byStatus', 'running') - count(b, 'byStatus', 'running')).toBe(0);
    expect(count(a, 'skipReasons', 'QUOTA') - count(b, 'skipReasons', 'QUOTA')).toBe(1);
    expect(
      count(a, 'byTrigger', 'insights_refresh_requested') - count(b, 'byTrigger', 'insights_refresh_requested'),
    ).toBe(1);
    expect(count(a, 'byTrigger', 'cost_estimate_requested') - count(b, 'byTrigger', 'cost_estimate_requested')).toBe(3);

    expect(after.body.queue.queued - before.body.queue.queued).toBe(0);
    expect(after.body.queue.running - before.body.queue.running).toBe(0);
    expect(after.body.queue.orphanedRecovered - before.body.queue.orphanedRecovered).toBe(0);
    expect(after.body.queue.oldestQueuedAgeSec).toBeGreaterThanOrEqual(300);
  });

  test('un trabajo en línea con arrendamiento vencido se cierra como huérfano y el panel lo cuenta', async () => {
    const stale = await AgentJob.create(
      seededJob({ status: 'running', leaseExpiresAt: new Date(Date.now() - 60_000), finishedAt: null }),
    );
    const b = agentOf(after, 'cost_advisor').jobs.byStatus;
    expect(b.running ?? 0).toBeGreaterThanOrEqual(1);
    expect(await jobs.recover()).toBeGreaterThanOrEqual(1);
    expect(await stale.reload()).toMatchObject({
      status: 'failed',
      errorCode: 'JOB_ORPHANED',
      lockedBy: null,
      leaseExpiresAt: null,
    });
    const refreshed = await overview(7);
    // También se cierra el trabajo en línea que llevaba más de 5 minutos en cola (no puede reconstruirse).
    expect(refreshed.body.queue.orphanedRecovered - after.body.queue.orphanedRecovered).toBe(2);
    expect(refreshed.body.queue.queued).toBe(after.body.queue.queued - 1);
    expect(refreshed.body.queue.running).toBe(after.body.queue.running);
  });

  test('presupuesto y proveedor: configurados desde el entorno y marcados como simulados', async () => {
    const { budget, provider } = after.body;
    expect(provider).toEqual({ configured: 'simulated', mode: 'simulated', realExecution: 'off' });
    expect(budget.autoReservePct).toBe(env.AGENT_AUTO_BUDGET_RESERVE_PCT);
    const [{ committed }] = await sequelize.query(
      'SELECT committed_nano::text AS committed FROM ai_budget WHERE id = 1',
      {
        type: QueryTypes.SELECT,
      },
    );
    expect(toNano(budget.committedUsd)).toBe(BigInt(committed));
    const limit = toNano(budget.limitUsd);
    expect(toNano(budget.remainingUsd)).toBe(limit > BigInt(committed) ? limit - BigInt(committed) : 0n);
    expect(budget.limitUsd).toMatch(/^\d+\.\d{9}$/);
  });
});

describe('actividad real del proveedor simulado', () => {
  test('las ejecuciones reales de la póliza aparecen como simuladas y sin costo', async () => {
    const response = await overview(7);
    for (const id of ['policy_reader', 'coverage_ai', 'exclusion_ai']) {
      const item = agentOf(response, id);
      expect(item.runs).toBeGreaterThanOrEqual(1);
      expect(item.origin.simulated).toBeGreaterThanOrEqual(1);
      // El simulador no gasta: sin filas de intentos con cargo para estos agentes.
      expect(item.costUsd).toBe('0.000000000');
      expect(item.jobs.byStatus.succeeded ?? 0).toBeGreaterThanOrEqual(1);
    }
    expect(agentOf(response, 'coverage_ai').jobs.byTrigger.analysis_confirmed).toBeGreaterThanOrEqual(1);
    expect(agentOf(response, 'seguro_chat').runs).toBeGreaterThanOrEqual(1);
    expect(agentOf(response, 'coverage_ai').tools.length).toBeGreaterThan(0);
    // Un agente sin ejecuciones muestra ceros, nunca cifras inventadas.
    const idle = agentOf(response, 'financial_insights');
    if (idle.runs === 0) {
      expect(idle).toMatchObject({
        succeeded: 0,
        failed: 0,
        successRate: null,
        durationMs: { p50: null, p95: null },
        tokens: { input: 0, output: 0 },
        stopReasons: {},
        errorCodes: [],
        tools: [],
      });
    }
  });

  test('leer el panel no ejecuta agentes ni crea trabajos nuevos', async () => {
    const countJobs = () => AgentJob.count();
    const countRuns = () => AgentRun.count();
    const [jobsBefore, runsBefore] = [await countJobs(), await countRuns()];
    await overview(7);
    await overview(30);
    expect([await countJobs(), await countRuns()]).toEqual([jobsBefore, runsBefore]);
  });
});
