// Manejadores de la orquestación (ADR 0034) con los servicios de dominio y de agente simulados:
// lo determinista NO llama al modelo y cada manejador reutiliza el servicio de agente existente.
const mockAdvisor = {
  checkClaimDocuments: jest.fn(),
  explainCost: jest.fn(),
  financialInsights: jest.fn(),
  CHECK_DISCLAIMER: 'aviso-lista',
  COST_DISCLAIMER: 'aviso-costo',
  INSIGHTS_DISCLAIMER: 'aviso-finanzas',
};
const mockAnswers = {
  askCoverage: jest.fn(),
  askExclusions: jest.fn(),
  askClaimAssistant: jest.fn(),
  DISCLAIMER: 'aviso-poliza',
};
const mockReader = { analyze: jest.fn(), analyzeTracked: jest.fn() };
const mockRecord = jest.fn(async () => ({ id: 'interaccion-1' }));
const mockSources = { confirmedClauses: jest.fn(), searchClauses: jest.fn(), searchKnowledge: jest.fn() };
const mockClaims = { get: jest.fn() };
const mockPolicies = { getOwnVersion: jest.fn(), getOwnPolicyReference: jest.fn() };
const mockFinance = { summary: jest.fn() };
const mockDocuments = { getReadingJob: jest.fn() };
const mockResults = { current: jest.fn(async () => null) };

jest.mock('../../src/database/models', () => ({ sequelize: {}, AiInteraction: {} }));
jest.mock('../../src/modules/insurance-intelligence/advisor.service', () => mockAdvisor);
jest.mock('../../src/modules/insurance-intelligence/answer.service', () => mockAnswers);
jest.mock('../../src/modules/insurance-intelligence/policy-reader.service', () => mockReader);
jest.mock('../../src/modules/insurance-intelligence/interaction.service', () => ({ record: mockRecord }));
jest.mock('../../src/modules/insurance-intelligence/agents/sources', () => mockSources);
jest.mock('../../src/modules/insurance-intelligence/agents/definitions', () => ({
  getAgent: (id) => ({
    id,
    version: `${id}.v1`,
    clauseTypes: ['coverage', 'limit'],
    tools: id === 'coverage_ai' ? ['consultar_conocimiento'] : [],
  }),
}));
jest.mock('../../src/modules/claims-tracking/claims.service', () => mockClaims);
jest.mock('../../src/modules/insurance-policies/policy.service', () => mockPolicies);
jest.mock('../../src/modules/insurance-finance/finance.service', () => mockFinance);
jest.mock('../../src/modules/document-management/document.service', () => mockDocuments);
jest.mock('../../src/modules/insurance-intelligence/orchestration/results.service', () => ({
  ...jest.requireActual('../../src/modules/insurance-intelligence/orchestration/results.service'),
  current: (...args) => mockResults.current(...args),
}));

const { handlers } = require('../../src/modules/insurance-intelligence/orchestration/handlers');
const results = require('../../src/modules/insurance-intelligence/orchestration/results.service');
const { resultStatus } = require('../../src/modules/insurance-intelligence/orchestration/job-context');

const ctx = { userId: 'u', role: 'insured' };
const ids = { policyId: 'p', versionId: 'v', claimId: 'c' };
const version = { policyId: 'p', versionId: 'v', documentId: 'doc' };
const requirement = (id, page) => ({ id, title: `Requisito ${id}`, pageNumber: page, text: `Texto ${id}` });
const claim = (overrides = {}) => ({
  id: 'c',
  policyId: 'p',
  status: 'in_review',
  nextDeadline: '2027-01-15',
  requirements: [
    { id: 'r1', sourceClauseId: 'k1', title: 'Factura', fulfilled: true },
    { id: 'r2', sourceClauseId: 'k2', title: 'Informe médico', fulfilled: false },
  ],
  documents: [{ id: 'd1', category: 'invoice', createdAt: new Date('2026-12-01T00:00:00Z') }],
  requirementEvidence: [{ requirementId: 'r1', documentId: 'd1', reviewStatus: 'associated' }],
  history: [{ toStatus: 'in_review', occurredAt: new Date('2026-12-02T00:00:00Z') }],
  ...overrides,
});

beforeEach(() => {
  mockPolicies.getOwnVersion.mockResolvedValue(version);
  mockPolicies.getOwnPolicyReference.mockResolvedValue({ activeVersionId: 'v' });
  mockClaims.get.mockResolvedValue(claim());
  mockSources.confirmedClauses.mockResolvedValue([]);
  mockSources.searchClauses.mockResolvedValue([]);
  mockSources.searchKnowledge.mockResolvedValue([]);
  mockResults.current.mockResolvedValue(null);
  mockRecord.mockResolvedValue({ id: 'interaccion-1' });
});

describe('DocumentCheck', () => {
  const handler = handlers.document_check;

  test('no asigna documentos históricos por orden ni por casilla marcada', async () => {
    mockClaims.get.mockResolvedValue(claim({ requirementEvidence: [] }));
    mockSources.searchClauses.mockResolvedValue([requirement('k1', 1)]);
    const plan = await handler.plan(ctx, { claimId: 'c' });
    expect(plan.context.items).toEqual([]);
    expect(plan.context.lists.missing).toHaveLength(1);
  });

  test('un requisito admite varios documentos vinculados explícitamente', async () => {
    mockClaims.get.mockResolvedValue(
      claim({
        documents: [
          { id: 'd1', category: 'invoice', createdAt: new Date('2026-12-01T00:00:00Z') },
          { id: 'd2', category: 'invoice', createdAt: new Date('2026-12-01T00:00:00Z') },
        ],
        requirementEvidence: [
          { requirementId: 'r1', documentId: 'd1', reviewStatus: 'associated' },
          { requirementId: 'r1', documentId: 'd2', reviewStatus: 'associated' },
        ],
      }),
    );
    mockSources.searchClauses.mockResolvedValue([requirement('k1', 1)]);
    const plan = await handler.plan(ctx, { claimId: 'c' });
    expect(plan.context.items).toHaveLength(2);
    expect(plan.context.lists.provided[0].documents).toHaveLength(2);
  });

  test('sin requisitos confirmados se omite (NO_REQUIREMENTS) y no se llama al modelo', async () => {
    const plan = await handler.plan(ctx, { claimId: 'c' });
    expect(plan.skip).toBe('NO_REQUIREMENTS');
    expect(mockAdvisor.checkClaimDocuments).not.toHaveBeenCalled();
  });

  test('sin faltantes el resultado es determinista: noCall, sin llamar al modelo y queda «sin llamada»', async () => {
    mockSources.searchClauses.mockResolvedValue([requirement('k1', 1)]);
    const plan = await handler.plan(ctx, { claimId: 'c' });
    expect(plan).toMatchObject({ skip: null, noCall: true });
    const out = await handler.execute(ctx, { claimId: 'c' }, plan);
    expect(mockAdvisor.checkClaimDocuments).not.toHaveBeenCalled();
    expect(out).toMatchObject({ interactionId: 'interaccion-1', status: 'answered', mode: 'none' });
    expect(mockRecord.mock.calls[0][1]).toMatchObject({
      agent: 'document_check',
      promptVersion: 'sin-llamada',
      isSimulated: false,
    });
    expect(mockRecord.mock.calls[0][1].result.missing).toEqual([]);
    expect(resultStatus(out)).toBe('no_call');
  });

  test('con faltantes llama al servicio del agente con los documentos asociados', async () => {
    mockSources.searchClauses.mockResolvedValue([requirement('k1', 1), requirement('k2', 2)]);
    mockAdvisor.checkClaimDocuments.mockResolvedValue({
      status: 'answered',
      mode: 'simulated',
      interactionId: 'i9',
      runId: 'r9',
    });
    const plan = await handler.plan(ctx, { claimId: 'c' });
    expect(plan.noCall).toBe(false);
    const out = await handler.execute(ctx, { claimId: 'c' }, plan);
    expect(mockAdvisor.checkClaimDocuments).toHaveBeenCalledWith(ctx, 'c', [
      { requirementClauseId: 'k1', documentId: 'd1' },
    ]);
    expect(out).toEqual({ interactionId: 'i9', runId: 'r9', status: 'answered', mode: 'simulated' });
  });

  test('un fallo del proveedor conserva la comprobación determinista', async () => {
    mockSources.searchClauses.mockResolvedValue([requirement('k1', 1), requirement('k2', 2)]);
    mockAdvisor.checkClaimDocuments.mockResolvedValue({
      status: 'provider_error',
      errorCode: 'AI_TIMEOUT',
      mode: 'none',
    });
    const plan = await handler.plan(ctx, { claimId: 'c' });
    const out = await handler.execute(ctx, { claimId: 'c' }, plan);
    expect(out).toMatchObject({ status: 'provider_error', errorCode: 'AI_TIMEOUT', interactionId: 'interaccion-1' });
    expect(mockRecord.mock.calls[0][1]).toMatchObject({ status: 'provider_error', errorCode: 'AI_TIMEOUT' });
    expect(mockRecord.mock.calls[0][1].result.missing).toHaveLength(1);
  });

  test('sin versión vigente de la póliza no hay requisitos que comprobar (NOT_CONFIRMED)', async () => {
    mockPolicies.getOwnPolicyReference.mockResolvedValue({ activeVersionId: null });
    expect((await handler.plan(ctx, { claimId: 'c' })).skip).toBe('NOT_CONFIRMED');
  });

  test('la huella cambia con un documento nuevo y no depende del texto del titular', async () => {
    mockSources.searchClauses.mockResolvedValue([requirement('k1', 1), requirement('k2', 2)]);
    const { inputHash } = require('../../src/modules/insurance-intelligence/orchestration/input-hash');
    const before = inputHash((await handler.plan(ctx, { claimId: 'c' })).material);
    mockClaims.get.mockResolvedValue(
      claim({
        description: 'texto libre',
        documents: [
          ...claim().documents,
          { id: 'd2', category: 'report', createdAt: new Date('2026-12-03T00:00:00Z') },
        ],
      }),
    );
    const after = inputHash((await handler.plan(ctx, { claimId: 'c' })).material);
    expect(after).not.toBe(before);
    mockClaims.get.mockResolvedValue(claim({ description: 'otro texto libre' }));
    expect(inputHash((await handler.plan(ctx, { claimId: 'c' })).material)).toBe(before);
  });
});

describe('ClaimAssistant', () => {
  const handler = handlers.claim_assistant;

  test('no se activa en estados terminales ni sin versión vigente', async () => {
    mockClaims.get.mockResolvedValue(claim({ status: 'paid' }));
    expect((await handler.plan(ctx, { claimId: 'c' })).skip).toBe('TERMINAL_STATE');
    mockClaims.get.mockResolvedValue(claim());
    mockPolicies.getOwnPolicyReference.mockResolvedValue({ activeVersionId: null });
    expect((await handler.plan(ctx, { claimId: 'c' })).skip).toBe('NOT_CONFIRMED');
  });

  test('usa un objetivo interno (no texto del titular) y la versión vigente', async () => {
    mockAnswers.askClaimAssistant.mockResolvedValue({
      status: 'answered',
      mode: 'simulated',
      interactionId: 'i2',
      runId: 'r2',
    });
    const plan = await handler.plan(ctx, { claimId: 'c' });
    expect(plan.skip).toBeNull();
    await handler.execute(ctx, { claimId: 'c' }, plan);
    expect(mockAnswers.askClaimAssistant).toHaveBeenCalledWith(ctx, {
      claimId: 'c',
      versionId: 'v',
      question: expect.stringMatching(/próximos pasos/),
    });
  });

  test('su huella depende del resultado de DocumentCheck (la cadena)', async () => {
    const { inputHash } = require('../../src/modules/insurance-intelligence/orchestration/input-hash');
    const without = inputHash((await handler.plan(ctx, { claimId: 'c' })).material);
    mockResults.current.mockResolvedValue({ id: 'resultado-1' });
    expect(inputHash((await handler.plan(ctx, { claimId: 'c' })).material)).not.toBe(without);
  });
});

describe('CoverageAI y ExclusionAI', () => {
  test('sin análisis confirmado se omiten (NOT_CONFIRMED); sin cláusulas de su tipo, NO_SOURCES', async () => {
    expect((await handlers.coverage_ai.plan(ctx, ids)).skip).toBe('NOT_CONFIRMED');
    mockSources.confirmedClauses.mockResolvedValue([{ id: 'x', clauseType: 'exclusion' }]);
    expect((await handlers.exclusion_ai.plan(ctx, ids)).skip).toBe('NO_SOURCES');
  });

  test('con cláusulas vigentes de su tipo consultan con el objetivo interno versionado', async () => {
    mockSources.confirmedClauses.mockResolvedValue([{ id: 'a', clauseType: 'coverage' }]);
    mockAnswers.askCoverage.mockResolvedValue({ status: 'answered', mode: 'live', interactionId: 'i3', runId: null });
    const plan = await handlers.coverage_ai.plan(ctx, ids);
    expect(plan).toMatchObject({ skip: null, subject: { type: 'policy_version', id: 'v' } });
    await handlers.coverage_ai.execute(ctx, ids, plan);
    expect(mockAnswers.askCoverage).toHaveBeenCalledWith(ctx, {
      policyId: 'p',
      versionId: 'v',
      question: expect.any(String),
    });
  });

  test('la huella cambia cuando cambian las cláusulas vigentes (reanálisis confirmado)', async () => {
    const { inputHash } = require('../../src/modules/insurance-intelligence/orchestration/input-hash');
    mockSources.confirmedClauses.mockResolvedValue([{ id: 'a', clauseType: 'coverage' }]);
    const before = inputHash((await handlers.coverage_ai.plan(ctx, ids)).material);
    mockSources.confirmedClauses.mockResolvedValue([{ id: 'b', clauseType: 'coverage' }]);
    expect(inputHash((await handlers.coverage_ai.plan(ctx, ids)).material)).not.toBe(before);
  });
});

describe('PolicyReader', () => {
  const handler = handlers.policy_reader;

  test('no vuelve a leer el PDF si ya hay análisis o se está leyendo, salvo reprocess', async () => {
    mockDocuments.getReadingJob.mockResolvedValue({ status: 'needs_review', attempts: 1 });
    expect((await handler.plan(ctx, ids)).skip).toBe('RESULT_CURRENT');
    mockDocuments.getReadingJob.mockResolvedValue({ status: 'processing', attempts: 1 });
    expect((await handler.plan(ctx, ids)).skip).toBe('RESULT_CURRENT');
    const forced = await handler.plan(ctx, { ...ids, reprocess: true });
    expect(forced.skip).toBeNull();
    expect(forced.material).toMatchObject({ reprocessAfterAttempts: 1 });
  });

  test('una versión sin lectura se encola y delega en reader.analyze (misma ruta que el análisis explícito)', async () => {
    mockDocuments.getReadingJob.mockResolvedValue(null);
    const plan = await handler.plan(ctx, ids);
    expect(plan.skip).toBeNull();
    mockReader.analyzeTracked.mockResolvedValue({
      analysis: { status: 'needs_review', mode: 'simulated' },
      run: { runId: 'run-1', interactionId: 'int-1' },
    });
    const out = await handler.execute(ctx, ids, plan);
    expect(mockReader.analyzeTracked).toHaveBeenCalledWith(ctx, 'p', 'v', { reprocess: false });
    // El trabajo apunta a la ejecución real (sin duplicar trazas).
    expect(out).toMatchObject({ runId: 'run-1', interactionId: 'int-1' });
    mockReader.analyzeTracked.mockResolvedValue({ analysis: { status: 'succeeded' }, run: null });
    expect(await handler.execute(ctx, ids, plan)).toMatchObject({ runId: null, interactionId: null });
    expect(handler.payloadFromJob({ policyId: 'p', subjectId: 'v' })).toEqual({ policyId: 'p', versionId: 'v' });
  });
});

describe('FinancialInsights', () => {
  const handler = handlers.financial_insights;
  const filters = { currency: 'CRC' };

  test('sin movimientos se omite (NO_DATA) sin llamar al modelo', async () => {
    mockFinance.summary.mockResolvedValue({ currencies: [], monthly: [] });
    expect((await handler.plan(ctx, { filters })).skip).toBe('NO_DATA');
    expect(mockAdvisor.financialInsights).not.toHaveBeenCalled();
  });

  test('usa la misma clave de sujeto que las lecturas de negocio (filtros sin valores vacíos)', async () => {
    mockFinance.summary.mockResolvedValue({ currencies: [{ currency: 'CRC' }], monthly: [] });
    const { canonicalKey } = require('../../src/modules/insurance-intelligence/orchestration/input-hash');
    const plan = await handler.plan(ctx, { filters: { currency: 'CRC', from: undefined, to: '' } });
    expect(plan.subject).toMatchObject({ type: 'finance_scope', id: null, key: canonicalKey({ currency: 'CRC' }) });
    expect(handler.payloadFromJob()).toBeNull();
  });
});

describe('CostAdvisor', () => {
  const handler = handlers.cost_advisor;
  const estimate = { amount: '500000', currency: 'CRC', scenario: 'Consulta  Médica' };
  const payload = { ...ids, estimate };
  const clause = (clauseType, amount, currency = 'CRC') => ({ id: clauseType, clauseType, amount, currency });

  test('sin cláusulas económicas no hay nada que calcular (NO_SOURCES)', async () => {
    expect((await handler.plan(ctx, payload)).skip).toBe('NO_SOURCES');
  });

  test('sin parámetros en la moneda del escenario se devuelve la solicitud de datos sin llamar al modelo', async () => {
    mockSources.confirmedClauses.mockResolvedValue([
      clause('deductible', 100000, 'USD'),
      clause('coverage', null, null),
    ]);
    const plan = await handler.plan(ctx, payload);
    expect(plan.noCall).toBe(true);
    const out = await handler.execute(ctx, payload, plan);
    expect(mockAdvisor.explainCost).not.toHaveBeenCalled();
    expect(out).toMatchObject({ status: 'insufficient_info', mode: 'none' });
    expect(mockRecord.mock.calls[0][1].result).toMatchObject({
      calculation: null,
      missingParameters: ['deductible', 'copay', 'limit'],
    });
    expect(resultStatus(out)).toBe('no_call');
  });

  test('con parámetros los toma de las cláusulas y el resultado se indexa por escenario', async () => {
    mockSources.confirmedClauses.mockResolvedValue([
      clause('deductible', 100000),
      { ...clause('copay', 20, null), quote: 'Copago del 20%' },
      clause('limit', 2000000),
    ]);
    mockAdvisor.explainCost.mockResolvedValue({
      status: 'answered',
      mode: 'simulated',
      interactionId: 'i5',
      runId: 'r5',
    });
    const plan = await handler.plan(ctx, payload);
    expect(plan.noCall).toBe(false);
    expect(plan.subject.resultKey).toBe(plan.subject.key);
    await handler.execute(ctx, payload, plan);
    expect(mockAdvisor.explainCost).toHaveBeenCalledWith(ctx, {
      policyId: 'p',
      versionId: 'v',
      currency: 'CRC',
      amount: '500000.00',
      deductible: '100000.00',
      copayPercent: 20,
      copayFixed: '0.00',
      limit: '2000000.00',
      clauseIds: [],
    });
    // El escenario se normaliza: mayúsculas y espacios no cambian la clave.
    const again = await handler.plan(ctx, { ...payload, estimate: { ...estimate, scenario: ' consulta médica ' } });
    expect(again.subject.key).toBe(plan.subject.key);
    expect(handler.resultKeyOf('abc')).toBe('abc');
  });

  test('un copago porcentual se conserva y un límite desconocido nunca se vuelve cero', async () => {
    mockSources.confirmedClauses.mockResolvedValue([
      clause('deductible', 100000),
      { ...clause('copay', 20, null), quote: 'Copago del 20%' },
    ]);
    const plan = await handler.plan(ctx, payload);
    expect(plan.context.parameters).toMatchObject({ deductible: '100000.00', copayPercent: 20, limit: null });
    expect(plan.noCall).toBe(true);
    await handler.execute(ctx, payload, plan);
    expect(mockAdvisor.explainCost).not.toHaveBeenCalled();
    expect(mockRecord.mock.calls[0][1].result.missingParameters).toEqual(['limit']);
  });
});

describe('results.toData (InsightView sin llamar al modelo)', () => {
  test('document_check: lista por requisito con su nota citada y el recuento de faltantes', () => {
    const data = results.toData('document_check', {
      provided: [{ requirementClauseId: 'k1', title: 'Factura', pageNumber: 1 }],
      missing: [{ requirementClauseId: 'k2', title: 'Informe', pageNumber: 2 }],
      notes: [{ statement: 'Falta el informe.', citations: [{ type: 'clause', id: 'k2', quote: 'Informe médico' }] }],
    });
    expect(data).toEqual({
      items: [
        { requirementId: 'k1', label: 'Factura', citations: [], status: 'present' },
        {
          requirementId: 'k2',
          label: 'Informe',
          citations: [{ type: 'clause', id: 'k2', quote: 'Informe médico' }],
          status: 'missing',
          note: 'Falta el informe.',
        },
      ],
      missingCount: 1,
      disclaimer: 'aviso-lista',
    });
  });

  test('claim_guidance: los próximos pasos salen de los datos del trámite, la fecha no la inventa el modelo', () => {
    const data = results.toData('claim_guidance', { points: [], needsConfirmation: ['x'] }, { claim: claim() });
    expect(data.nextSteps).toEqual([
      { text: 'Reúna o confirme: Informe médico', referenceDate: null },
      { text: 'Tenga presente la fecha límite registrada en su trámite.', referenceDate: '2027-01-15' },
    ]);
    expect(results.toData('claim_guidance', { points: [] }, {}).nextSteps).toEqual([]);
  });

  test('coverage/exclusions, cost y financial conservan su forma', () => {
    expect(results.toData('coverage', { points: [{ statement: 's' }] })).toMatchObject({
      disclaimer: 'aviso-poliza',
      notFound: [],
    });
    expect(
      results.toData('cost', {
        calculation: { a: 1 },
        scenario: { b: 2 },
        explanation: null,
        missingParameters: ['limit'],
      }),
    ).toEqual({
      calculation: { a: 1 },
      scenario: { b: 2 },
      explanation: null,
      missingParameters: ['limit'],
      disclaimer: 'aviso-costo',
    });
    expect(
      results.toData('financial', { summary: 's', observations: [], metrics: { m: 1 }, filters: { f: 1 } }).disclaimer,
    ).toBe('aviso-finanzas');
    expect(results.toData('coverage', null)).toBeNull();
  });
});
