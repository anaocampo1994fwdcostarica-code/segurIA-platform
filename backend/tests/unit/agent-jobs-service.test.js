// Orquestación de agentes (ADR 0034) SIN PostgreSQL ni proveedor: idempotencia, concurrencia,
// reintentos, huérfanos, revocación y guardas de gasto. Los manejadores son dobles que cuentan las
// llamadas al «modelo»; la base es una simulación en memoria de las sentencias de la cola.
const mockUser = '11111111-1111-4111-8111-111111111111';
const mockOther = '22222222-2222-4222-8222-222222222222';
const mockPolicy = '33333333-3333-4333-8333-333333333333';
const mockVersion = '44444444-4444-4444-8444-444444444444';
const mockClaim = '55555555-5555-4555-8555-555555555555';

const mockEnv = {
  AGENT_JOBS_ENABLED: true,
  AGENT_JOBS_INLINE: true,
  AGENT_JOBS_MAX_ATTEMPTS: 3,
  AGENT_JOBS_LEASE_SECONDS: 90,
  AGENT_JOBS_DRAIN_BATCH: 3,
  AGENT_AUTO_DAILY_LIMIT: 12,
  AGENT_AUTO_BUDGET_RESERVE_PCT: 20,
  AI_BUDGET_USD: '1',
};
const mockFake = { current: null };
const mockState = {
  modelCalls: [],
  version: 1,
  planFails: false,
  executeError: null,
  noCall: false,
  skip: null,
  resultStatus: null,
};
const mockHandlers = {};
const mockConsent = { granted: true };
const mockProvider = { mode: 'simulated', authorized: true };
const mockQuota = { exhausted: false, checked: 0 };
const mockBudget = { remaining: 1_000_000_000n, limit: 1_000_000_000n };

jest.mock('../../src/config/env', () => mockEnv);
jest.mock('../../src/database/models', () => ({
  sequelize: {
    query: (...args) => mockFake.current.query(...args),
    transaction: async (fn) => fn('tx'),
  },
  AiInteraction: { findOne: async () => null },
}));
jest.mock('../../src/modules/insurance-intelligence/orchestration/handlers', () => ({ handlers: mockHandlers }));
jest.mock('../../src/modules/insurance-intelligence/agents/definitions', () => ({
  getAgent: (id) => ({ id, version: `${id}.v1` }),
}));
jest.mock('../../src/modules/insurance-intelligence/policy-reader.service', () => ({ getAnalysis: jest.fn() }));
jest.mock('../../src/modules/insurance-intelligence/answer.service', () => ({ DISCLAIMER: 'aviso' }));
jest.mock('../../src/modules/insurance-intelligence/advisor.service', () => ({
  CHECK_DISCLAIMER: 'a',
  COST_DISCLAIMER: 'b',
  INSIGHTS_DISCLAIMER: 'c',
}));
jest.mock('../../src/modules/insurance-intelligence/deepseek.service', () => ({
  mode: () => mockProvider.mode,
  isAuthorized: (initiator) => mockProvider.authorized || initiator === 'person',
}));
jest.mock('../../src/modules/identity-access/ai-consent.service', () => ({
  assertGranted: async () => {
    if (!mockConsent.granted) throw Object.assign(new Error('x'), { code: 'AI_CONSENT_REQUIRED' });
  },
  getStatus: async () => ({ granted: mockConsent.granted }),
}));
jest.mock('../../src/modules/insurance-intelligence/quota.service', () => ({
  assertAvailable: async () => {
    mockQuota.checked += 1;
    if (mockQuota.exhausted) throw Object.assign(new Error('x'), { code: 'AI_QUOTA_EXCEEDED' });
  },
}));
jest.mock('../../src/modules/insurance-intelligence/budget.service', () => ({
  snapshot: async () => ({
    limitNano: mockBudget.limit,
    committedNano: 0n,
    remainingNano: mockBudget.remaining,
  }),
}));

const { createFakeAgentDb } = require('../support/fake-agent-db');
const AppError = require('../../src/shared/errors/AppError');
const { buildAccessContext } = require('../../src/shared/access/access-context');
const jobs = require('../../src/modules/insurance-intelligence/orchestration/agent-jobs.service');

const ctx = (userId = mockUser) => buildAccessContext({ userId, sessionId: mockClaim, role: 'insured' });

function makeHandler(agent, { kind = null, subjectType = 'policy_version', inline = false } = {}) {
  return {
    agent,
    kind,
    subjectType,
    payloadFromJob: inline ? () => null : (job) => ({ policyId: job.policyId, versionId: job.subjectId }),
    async plan(c, payload) {
      if (mockState.planFails) throw new Error('detalle privado del titular');
      const subject = {
        type: subjectType,
        id: payload.versionId ?? mockVersion,
        key: '',
        policyId: mockPolicy,
        versionId: mockVersion,
      };
      return {
        subject,
        material: { version: mockState.version },
        skip: mockState.skip,
        noCall: mockState.noCall,
        context: {},
      };
    },
    async execute(c, payload, plan) {
      if (!plan.noCall) mockState.modelCalls.push({ agent, userId: c.userId });
      if (mockState.executeError) throw mockState.executeError;
      return {
        interactionId: `interaccion-${mockState.modelCalls.length}`,
        runId: null,
        status: mockState.resultStatus ?? 'answered',
        mode: plan.noCall ? 'none' : 'simulated',
      };
    },
  };
}

const jobRows = (filter = {}) =>
  mockFake.current.db.jobs.filter((row) => Object.entries(filter).every(([key, value]) => row[key] === value));

beforeEach(() => {
  mockFake.current = createFakeAgentDb();
  Object.assign(mockState, {
    modelCalls: [],
    version: 1,
    planFails: false,
    executeError: null,
    noCall: false,
    skip: null,
    resultStatus: null,
  });
  Object.assign(mockEnv, { AGENT_JOBS_ENABLED: true, AGENT_JOBS_INLINE: true, AGENT_AUTO_DAILY_LIMIT: 12 });
  Object.assign(mockConsent, { granted: true });
  Object.assign(mockProvider, { mode: 'simulated', authorized: true });
  Object.assign(mockQuota, { exhausted: false, checked: 0 });
  Object.assign(mockBudget, { remaining: 1_000_000_000n, limit: 1_000_000_000n });
  for (const key of Object.keys(mockHandlers)) delete mockHandlers[key];
  mockHandlers.policy_reader = makeHandler('policy_reader');
  mockHandlers.coverage_ai = makeHandler('coverage_ai', { kind: 'coverage' });
  mockHandlers.exclusion_ai = makeHandler('exclusion_ai', { kind: 'exclusions' });
  mockHandlers.document_check = makeHandler('document_check', { kind: 'document_check', subjectType: 'claim' });
  mockHandlers.claim_assistant = makeHandler('claim_assistant', { kind: 'claim_guidance', subjectType: 'claim' });
  mockHandlers.financial_insights = makeHandler('financial_insights', {
    kind: 'financial',
    subjectType: 'finance_scope',
    inline: true,
  });
});

const confirm = (c = ctx()) =>
  jobs.emitSafely(c, 'analysis_confirmed', { policyId: mockPolicy, versionId: mockVersion });

describe('idempotencia', () => {
  test('un evento repetido colapsa en el mismo trabajo y el modelo se llama una sola vez por agente', async () => {
    mockEnv.AGENT_JOBS_INLINE = false;
    const first = await confirm();
    const second = await confirm();
    expect(first.queued).toBe(2);
    expect(second.queued).toBe(2); // siguen en cola: se reutilizan, no se duplican
    expect(jobRows()).toHaveLength(2);
    await jobs.drain({ max: 5 });
    expect(mockState.modelCalls.map((c) => c.agent).sort()).toEqual(['coverage_ai', 'exclusion_ai']);
    // Con el resultado ya registrado, el mismo evento no encola nada (caché por huella).
    const third = await confirm();
    expect(third).toEqual({ queued: 0, skipped: ['RESULT_CURRENT', 'RESULT_CURRENT'] });
    expect(jobRows()).toHaveLength(2);
  });

  test('un cambio de datos (otra huella) crea un trabajo nuevo y sustituye el resultado vigente', async () => {
    await confirm();
    mockState.version = 2;
    await confirm();
    expect(jobRows()).toHaveLength(4);
    const current = mockFake.current.db.results.filter((r) => !r.superseded_at);
    expect(current).toHaveLength(2);
    expect(mockFake.current.db.results).toHaveLength(4); // lo anterior se conserva (citas históricas)
  });

  test('una omisión por falta de requisitos previos no se repite ni gasta', async () => {
    mockState.skip = 'NOT_CONFIRMED';
    await confirm();
    await confirm();
    expect(jobRows()).toHaveLength(2);
    expect(jobRows().every((row) => row.status === 'skipped' && row.skip_reason === 'NOT_CONFIRMED')).toBe(true);
    expect(mockState.modelCalls).toHaveLength(0);
  });
});

const refresh = (c = ctx()) =>
  jobs.emitSafely(c, 'insights_refresh_requested', { policyId: mockPolicy, versionId: mockVersion });

describe('refresco de resultados sin respuesta útil', () => {
  test.each(['blocked_by_validator', 'insufficient_info'])(
    'una solicitud explícita vuelve a ejecutar tras un resultado %s',
    async (status) => {
      mockState.resultStatus = status;
      await refresh();
      expect(mockState.modelCalls).toHaveLength(2);

      mockState.resultStatus = 'answered';
      expect(await refresh()).toMatchObject({ queued: 2 });
      expect(mockState.modelCalls).toHaveLength(4);
      const current = mockFake.current.db.results.filter((r) => !r.superseded_at);
      expect(current.map((r) => r.status)).toEqual(['answered', 'answered']);

      // Con una respuesta útil ya no se repite: el refresco vuelve a ser caché y no gasta.
      expect(await refresh()).toEqual({ queued: 0, skipped: ['RESULT_CURRENT', 'RESULT_CURRENT'] });
      expect(mockState.modelCalls).toHaveLength(4);
    },
  );

  test('un evento automático no repite solo un resultado sin respuesta útil', async () => {
    mockState.resultStatus = 'blocked_by_validator';
    await confirm();
    expect(mockState.modelCalls).toHaveLength(2);
    expect(await confirm()).toEqual({ queued: 0, skipped: ['RESULT_CURRENT', 'RESULT_CURRENT'] });
    expect(mockState.modelCalls).toHaveLength(2);
  });

  test('un resultado sin llamada al modelo se mantiene vigente: repetirlo no cambiaría nada', async () => {
    mockState.noCall = true;
    mockState.resultStatus = 'insufficient_info';
    await refresh();
    expect(await refresh()).toEqual({ queued: 0, skipped: ['RESULT_CURRENT', 'RESULT_CURRENT'] });
    expect(mockState.modelCalls).toHaveLength(0);
  });

  test('una respuesta útil sigue siendo vigente para el refresco explícito', async () => {
    await refresh();
    expect(await refresh()).toEqual({ queued: 0, skipped: ['RESULT_CURRENT', 'RESULT_CURRENT'] });
    expect(mockState.modelCalls).toHaveLength(2);
  });

  test('dos refrescos seguidos con el trabajo nuevo aún en cola no lo duplican', async () => {
    mockEnv.AGENT_JOBS_INLINE = false;
    mockState.resultStatus = 'insufficient_info';
    await refresh();
    await jobs.drain({ max: 5 });
    expect(mockState.modelCalls).toHaveLength(2);
    const before = jobRows().length;

    await refresh();
    await refresh();
    expect(jobRows()).toHaveLength(before + 2); // un trabajo nuevo por agente, no cuatro
    mockState.resultStatus = 'answered';
    await jobs.drain({ max: 5 });
    expect(mockState.modelCalls).toHaveLength(4);
  });
});

describe('concurrencia', () => {
  test('ocho reclamos simultáneos sobre cinco trabajos: ninguno se toma dos veces', async () => {
    const { enqueue, claim } = require('../../src/modules/insurance-intelligence/orchestration/job-queue');
    for (let i = 0; i < 5; i += 1)
      await enqueue({
        userId: mockUser,
        agent: 'coverage_ai',
        triggerEvent: 'analysis_confirmed',
        triggerMode: 'automatic',
        subjectType: 'policy_version',
        subjectId: mockVersion,
        agentVersion: 'v',
        inputHash: 'h',
        idempotencyKey: `clave-${i}`,
        status: 'queued',
        maxAttempts: 3,
      });
    const claimed = await Promise.all(
      Array.from({ length: 8 }, () => claim({ workerId: mockOther, events: ['analysis_confirmed'] })),
    );
    const taken = claimed.filter(Boolean);
    expect(taken).toHaveLength(5);
    expect(new Set(taken.map((job) => job.id)).size).toBe(5);
    expect(taken.every((job) => job.status === 'running' && job.attempts === 1)).toBe(true);
    expect(mockFake.current.db.statements.some((sql) => /FOR UPDATE SKIP LOCKED/.test(sql))).toBe(true);
  });

  test('un vaciado solicitado durante otro en curso marca rerun y recomprueba la cola al terminar', async () => {
    const queue = require('../../src/modules/insurance-intelligence/orchestration/job-queue');
    mockEnv.AGENT_JOBS_INLINE = false;
    await confirm();
    const spy = jest.spyOn(queue, 'hasQueued');
    const first = jobs.drain({ max: 50 });
    expect(await jobs.drain()).toBe(0); // draining===true: no ejecuta, pero lo recuerda
    await first;
    expect(spy).toHaveBeenCalled(); // done < max, y aun así se vuelve a comprobar
    spy.mockRestore();
  });

  test('el vaciado nunca toma trabajos en línea: su entrada está en memoria', async () => {
    const { enqueue } = require('../../src/modules/insurance-intelligence/orchestration/job-queue');
    await enqueue({
      userId: mockUser,
      agent: 'financial_insights',
      triggerEvent: 'finance_insights_requested',
      triggerMode: 'explicit',
      subjectType: 'finance_scope',
      agentVersion: 'v',
      inputHash: 'h',
      idempotencyKey: 'k',
      status: 'queued',
      maxAttempts: 3,
    });
    expect(await jobs.drain()).toBe(0);
    expect(jobRows()[0].status).toBe('queued');
  });
});

describe('reintentos', () => {
  const failure = () => new AppError(502, 'AI_PROVIDER_ERROR', 'El proveedor de IA no respondió correctamente');

  test('un fallo cierra el trabajo (nunca queda running) con un código de la lista blanca', async () => {
    mockState.executeError = failure();
    await confirm();
    expect(jobRows().map((row) => [row.status, row.error_code, row.attempts])).toEqual([
      ['failed', 'AI_PROVIDER_ERROR', 1],
      ['failed', 'AI_PROVIDER_ERROR', 1],
    ]);
  });

  test('un error desconocido se guarda como PROCESSING_ERROR y su texto nunca llega al registro', async () => {
    const log = jest.spyOn(console, 'error').mockImplementation(() => {});
    mockState.executeError = new Error('contenido privado: póliza 123');
    await confirm();
    expect(jobRows().every((row) => row.error_code === 'PROCESSING_ERROR')).toBe(true);
    mockState.planFails = true;
    await expect(confirm()).resolves.toEqual({ queued: 0, skipped: ['ERROR', 'ERROR'] });
    expect(log.mock.calls.flat().join(' ')).not.toMatch(/privado|póliza|123/);
  });

  test('el reintento es explícito y se agota a los 3 intentos', async () => {
    mockState.executeError = failure();
    const refresh = () =>
      jobs.emitSafely(ctx(), 'insights_refresh_requested', { policyId: mockPolicy, versionId: mockVersion });
    await jobs.emitSafely(ctx(), 'analysis_confirmed', { policyId: mockPolicy, versionId: mockVersion });
    // Un evento automático repetido NO reabre un trabajo fallido.
    expect((await confirm()).queued).toBe(0);
    expect((await refresh()).queued).toBe(2);
    expect((await refresh()).queued).toBe(2);
    const exhausted = await refresh();
    expect(exhausted).toEqual({ queued: 0, skipped: ['ATTEMPTS_EXCEEDED', 'ATTEMPTS_EXCEEDED'] });
    expect(jobRows().every((row) => row.attempts === 3 && row.status === 'failed')).toBe(true);
    expect(mockState.modelCalls).toHaveLength(6);
  });

  test('si el proveedor no estuvo disponible (sin gasto) el intento se devuelve', async () => {
    mockState.executeError = new AppError(503, 'AI_BUSY', 'ocupado');
    await confirm();
    expect(jobRows().map((row) => row.attempts)).toEqual([0, 0]);
  });
});

describe('huérfanos', () => {
  const claimOne = async () => {
    mockEnv.AGENT_JOBS_INLINE = false;
    await jobs.emitSafely(ctx(), 'analysis_confirmed', { policyId: mockPolicy, versionId: mockVersion });
    const { claim } = require('../../src/modules/insurance-intelligence/orchestration/job-queue');
    return claim({ workerId: mockOther, events: ['analysis_confirmed'] });
  };

  test('un trabajo con el arrendamiento vencido vuelve a la cola, cuenta el intento y se ejecuta', async () => {
    const orphan = await claimOne();
    jobRows({ id: orphan.id })[0].lease_expires_at = 'expired';
    expect(await jobs.recover()).toBe(1);
    expect(jobRows({ id: orphan.id })[0]).toMatchObject({ status: 'queued', error_code: 'JOB_ORPHANED', attempts: 1 });
    mockEnv.AGENT_JOBS_INLINE = true;
    await jobs.drain({ max: 5 });
    expect(jobRows({ id: orphan.id })[0]).toMatchObject({ status: 'succeeded', attempts: 2 });
  });

  test('con el tope de intentos alcanzado el huérfano pasa a failed (acota el gasto)', async () => {
    const orphan = await claimOne();
    Object.assign(jobRows({ id: orphan.id })[0], { attempts: 3, lease_expires_at: 'expired' });
    await jobs.recover();
    expect(jobRows({ id: orphan.id })[0]).toMatchObject({ status: 'failed', error_code: 'JOB_ORPHANED' });
  });

  test('un trabajo en línea huérfano no se reanuda: su entrada no se puede reconstruir', async () => {
    const { enqueue, claim } = require('../../src/modules/insurance-intelligence/orchestration/job-queue');
    const { job } = await enqueue({
      userId: mockUser,
      agent: 'financial_insights',
      triggerEvent: 'finance_insights_requested',
      triggerMode: 'explicit',
      subjectType: 'finance_scope',
      agentVersion: 'v',
      inputHash: 'h',
      idempotencyKey: 'k',
      status: 'queued',
      maxAttempts: 3,
    });
    await claim({ workerId: mockOther, events: [], id: job.id });
    jobRows({ id: job.id })[0].lease_expires_at = 'expired';
    await jobs.recover();
    expect(jobRows({ id: job.id })[0].status).toBe('failed');
  });
});

describe('consentimiento', () => {
  test('sin consentimiento no se ejecuta nada: el trabajo se omite con su motivo', async () => {
    mockConsent.granted = false;
    const result = await confirm();
    expect(result).toEqual({ queued: 0, skipped: ['CONSENT_REQUIRED', 'CONSENT_REQUIRED'] });
    expect(mockState.modelCalls).toHaveLength(0);
    expect(jobRows().every((row) => row.status === 'skipped' && row.skip_reason === 'CONSENT_REQUIRED')).toBe(true);
    // Conceder después no ejecuta nada por sí solo; un evento posterior reabre lo omitido.
    mockConsent.granted = true;
    expect(jobRows().every((row) => row.status === 'skipped')).toBe(true);
    await confirm();
    expect(mockState.modelCalls).toHaveLength(2);
  });

  test('revocar cancela los trabajos en cola del titular y no toca los de otros', async () => {
    mockEnv.AGENT_JOBS_INLINE = false;
    await confirm(ctx());
    await confirm(ctx(mockOther));
    expect(await jobs.cancelForUser(mockUser, 'tx')).toBe(2);
    expect(jobRows({ user_id: mockUser }).every((row) => row.skip_reason === 'CONSENT_REVOKED')).toBe(true);
    expect(jobRows({ user_id: mockOther }).every((row) => row.status === 'queued')).toBe(true);
    mockEnv.AGENT_JOBS_INLINE = true;
    await jobs.drain({ max: 5 });
    expect(mockState.modelCalls.every((call) => call.userId === mockOther)).toBe(true);
  });

  test('si el consentimiento se retira entre el encolado y la ejecución, no se llama al modelo', async () => {
    mockEnv.AGENT_JOBS_INLINE = false;
    await confirm();
    mockConsent.granted = false;
    await jobs.drain({ max: 5 });
    expect(mockState.modelCalls).toHaveLength(0);
    expect(jobRows().map((row) => [row.status, row.skip_reason, row.attempts])).toEqual([
      ['skipped', 'CONSENT_REVOKED', 0],
      ['skipped', 'CONSENT_REVOKED', 0],
    ]);
  });

  test('una revocación durante la ejecución (el motor la detecta) cierra el trabajo como omitido', async () => {
    mockState.executeError = new AppError(403, 'AI_CONSENT_REQUIRED', 'sin consentimiento');
    await confirm();
    expect(jobRows().every((row) => row.status === 'skipped' && row.skip_reason === 'CONSENT_REVOKED')).toBe(true);
  });

  test('tras la baja de la cuenta no se ejecuta nada', async () => {
    mockEnv.AGENT_JOBS_INLINE = false;
    await confirm();
    mockFake.current.db.accountOpen = false;
    await jobs.drain({ max: 5 });
    expect(mockState.modelCalls).toHaveLength(0);
  });
});

describe('guardas de gasto', () => {
  test('un resultado determinista no llama al modelo ni consume cuota o presupuesto', async () => {
    mockState.noCall = true;
    mockQuota.exhausted = true;
    mockBudget.remaining = 0n;
    await confirm();
    expect(mockState.modelCalls).toHaveLength(0);
    expect(mockQuota.checked).toBe(0);
    expect(jobRows().every((row) => row.status === 'succeeded')).toBe(true);
    expect(mockFake.current.db.results.every((row) => row.mode === 'none' && row.status === 'no_call')).toBe(true);
  });

  test('lo automático no consume ni consulta la cuota diaria explícita', async () => {
    mockQuota.exhausted = true;
    await confirm();
    expect(mockQuota.checked).toBe(0);
    expect(jobRows().every((row) => row.skip_reason !== 'QUOTA')).toBe(true);
  });

  test('el tope de activaciones automáticas por titular omite con AUTO_LIMIT', async () => {
    mockFake.current.db.automaticStarted = 12;
    await confirm();
    expect(jobRows().every((row) => row.skip_reason === 'AUTO_LIMIT')).toBe(true);
    expect(mockState.modelCalls).toHaveLength(0);
  });

  test('con el proveedor real, lo automático respeta la reserva de presupuesto y lo explícito no', async () => {
    mockProvider.mode = 'live';
    mockBudget.remaining = 100_000_000n; // 10 % < reserva del 20 %
    await confirm();
    expect(jobRows().every((row) => row.skip_reason === 'BUDGET')).toBe(true);
    await jobs.emitSafely(ctx(), 'insights_refresh_requested', { policyId: mockPolicy, versionId: mockVersion });
    expect(mockState.modelCalls).toHaveLength(2);
  });

  test('con la IA deshabilitada nada se ejecuta', async () => {
    mockProvider.mode = 'disabled';
    expect(await confirm()).toEqual({ queued: 0, skipped: ['AI_DISABLED', 'AI_DISABLED'] });
  });

  test('AGENT_JOBS_ENABLED=false apaga lo automático, no lo explícito', async () => {
    mockEnv.AGENT_JOBS_ENABLED = false;
    expect(await confirm()).toEqual({ queued: 0, skipped: ['JOBS_DISABLED'] });
    expect(jobRows()).toHaveLength(0);
    const explicit = await jobs.emitSafely(ctx(), 'insights_refresh_requested', {
      policyId: mockPolicy,
      versionId: mockVersion,
    });
    expect(explicit.queued).toBe(2);
  });
});

describe('emitSafely', () => {
  test('nunca lanza: evento desconocido, rol no asegurado o fallo interno', async () => {
    jest.spyOn(console, 'error').mockImplementation(() => {});
    await expect(jobs.emitSafely(ctx(), 'evento_inventado', {})).resolves.toEqual({
      queued: 0,
      skipped: ['UNKNOWN_EVENT'],
    });
    const manager = buildAccessContext({
      userId: mockUser,
      sessionId: mockClaim,
      role: 'insurer_manager',
      organizationId: mockPolicy,
    });
    await expect(jobs.emitSafely(manager, 'analysis_confirmed', {})).resolves.toEqual({
      queued: 0,
      skipped: ['ERROR'],
    });
    await expect(jobs.emitSafely(undefined, 'analysis_confirmed', {})).resolves.toEqual({
      queued: 0,
      skipped: ['ERROR'],
    });
  });

  test('los eventos que no están en el catálogo (navegar, listar…) no activan nada', async () => {
    for (const event of ['GET_policies', 'login', 'consent_granted', 'expense_created', 'note_edited'])
      expect(await jobs.emitSafely(ctx(), event, {})).toEqual({ queued: 0, skipped: ['UNKNOWN_EVENT'] });
    expect(mockState.modelCalls).toHaveLength(0);
  });
});

describe('cadena DocumentCheck -> ClaimAssistant', () => {
  const emit = () => jobs.emitSafely(ctx(), 'claim_status_changed', { claimId: mockClaim });

  test('el hijo se crea al terminar el padre y lo referencia', async () => {
    await emit();
    const rows = jobRows();
    expect(rows.map((row) => row.agent).sort()).toEqual(['claim_assistant', 'document_check']);
    const parent = rows.find((row) => row.agent === 'document_check');
    expect(rows.find((row) => row.agent === 'claim_assistant').parent_job_id).toBe(parent.id);
    expect(rows.every((row) => row.status === 'succeeded')).toBe(true);
  });

  test('si el padre falla o se omite no se crea el hijo', async () => {
    mockState.executeError = new AppError(502, 'AI_PROVIDER_ERROR', 'x');
    await emit();
    expect(jobRows().map((row) => row.agent)).toEqual(['document_check']);
    mockFake.current = createFakeAgentDb();
    mockState.executeError = null;
    mockFake.current.db.automaticStarted = 12;
    await emit();
    expect(jobRows().map((row) => row.agent)).toEqual(['document_check']);
  });
});

describe('runInline', () => {
  const run = (c = ctx()) => jobs.runInline(c, 'finance_insights_requested', { filters: { currency: 'CRC' } });

  test('ejecuta dentro de la solicitud, devuelve la vista y la repetición sale de la caché', async () => {
    const first = await run();
    expect(first.cached).toBe(false);
    expect(first.views[0]).toMatchObject({ kind: 'financial', status: 'ready', mode: 'simulated', canRequest: true });
    const second = await run();
    expect(second.cached).toBe(true);
    expect(second.views[0].status).toBe('ready');
    expect(mockState.modelCalls).toHaveLength(1);
  });

  test('lanza errores de negocio: sin consentimiento 403, sin cuota 429, fallo del proveedor tal cual', async () => {
    mockConsent.granted = false;
    await expect(run()).rejects.toMatchObject({ status: 403, code: 'AI_CONSENT_REQUIRED' });
    mockConsent.granted = true;
    mockQuota.exhausted = true;
    await expect(run()).rejects.toMatchObject({ status: 429, code: 'AI_QUOTA_EXCEEDED' });
    mockQuota.exhausted = false;
    mockState.executeError = new AppError(502, 'AI_PROVIDER_ERROR', 'x');
    await expect(run()).rejects.toMatchObject({ status: 502, code: 'AI_PROVIDER_ERROR' });
    expect(jobRows().every((row) => row.status !== 'running')).toBe(true);
  });

  test('un evento que no es en línea no se acepta', async () => {
    await expect(jobs.runInline(ctx(), 'analysis_confirmed', {})).rejects.toMatchObject({ status: 400 });
  });
});

describe('view', () => {
  const subject = { kind: 'coverage', subjectType: 'policy_version', subjectId: mockVersion };

  test('sin resultado: pide el consentimiento, o está sin iniciar', async () => {
    mockConsent.granted = false;
    expect(await jobs.view(ctx(), subject)).toMatchObject({
      status: 'waiting_user',
      reason: 'CONSENT_REQUIRED',
      canRequest: true,
    });
    mockConsent.granted = true;
    expect(await jobs.view(ctx(), subject)).toMatchObject({ status: 'not_started', reason: null, data: null });
    mockProvider.mode = 'disabled';
    expect(await jobs.view(ctx(), subject)).toMatchObject({
      status: 'unavailable',
      reason: 'AI_DISABLED',
      canRequest: false,
    });
  });

  test('con resultado: ready y, si cambiaron los datos, stale', async () => {
    mockEnv.AGENT_JOBS_INLINE = true;
    await confirm();
    const withPolicy = { ...subject, subjectId: mockVersion };
    expect(await jobs.view(ctx(), withPolicy)).toMatchObject({
      kind: 'coverage',
      status: 'ready',
      stale: false,
      mode: 'simulated',
    });
    mockState.version = 2;
    expect((await jobs.view(ctx(), withPolicy)).stale).toBe(true);
  });

  test('refleja el estado del último trabajo: omitido, fallido o en cola', async () => {
    mockState.skip = 'NOT_CONFIRMED';
    await confirm();
    expect(await jobs.view(ctx(), subject)).toMatchObject({
      status: 'waiting_user',
      reason: 'NOT_CONFIRMED',
      canRequest: false,
    });
    mockFake.current = createFakeAgentDb();
    mockState.skip = null;
    mockState.executeError = new AppError(502, 'AI_PROVIDER_ERROR', 'x');
    await confirm();
    expect(await jobs.view(ctx(), subject)).toMatchObject({
      status: 'failed',
      reason: 'PROVIDER_ERROR',
      canRequest: true,
    });
    mockFake.current = createFakeAgentDb();
    mockState.executeError = null;
    mockEnv.AGENT_JOBS_INLINE = false;
    await confirm();
    expect(await jobs.view(ctx(), subject)).toMatchObject({ status: 'queued', canRequest: false });
  });

  test('el cliente recibe la clave funcional, nunca el nombre técnico del agente', async () => {
    const insight = await jobs.view(ctx(), subject);
    expect(JSON.stringify(insight)).not.toMatch(/coverage_ai|agent/);
  });

  test('rechaza un sujeto que no corresponde al tipo de vista', async () => {
    await expect(jobs.view(ctx(), { kind: 'coverage', subjectType: 'claim', subjectId: mockClaim })).rejects.toThrow();
  });
});

describe('baja de cuenta', () => {
  test('eraseOwn borra resultados y trabajos del titular', async () => {
    await jobs.eraseOwn(mockUser, 'tx');
    expect(mockFake.current.db.deletes.map((d) => d.text)).toEqual([
      'DELETE FROM agent_results WHERE user_id = :userId',
      'DELETE FROM agent_jobs WHERE user_id = :userId',
    ]);
  });
});
