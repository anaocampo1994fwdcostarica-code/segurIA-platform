// ADR 0034 contra seguria_test con proveedor SIMULADO: bandeja de eventos transaccional (outbox),
// reconciliador, recuperación tras «reinicio», cerco de arrendamiento (fencing), enlace real de
// run_id/interaction_id y ausencia de llamadas al modelo por lecturas. Datos y PDF sintéticos.
process.env.AGENT_JOBS_ENABLED = 'true';
process.env.AGENT_JOBS_INLINE = 'true';
process.env.AGENT_AUTO_DAILY_LIMIT = '40';
process.env.RATE_LIMIT_MAX = '10000';
const crypto = require('node:crypto');
const { Op, QueryTypes } = require('sequelize');
const request = require('supertest');
const app = require('../../src/app');
const security = require('../../src/config/security');
const env = require('../../src/config/env');
const models = require('../../src/database/models');
const { hashPassword } = require('../../src/modules/identity-access/password.service');
const storage = require('../../src/modules/document-management/document-storage.service');
const provider = require('../../src/modules/insurance-intelligence/deepseek.service');
const outbox = require('../../src/modules/insurance-intelligence/agent-outbox.service');
const jobs = require('../../src/modules/insurance-intelligence/orchestration/agent-jobs.service');
const queue = require('../../src/modules/insurance-intelligence/orchestration/job-queue');
const results = require('../../src/modules/insurance-intelligence/orchestration/results.service');
const { handlers } = require('../../src/modules/insurance-intelligence/orchestration/handlers');
const claimsService = require('../../src/modules/claims-tracking/claims.service');
const { buildAccessContext } = require('../../src/shared/access/access-context');
const seeder = require('../../src/database/seeders/20261209000001-synthetic-ai-content');
const { createPolicyPdf } = require('../../scripts/synthetic-policy-pdf');
const { uniquePdf } = require('../../scripts/unique-pdf');
const { withTestDatabase } = require('../support/assert-test-database');
const { deleteAuthArtifacts } = require('../support/auth-fixtures');
const { createTestUser, releaseTestAdmins } = require('../support/test-admin');
const { resetAuthRateLimits } = require('../../src/modules/identity-access/auth.routes');

jest.setTimeout(120_000);
const DOMAIN = '@outbox.example.test';
const ORG_LEGAL_ID = 'SINT-OUTBOX-ORG';
const PASSWORD = 'Frase sintética de bandeja 2026';
const ORIGIN = security.CORS_ALLOWED_ORIGINS[0];
const { sequelize, User, AgentJob, AgentResult, AgentRun, AgentEvent, AgentMemory } = models;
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
    await AgentEvent.destroy({ where, transaction });
    await AgentMemory.destroy({ where, transaction });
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
    const policyIds = policies.map((row) => row.id);
    const versions = await models.PolicyVersion.findAll({
      where: { policyId: policyIds },
      attributes: ['id'],
      transaction,
    });
    await models.ExtractedClause.destroy({ where: { policyVersionId: versions.map((row) => row.id) }, transaction });
    await models.PolicyVersion.destroy({ where: { policyId: policyIds }, transaction });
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
const base = (target) => `/api/ai/policies/${target.policyId}/versions/${target.versionId}`;
const insightsUrl = (target) => `/api/policies/${target.policyId}/versions/${target.versionId}/insights`;

/**
 * Desde ec532ba (2026-12-10) el alta de póliza no emite policy_created ni escribe el evento en la
 * bandeja: la pantalla pide el análisis. La bandeja y la cola siguen soportando el evento; estas
 * pruebas lo emiten de forma explícita (misma llamada que hacía la ruta). «emit: false» deja el alta
 * como es hoy.
 */
/** Lo que hacían juntos el servicio (evento en la bandeja) y la ruta (vía directa) antes de ec532ba. */
async function emitPolicyCreated(who, target) {
  await sequelize.transaction((transaction) =>
    outbox.recordEvent(ctxOf(who), 'policy_created', target, { transaction }),
  );
  await jobs.emitSafely(ctxOf(who), 'policy_created', target);
}

async function createPolicy(who, number, { confirm = true, emit = true } = {}) {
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
  if (emit) await emitPolicyCreated(who, target);
  if (confirm) {
    expect((await as(who).post(`${base(target)}/analysis/confirm`, {})).status).toBe(200);
    expect((await as(who).post(`/api/policies/${target.policyId}/versions/${target.versionId}/confirm`)).status).toBe(
      200,
    );
  }
  return target;
}

const claimInput = (policy, title) => ({
  policyId: policy.policyId,
  claimType: 'reimbursement',
  title,
  eventDate: '2026-12-01',
  amountRequested: '90.00',
  currency: 'CRC',
});
/** Crea el trámite con el SERVICIO (sin la ruta): el evento queda en la bandeja y nadie lo emite. */
const createClaimSilently = async (who, policy, title) =>
  (await claimsService.create(ctxOf(who), claimInput(policy, title))).id;

const jobsOf = (who, where = {}) =>
  AgentJob.findAll({ where: { userId: users[who], ...where }, order: [['createdAt', 'ASC']] });
const eventsOf = (who, where = {}) =>
  AgentEvent.findAll({ where: { userId: users[who], ...where }, order: [['createdAt', 'ASC']] });
const spyProvider = () => jest.spyOn(provider, 'decide');
const sql = (text, replacements = {}) => sequelize.query(text, { replacements, type: QueryTypes.SELECT });
const expire = (id) =>
  sequelize.query("UPDATE agent_jobs SET lease_expires_at = now() - interval '1 minute' WHERE id = :id", {
    replacements: { id },
  });
const forget = async (who, versionId) => {
  await AgentResult.destroy({ where: { userId: users[who], agent: ['coverage_ai', 'exclusion_ai'] } });
  await AgentJob.destroy({
    where: { userId: users[who], agent: ['coverage_ai', 'exclusion_ai'], subjectId: versionId },
  });
  await AgentEvent.destroy({ where: { userId: users[who] } });
};
const queuedJob = async (userId, overrides = {}) => {
  const { job } = await queue.enqueue({
    userId,
    agent: 'coverage_ai',
    triggerEvent: 'insights_refresh_requested',
    triggerMode: 'explicit',
    subjectType: 'policy_version',
    subjectId: crypto.randomUUID(),
    agentVersion: 'prueba.v1',
    inputHash: crypto.randomBytes(32).toString('hex'),
    idempotencyKey: crypto.randomBytes(32).toString('hex'),
    status: 'queued',
    ...overrides,
  });
  return job;
};

beforeAll(async () => {
  await clear();
  passwordHash = await hashPassword(PASSWORD);
  await sequelize.transaction((transaction) => seeder.apply(sequelize, transaction));
  const organization = await models.Organization.create({
    name: 'Aseguradora sintética de bandeja',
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

describe('bandeja transaccional (outbox)', () => {
  test('el alta de póliza ya no escribe evento en la bandeja (ec532ba); emitido, la vía directa lo cierra', async () => {
    const policy = await createPolicy('titular', 'SINT-OBX-0001', { confirm: false, emit: false });
    expect(await eventsOf('titular', { event: 'policy_created' })).toHaveLength(0);
    expect(await jobsOf('titular')).toHaveLength(0);
    await emitPolicyCreated('titular', policy);
    const [created] = await eventsOf('titular', { event: 'policy_created' });
    expect(created).toMatchObject({ subjectType: 'policy_version', subjectId: policy.versionId, status: 'processed' });
    expect(created.processedAt).not.toBeNull();
    expect(created.fingerprint).toMatch(/^[0-9a-f]{64}$/);
    await as('titular').post(`${base(policy)}/analysis/confirm`, {});
    const confirmed = await eventsOf('titular', { event: 'analysis_confirmed' });
    expect(confirmed.length).toBeGreaterThan(0);
    expect(confirmed.every((e) => e.status === 'processed')).toBe(true);
  });

  test('un fallo posterior en la misma transacción no deja evento huérfano', async () => {
    const before = await AgentEvent.count({ where: { userId: users.titular } });
    await expect(
      sequelize.transaction(async (transaction) => {
        await outbox.recordEvent(ctxOf('titular'), 'claim_created', { claimId: crypto.randomUUID() }, { transaction });
        throw new Error('rollback sintético');
      }),
    ).rejects.toThrow('rollback sintético');
    expect(await AgentEvent.count({ where: { userId: users.titular } })).toBe(before);
  });

  test('es idempotente por usuario+evento+sujeto+huella', async () => {
    const claimId = crypto.randomUUID();
    const record = () =>
      sequelize.transaction((transaction) =>
        outbox.recordEvent(ctxOf('otro'), 'claim_created', { claimId }, { transaction }),
      );
    expect(await record()).toBe(true);
    expect(await record()).toBe(false);
    expect(await AgentEvent.count({ where: { userId: users.otro, subjectId: claimId } })).toBe(1);
    await AgentEvent.destroy({ where: { userId: users.otro } });
  });
});

describe('evento perdido y reinicio', () => {
  let policy;
  beforeAll(async () => {
    await createUser('perdido');
    policy = await createPolicy('perdido', 'SINT-OBX-0002');
  });

  test('el reconciliador convierte el evento pendiente en trabajos, una sola vez', async () => {
    const claimId = await createClaimSilently('perdido', policy, 'Trámite con evento perdido');
    const [event] = await eventsOf('perdido', { subjectId: claimId });
    expect(event).toMatchObject({ event: 'claim_created', status: 'pending' });
    expect(await jobsOf('perdido', { subjectId: claimId })).toHaveLength(0);

    const spy = spyProvider();
    expect((await jobs.reconcile()).converted).toBeGreaterThanOrEqual(1);
    expect((await eventsOf('perdido', { subjectId: claimId }))[0].status).toBe('processed');
    expect(await jobsOf('perdido', { subjectId: claimId, agent: 'document_check' })).toHaveLength(1);
    expect(spy).not.toHaveBeenCalled(); // reconciliar no gasta: solo encola

    await jobs.drain();
    const chain = await jobsOf('perdido', { subjectId: claimId });
    expect(chain.map((j) => j.agent)).toEqual(['document_check', 'claim_assistant']);
    expect(chain.every((j) => j.status === 'succeeded')).toBe(true);

    const total = await AgentJob.count({ where: { userId: users.perdido } });
    await jobs.reconcile();
    await jobs.drain();
    expect(await AgentJob.count({ where: { userId: users.perdido } })).toBe(total); // sin duplicados
  });

  test('bootstrap tras un «reinicio»: recupera el trabajo en curso y el evento pendiente', async () => {
    const claimId = await createClaimSilently('perdido', policy, 'Trámite tras reinicio');
    // Trabajo «en ejecución» de un proceso que murió (arrendamiento vencido).
    const orphan = await queuedJob(users.perdido);
    await sql(
      `UPDATE agent_jobs SET status = 'running', attempts = 1, locked_by = gen_random_uuid(),
         lease_token = gen_random_uuid(), lease_expires_at = now() - interval '1 minute' WHERE id = :id RETURNING id`,
      { id: orphan.id },
    );

    await jobs.bootstrap();
    const deadline = Date.now() + 30_000;
    const settled = async () => {
      const mine = await jobsOf('perdido', { [Op.or]: [{ id: orphan.id }, { subjectId: claimId }] });
      return mine.length >= 3 && mine.every((j) => !['queued', 'running'].includes(j.status));
    };
    while (!(await settled()) && Date.now() < deadline) await new Promise((r) => setTimeout(r, 200));
    expect(await settled()).toBe(true);
    expect((await AgentJob.findByPk(orphan.id)).status).not.toBe('running');
    expect((await eventsOf('perdido', { subjectId: claimId }))[0].status).toBe('processed');
    expect((await jobsOf('perdido', { subjectId: claimId })).map((j) => j.agent)).toEqual([
      'document_check',
      'claim_assistant',
    ]);
  });
});

describe('red de seguridad del reconciliador', () => {
  let policy;
  beforeAll(async () => {
    await createUser('seguridad');
    policy = await createPolicy('seguridad', 'SINT-OBX-0003');
  });

  test('análisis confirmado sin perfil ni trabajo: se encola una vez', async () => {
    await forget('seguridad', policy.versionId);
    expect(await jobsOf('seguridad', { agent: ['coverage_ai', 'exclusion_ai'] })).toHaveLength(0);
    // Con la gracia por defecto, un hecho tan reciente aún no se toca.
    await jobs.reconcile();
    expect(await jobsOf('seguridad', { agent: ['coverage_ai', 'exclusion_ai'] })).toHaveLength(0);

    await jobs.reconcile({ graceSeconds: 0 });
    const queued = await jobsOf('seguridad', { agent: ['coverage_ai', 'exclusion_ai'] });
    expect(queued.map((j) => j.agent).sort()).toEqual(['coverage_ai', 'exclusion_ai']);
    expect(queued.every((j) => j.triggerMode === 'automatic' && j.status === 'queued')).toBe(true);
    await jobs.reconcile({ graceSeconds: 0 });
    expect(await jobsOf('seguridad', { agent: ['coverage_ai', 'exclusion_ai'] })).toHaveLength(2);

    await jobs.drain();
    const view = await as('seguridad').get(insightsUrl(policy));
    expect(view.body.coverage).toMatchObject({ status: 'ready', stale: false });
    expect(view.body.exclusions).toMatchObject({ status: 'ready', stale: false });
  });

  test('trámite con huella cambiada sin trabajo posterior: se encola de nuevo, solo una vez', async () => {
    const created = await as('seguridad').post('/api/claims', claimInput(policy, 'Trámite con huella cambiada'));
    expect(created.status).toBe(201);
    const claimId = created.body.claim.id;
    const requirementId = created.body.claim.requirements[0].id;
    const before = await jobsOf('seguridad', { agent: 'document_check', subjectId: claimId });
    expect(before).toHaveLength(1);

    // Cambio de negocio sin evento ni emisión (el servicio, no la ruta).
    await claimsService.setRequirement(ctxOf('seguridad'), claimId, requirementId, true);
    await jobs.reconcile({ graceSeconds: 0 });
    const after = await jobsOf('seguridad', { agent: 'document_check', subjectId: claimId });
    expect(after).toHaveLength(2);
    expect(after[1]).toMatchObject({ status: 'queued', triggerMode: 'automatic' });
    expect(after[1].inputHash).not.toBe(before[0].inputHash);
    await jobs.reconcile({ graceSeconds: 0 });
    expect(await jobsOf('seguridad', { agent: 'document_check', subjectId: claimId })).toHaveLength(2);
    await jobs.drain();
  });

  test('respeta AGENT_AUTO_DAILY_LIMIT: sin cupo no encola; con un cupo, un solo trabajo', async () => {
    await createUser('limite');
    const target = await createPolicy('limite', 'SINT-OBX-0004');
    await forget('limite', target.versionId);
    const committed = await queue.countAutomaticCommitted(users.limite);
    await sql(
      `INSERT INTO agent_jobs (user_id, agent, trigger_event, trigger_mode, subject_type, subject_id, agent_version,
         input_hash, idempotency_key, status, attempts, finished_at)
       SELECT :userId, 'policy_reader', 'policy_created', 'automatic', 'policy_version', gen_random_uuid(), 'relleno.v1',
         encode(sha256(gen_random_uuid()::text::bytea), 'hex'), encode(sha256(gen_random_uuid()::text::bytea), 'hex'),
         'succeeded', 1, now() FROM generate_series(1, :count) RETURNING id`,
      { userId: users.limite, count: env.AGENT_AUTO_DAILY_LIMIT - committed },
    );
    expect(await queue.countAutomaticCommitted(users.limite)).toBe(env.AGENT_AUTO_DAILY_LIMIT);
    await jobs.reconcile({ graceSeconds: 0 });
    expect(await jobsOf('limite', { agent: ['coverage_ai', 'exclusion_ai'] })).toHaveLength(0);

    await sql(
      `DELETE FROM agent_jobs WHERE id = (SELECT id FROM agent_jobs WHERE user_id = :u AND agent_version = 'relleno.v1'
         LIMIT 1) RETURNING id`,
      { u: users.limite },
    );
    await jobs.reconcile({ graceSeconds: 0 });
    expect(await jobsOf('limite', { agent: ['coverage_ai', 'exclusion_ai'] })).toHaveLength(1);
  });
});

describe('cerco de arrendamiento (fencing) con dos trabajadores', () => {
  const who = 'cerco';
  let policy;
  const enqueueCoverage = () =>
    queuedJob(users[who], {
      triggerEvent: 'analysis_confirmed',
      triggerMode: 'automatic',
      subjectId: policy.versionId,
      policyId: policy.policyId,
      policyVersionId: policy.versionId,
    });
  const cover = () => ({ userId: users[who], agent: 'coverage_ai', subjectId: policy.versionId });
  const claimBy = (id) => queue.claim({ workerId: crypto.randomUUID(), events: [], id });

  beforeAll(async () => {
    await createUser(who);
    policy = await createPolicy(who, 'SINT-OBX-0005');
    await forget(who, policy.versionId);
  });

  test('recuperar y reclamar cambia el token; el antiguo ya no cierra ni guarda nada', async () => {
    const job = await enqueueCoverage();
    const a = await claimBy(job.id);
    expect(a.leaseToken).toEqual(expect.any(String));
    await expire(job.id);
    expect(await jobs.recover()).toBeGreaterThanOrEqual(1);
    const b = await claimBy(job.id);
    expect(b.leaseToken).not.toBe(a.leaseToken);

    expect(await queue.holdsLease(job.id, a.leaseToken)).toBe(false);
    expect(await queue.finish(job.id, { status: 'succeeded', leaseToken: a.leaseToken })).toBeNull();
    expect(await queue.finish(job.id, { status: 'succeeded' })).toBeNull(); // sin token tampoco
    const stale = { status: 'answered', mode: 'simulated', inputHash: 'x'.repeat(64) };
    expect(await results.saveResult(ctxOf(who), a, crypto.randomUUID(), stale)).toBeNull();
    expect(await AgentResult.count({ where: cover() })).toBe(0);
    expect(await AgentJob.findByPk(job.id)).toMatchObject({ status: 'running' });
    await queue.finish(job.id, { status: 'skipped', skipReason: 'RESULT_CURRENT', leaseToken: b.leaseToken });
  });

  test('un trabajador desplazado a mitad de la ejecución descarta su resultado; el ganador lo guarda', async () => {
    const job = await enqueueCoverage();
    const a = await claimBy(job.id);
    let b;
    const real = handlers.coverage_ai.execute;
    jest.spyOn(handlers.coverage_ai, 'execute').mockImplementationOnce(async (...args) => {
      const out = await real(...args);
      // Mientras A «piensa», vence su arrendamiento y B recupera y reclama el trabajo.
      await expire(job.id);
      await jobs.recover();
      b = await claimBy(job.id);
      return out;
    });
    expect(await jobs.runClaimed(a)).toEqual({ status: 'fenced' });
    expect(await AgentResult.count({ where: cover() })).toBe(0); // nada vigente del desplazado
    expect(await AgentJob.findByPk(job.id)).toMatchObject({ status: 'running', leaseToken: b.leaseToken });

    // El trabajador B ejecuta de verdad: el resultado es suyo y queda vigente.
    expect((await jobs.runClaimed(b)).status).toBe('succeeded');
    const current = await AgentResult.findAll({ where: { ...cover(), supersededAt: null } });
    expect(current).toHaveLength(1);
    expect(current[0].jobId).toBe(job.id);
    expect(await AgentJob.findByPk(job.id)).toMatchObject({ status: 'succeeded', attempts: 2, leaseToken: null });
  });

  test('un trabajo desplazado ni siquiera vuelve a llamar al modelo', async () => {
    const job = await enqueueCoverage();
    const a = await claimBy(job.id);
    await expire(job.id);
    await jobs.recover();
    await claimBy(job.id);
    const spy = spyProvider();
    expect(await jobs.runClaimed(a)).toEqual({ status: 'fenced' });
    expect(spy).not.toHaveBeenCalled();
  });
});

describe('enlace real con agent_runs e interacciones', () => {
  test('cada trabajo con llamada apunta a su ejecución e interacción; sin llamada queda null', async () => {
    await createUser('enlace');
    const policy = await createPolicy('enlace', 'SINT-OBX-0006');
    const created = await as('enlace').post('/api/claims', claimInput(policy, 'Trámite para enlaces'));
    expect(created.status).toBe(201);
    const all = await jobsOf('enlace', { status: 'succeeded' });
    expect(all.map((j) => j.agent)).toEqual(
      expect.arrayContaining(['policy_reader', 'coverage_ai', 'exclusion_ai', 'document_check', 'claim_assistant']),
    );
    const seen = new Set();
    for (const job of all) {
      const result = await AgentResult.findOne({ where: { jobId: job.id } });
      expect(job.interactionId).not.toBeNull();
      if (result) expect(result.interactionId).toBe(job.interactionId);
      if (result?.mode === 'none') {
        expect(job.runId).toBeNull(); // determinista: no hubo ejecución del agente que enlazar
        continue;
      }
      expect(job.runId).not.toBeNull();
      expect(await AgentRun.findByPk(job.runId)).toMatchObject({ userId: users.enlace });
      expect(seen.has(job.runId)).toBe(false); // una ejecución, un trabajo: sin trazas duplicadas
      seen.add(job.runId);
    }
    const reader = all.find((j) => j.agent === 'policy_reader');
    expect((await AgentRun.findByPk(reader.runId)).agent).toBe('policy_reader');
  });
});

describe('lecturas sin IA, consentimiento, memoria, aislamiento y baja', () => {
  test('GET, recarga y navegación no llaman a provider.decide ni crean trabajos', async () => {
    const policy = await createPolicy('titular', 'SINT-OBX-0007');
    const claim = await as('titular').post('/api/claims', claimInput(policy, 'Trámite de lectura'));
    const spy = spyProvider();
    const jobsBefore = await AgentJob.count({ where: { userId: users.titular } });
    const eventsBefore = await AgentEvent.count({ where: { userId: users.titular } });
    for (let i = 0; i < 2; i += 1)
      for (const url of [
        insightsUrl(policy),
        `${base(policy)}/analysis`,
        '/api/policies',
        `/api/policies/${policy.policyId}`,
        '/api/claims',
        `/api/claims/${claim.body.claim.id}`,
        `/api/claims/${claim.body.claim.id}/insights`,
        '/api/documents/insights',
        '/api/ai/interactions',
      ])
        expect([url, (await as('titular').get(url)).status]).toEqual([url, 200]);
    expect(spy).not.toHaveBeenCalled();
    expect(await AgentJob.count({ where: { userId: users.titular } })).toBe(jobsBefore);
    expect(await AgentEvent.count({ where: { userId: users.titular } })).toBe(eventsBefore);
  });

  test('revocar el consentimiento cancela trabajos en cola y eventos pendientes y borra la memoria', async () => {
    await createUser('revoca');
    const policy = await createPolicy('revoca', 'SINT-OBX-0008');
    expect(await AgentMemory.count({ where: { userId: users.revoca } })).toBeGreaterThan(0);
    const claimId = await createClaimSilently('revoca', policy, 'Trámite pendiente al revocar');
    const job = await queuedJob(users.revoca);
    expect((await eventsOf('revoca', { subjectId: claimId }))[0].status).toBe('pending');

    expect((await as('revoca').put('/api/privacy/consents/ai_processing', { decision: 'revoked' })).status).toBe(200);
    expect((await eventsOf('revoca', { subjectId: claimId }))[0].status).toBe('cancelled');
    expect(await AgentJob.findByPk(job.id)).toMatchObject({ status: 'skipped', skipReason: 'CONSENT_REVOKED' });
    expect(await AgentMemory.count({ where: { userId: users.revoca } })).toBe(0);

    // (otros titulares con trabajo pendiente pueden ejecutarse: se comprueba solo lo del titular revocado)
    const runs = await AgentRun.count({ where: { userId: users.revoca } });
    await jobs.reconcile({ graceSeconds: 0 });
    await jobs.drain();
    expect(await jobsOf('revoca', { subjectId: claimId })).toHaveLength(0);
    expect(await AgentRun.count({ where: { userId: users.revoca } })).toBe(runs);
    expect(await jobsOf('revoca', { status: ['queued', 'running'] })).toHaveLength(0);
  });

  test('sin consentimiento vigente el reconciliador no convierte el evento', async () => {
    await createUser('sinconsent', { consent: false });
    const policy = await createPolicy('sinconsent', 'SINT-OBX-0009', { confirm: false });
    const claimId = await createClaimSilently('sinconsent', policy, 'Trámite sin consentimiento');
    await jobs.reconcile({ graceSeconds: 0 });
    expect((await eventsOf('sinconsent', { subjectId: claimId }))[0]).toMatchObject({ status: 'pending', attempts: 0 });
    expect(await jobsOf('sinconsent', { subjectId: claimId })).toHaveLength(0);
  });

  test('solo eventos de las últimas 24 h: lo más antiguo caduca sin convertirse', async () => {
    await createUser('antiguo');
    const policy = await createPolicy('antiguo', 'SINT-OBX-0010', { confirm: false });
    const claimId = await createClaimSilently('antiguo', policy, 'Trámite antiguo');
    await sql("UPDATE agent_events SET created_at = now() - interval '25 hours' WHERE subject_id = :id RETURNING id", {
      id: claimId,
    });
    await sql(
      "UPDATE claim_tracking_steps SET occurred_at = now() - interval '25 hours' WHERE claim_tracking_id = :id RETURNING id",
      { id: claimId },
    );
    await jobs.reconcile({ graceSeconds: 0 });
    expect((await eventsOf('antiguo', { subjectId: claimId }))[0].status).toBe('failed');
    expect(await jobsOf('antiguo', { subjectId: claimId })).toHaveLength(0);
  });

  test('aislamiento: otro asegurado 404; gestor y administrador 403; nada se filtra a otras bandejas', async () => {
    const policy = await createPolicy('titular', 'SINT-OBX-0011', { confirm: false });
    const spy = spyProvider();
    const mine = await AgentEvent.count({ where: { userId: users.otro } });
    expect((await as('otro').get(insightsUrl(policy))).status).toBe(404);
    expect((await as('otro').post(`${insightsUrl(policy)}/refresh`, {})).status).toBe(404);
    for (const who of ['gestor', 'admin']) expect((await as(who).get(insightsUrl(policy))).status).toBe(403);
    expect(spy).not.toHaveBeenCalled();
    expect(await AgentEvent.count({ where: { userId: users.otro } })).toBe(mine);
    expect(await AgentEvent.count({ where: { userId: [users.gestor, users.admin] } })).toBe(0);
    expect(await AgentJob.count({ where: { userId: [users.gestor, users.admin] } })).toBe(0);
  });

  test('la baja de cuenta borra la bandeja del titular y no toca la de otros', async () => {
    const user = await createUser('baja');
    const policy = await createPolicy('baja', 'SINT-OBX-0012');
    await createClaimSilently('baja', policy, 'Trámite pendiente al darse de baja');
    expect(await AgentEvent.count({ where: { userId: users.baja } })).toBeGreaterThan(1);
    const witness = await AgentEvent.count({ where: { userId: users.titular } });
    expect(witness).toBeGreaterThan(0);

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
    expect(await AgentEvent.count({ where: { userId: users.baja } })).toBe(0);
    expect(await AgentJob.count({ where: { userId: users.baja } })).toBe(0);
    expect(await AgentEvent.count({ where: { userId: users.titular } })).toBe(witness);
  });
});
