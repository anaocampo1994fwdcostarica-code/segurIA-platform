// ADR 0034, paquete B: rutas de negocio con agentes. Sin PostgreSQL ni proveedor: la orquestación
// (paquete A) se sustituye por dobles y se verifica el CONTRATO de las rutas: autorización, propiedad,
// validación, emisión de eventos tras el servicio y GET sin activar nada.
process.env.RATE_LIMIT_MAX = '10000';
process.env.AI_RATE_LIMIT_PER_MINUTE = '100';

jest.mock('../../src/middlewares/require-auth', () => () => (req, res, next) => {
  const raw = req.get('x-test-user');
  if (!raw) return res.status(401).json({ error: 'UNAUTHENTICATED' });
  const [userId, role, organizationId] = raw.split('|');
  req.auth = { userId, role, organizationId: organizationId || null, sessionId: userId };
  return next();
});
jest.mock(
  '../../src/modules/insurance-intelligence/orchestration/agent-jobs.service',
  () => ({
    emitSafely: jest.fn(),
    runInline: jest.fn(),
    view: jest.fn(),
    cancelForUser: jest.fn(),
    hasRecentClaimAnalysis: jest.fn(),
  }),
  { virtual: true },
);
jest.mock('../../src/modules/insurance-intelligence/answer.service', () => ({
  DISCLAIMER: 'Orientación informativa.',
  askCoverage: jest.fn(),
  askExclusions: jest.fn(),
}));
jest.mock(
  '../../src/modules/insurance-intelligence/orchestration/ai-engine-metrics.service',
  () => ({ getEngineOverview: jest.fn() }),
  { virtual: true },
);

const { randomUUID } = require('node:crypto');
const request = require('supertest');
const app = require('../../src/app');
const { sequelize } = require('../../src/database/models');
const AppError = require('../../src/shared/errors/AppError');
const jobs = require('../../src/modules/insurance-intelligence/orchestration/agent-jobs.service');
const metrics = require('../../src/modules/insurance-intelligence/orchestration/ai-engine-metrics.service');
const consent = require('../../src/modules/identity-access/ai-consent.service');
const reader = require('../../src/modules/insurance-intelligence/policy-reader.service');
const policies = require('../../src/modules/insurance-policies/policy.service');
const claims = require('../../src/modules/claims-tracking/claims.service');
const { canonicalKey } = require('../../src/modules/insurance-intelligence/orchestration/input-hash');
const { createPolicyPdf } = require('../../scripts/synthetic-policy-pdf');
const answers = require('../../src/modules/insurance-intelligence/answer.service');

const OWNER = randomUUID();
const who = {
  owner: `${OWNER}|insured`,
  manager: `${randomUUID()}|insurer_manager|${randomUUID()}`,
  admin: `${randomUUID()}|platform_admin`,
};
const as = (user, method, url, body) => {
  const call = request(app)[method](url).set('x-test-user', who[user]);
  return body === undefined ? call : call.send(body);
};
const [P, V, C] = [randomUUID(), randomUUID(), randomUUID()];
const notFound = () => new AppError(404, 'NOT_FOUND', 'Recurso no encontrado');
const view = (kind) => ({
  kind,
  status: 'not_started',
  reason: null,
  stale: false,
  generatedAt: null,
  mode: null,
  canRequest: true,
  data: null,
});

beforeEach(() => {
  jobs.view.mockImplementation(async (ctx, { kind }) => view(kind));
  jobs.emitSafely.mockResolvedValue({ queued: 2, skipped: [] });
  jobs.hasRecentClaimAnalysis.mockResolvedValue(false);
  jobs.runInline.mockImplementation(async () => ({ views: [view('cost')], cached: false }));
  jest.spyOn(consent, 'assertGranted').mockResolvedValue(undefined);
  jest.spyOn(policies, 'getOwnVersion').mockResolvedValue({ policyId: P, versionId: V, versionNumber: 1 });
  jest
    .spyOn(policies, 'getOwnPolicyReference')
    .mockResolvedValue({ id: P, activeVersionId: V, activeVersionNumber: 1, currency: 'CRC' });
  jest.spyOn(claims, 'get').mockResolvedValue({ id: C, policyId: P, status: 'draft', requirements: [] });
  jest.spyOn(reader, 'getAnalysis').mockResolvedValue({
    status: 'succeeded',
    confirmed: true,
    errorCode: null,
    policyVersion: { id: V, versionNumber: 1 },
  });
  jest.spyOn(sequelize, 'query').mockResolvedValue([]);
});

test('la revisión documental informa si el resultado fue simulado, real o sin registro', async () => {
  const row = (is_simulated) => ({
    document_id: randomUUID(),
    policy_id: P,
    version_id: V,
    status: 'succeeded',
    updated_at: '2026-01-02T00:00:00.000Z',
    is_simulated,
  });
  sequelize.query
    .mockResolvedValueOnce([row(true), row(false), row(null)])
    .mockResolvedValueOnce([{ document_id: randomUUID(), claim_id: C }]);
  jobs.view.mockResolvedValue({ ...view('document_check'), status: 'ready', mode: 'none' });

  const response = await as('owner', 'get', '/api/documents/insights');
  expect(response.body.items.map((item) => item.mode)).toEqual(['simulated', 'live', null, 'none']);
});

const ROUTES = [
  ['post', `/api/ai/policies/${P}/versions/${V}/coverage`, { question: 'consulta sintética' }],
  ['post', `/api/ai/policies/${P}/versions/${V}/exclusions`, { question: 'consulta sintética' }],
  ['get', `/api/policies/${P}/versions/${V}/insights`, undefined],
  ['post', `/api/policies/${P}/versions/${V}/insights/refresh`, {}],
  ['post', `/api/policies/${P}/cost-estimate`, { amount: '100', currency: 'CRC' }],
  ['get', `/api/policies/${P}/cost-estimates`, undefined],
  ['get', `/api/claims/${C}/insights`, undefined],
  ['post', `/api/claims/${C}/insights/refresh`, {}],
  ['get', '/api/documents/insights', undefined],
  ['get', '/api/finance/insights', undefined],
  ['post', '/api/finance/insights', {}],
];

describe('autorización', () => {
  test.each(ROUTES)(
    '%s %s: sin sesión 401; gestor y administrador 403 sin tocar la orquestación',
    async (m, url, b) => {
      expect((await (b === undefined ? request(app)[m](url) : request(app)[m](url).send(b))).status).toBe(401);
      for (const user of ['manager', 'admin']) expect((await as(user, m, url, b)).status).toBe(403);
      expect(jobs.emitSafely).not.toHaveBeenCalled();
      expect(jobs.runInline).not.toHaveBeenCalled();
      expect(jobs.view).not.toHaveBeenCalled();
    },
  );

  test('el gestor conserva el acceso a sus documentos institucionales (la ruta nueva no lo bloquea)', async () => {
    const response = await as('manager', 'get', '/api/documents');
    expect(response.status).not.toBe(403);
    expect(response.status).not.toBe(401);
  });

  test.each([
    ['get', '/api/ai/agents', undefined],
    ['get', '/api/ai/financial-insights', undefined],
    ['post', '/api/ai/coverage'],
    ['post', '/api/ai/exclusions'],
    ['post', '/api/ai/cost-advisor'],
    ['post', '/api/ai/document-check'],
    ['post', `/api/ai/claims/${C}/assistant`],
    ['post', `/api/ai/claims/${C}/document-check`],
  ])('ruta retirada %s %s: 404', async (m, url) => {
    expect((await as('owner', m, url, {})).status).toBe(404);
  });

  test.each([
    ['coverage', 'askCoverage', 'coverage_ai'],
    ['exclusions', 'askExclusions', 'exclusion_ai'],
  ])('la ruta %s delega la consulta propia en el servicio compartido', async (path, method, agent) => {
    answers[method].mockResolvedValue({
      agent,
      status: 'insufficient_info',
      mode: 'simulated',
      result: { points: [], notFound: ['No encontrado en el documento'], needsConfirmation: [] },
      runId: 'run-synthetic',
      policyVersion: { id: V, versionNumber: 1 },
    });
    const response = await as('owner', 'post', `/api/ai/policies/${P}/versions/${V}/${path}`, {
      question: '¿Qué indica mi póliza?',
    });
    expect(response.status).toBe(200);
    expect(response.body).toMatchObject({
      agent,
      status: 'insufficient_info',
      mode: 'simulated',
      runId: 'run-synthetic',
    });
    expect(answers[method]).toHaveBeenCalledWith(expect.objectContaining({ userId: OWNER }), {
      policyId: P,
      versionId: V,
      question: '¿Qué indica mi póliza?',
    });
    const invalid = await as('owner', 'post', `/api/ai/policies/${P}/versions/${V}/${path}`, {
      question: 'ok',
      userId: randomUUID(),
    });
    expect(invalid.status).toBe(400);
  });
});

describe('lecturas (GET): nunca encolan ni llaman al modelo', () => {
  test('insights de póliza', async () => {
    const response = await as('owner', 'get', `/api/policies/${P}/versions/${V}/insights`);
    expect(response.status).toBe(200);
    expect(response.headers['cache-control']).toBe('no-store');
    expect(response.body).toMatchObject({
      policyVersion: { id: V, versionNumber: 1 },
      analysis: { status: 'succeeded', confirmed: true, errorCode: null },
      coverage: { kind: 'coverage' },
      exclusions: { kind: 'exclusions' },
    });
    expect(JSON.stringify(response.body)).not.toMatch(/policy_reader|coverage_ai|exclusion_ai/);
    expect(jobs.emitSafely).not.toHaveBeenCalled();
    expect(jobs.runInline).not.toHaveBeenCalled();
  });

  test('insights de trámite, finanzas, estimaciones y documentos', async () => {
    const claim = await as('owner', 'get', `/api/claims/${C}/insights`);
    expect(claim.body).toMatchObject({
      documentCheck: { kind: 'document_check' },
      guidance: { kind: 'claim_guidance' },
    });
    const finance = await as('owner', 'get', '/api/finance/insights?currency=CRC&from=2026-01-01&to=2026-12-31');
    expect(finance.body.filters).toEqual({ currency: 'CRC', from: '2026-01-01', to: '2026-12-31' });
    expect(finance.body.insights.kind).toBe('financial');
    expect((await as('owner', 'get', `/api/policies/${P}/cost-estimates`)).body).toEqual({ estimates: [] });
    expect((await as('owner', 'get', '/api/documents/insights')).body).toEqual({ items: [], claimRequirements: [] });
    expect(jobs.emitSafely).not.toHaveBeenCalled();
    expect(jobs.runInline).not.toHaveBeenCalled();
  });

  test('la huella del filtro financiero es estable e independiente del orden', async () => {
    await as('owner', 'get', '/api/finance/insights?currency=CRC&from=2026-01-01');
    await as('owner', 'get', '/api/finance/insights?from=2026-01-01&currency=CRC');
    const keys = jobs.view.mock.calls.map(([, query]) => query.subjectKey);
    expect(keys[0]).toBe(keys[1]);
    expect(keys[0]).toBe(canonicalKey({ currency: 'CRC', from: '2026-01-01' }));
    expect(jobs.view.mock.calls[0][1].payload).toEqual({ filters: { currency: 'CRC', from: '2026-01-01' } });
    expect(canonicalKey({ currency: 'USD' })).not.toBe(canonicalKey({ currency: 'CRC' }));
  });

  test('recurso ajeno o inexistente: 404 sin consultar resultados', async () => {
    policies.getOwnVersion.mockRejectedValue(notFound());
    policies.getOwnPolicyReference.mockRejectedValue(notFound());
    claims.get.mockRejectedValue(notFound());
    for (const url of [
      `/api/policies/${P}/versions/${V}/insights`,
      `/api/policies/${P}/cost-estimates`,
      `/api/claims/${C}/insights`,
      `/api/finance/insights?policyId=${P}`,
    ])
      expect((await as('owner', 'get', url)).status).toBe(404);
    for (const [url, body] of [
      [`/api/policies/${P}/versions/${V}/insights/refresh`, {}],
      [`/api/policies/${P}/cost-estimate`, { amount: '10', currency: 'CRC' }],
      [`/api/claims/${C}/insights/refresh`, {}],
      ['/api/finance/insights', { policyId: P }],
    ])
      expect((await as('owner', 'post', url, body)).status).toBe(404);
    expect(jobs.view).not.toHaveBeenCalled();
    expect(jobs.emitSafely).not.toHaveBeenCalled();
    expect(jobs.runInline).not.toHaveBeenCalled();
  });

  test('identificadores que no son UUID: 404', async () => {
    expect((await as('owner', 'get', '/api/claims/no-es-uuid/insights')).status).toBe(404);
    expect((await as('owner', 'get', `/api/policies/${P}/versions/xyz/insights`)).status).toBe(404);
  });
});

describe('solicitudes explícitas (POST)', () => {
  test('refresh de póliza: exige análisis confirmado y encola con solo identificadores', async () => {
    reader.getAnalysis.mockResolvedValueOnce({ status: 'needs_review', confirmed: false, policyVersion: { id: V } });
    const blocked = await as('owner', 'post', `/api/policies/${P}/versions/${V}/insights/refresh`, {});
    expect(blocked.status).toBe(409);
    expect(blocked.body.error).toBe('ANALYSIS_NOT_READY');
    expect(jobs.emitSafely).not.toHaveBeenCalled();

    const accepted = await as('owner', 'post', `/api/policies/${P}/versions/${V}/insights/refresh`, {});
    expect(accepted.status).toBe(202);
    expect(accepted.body).toMatchObject({ coverage: { kind: 'coverage' }, exclusions: { kind: 'exclusions' } });
    expect(jobs.emitSafely).toHaveBeenCalledWith(
      expect.objectContaining({ userId: OWNER, role: 'insured' }),
      'insights_refresh_requested',
      { policyId: P, versionId: V },
    );
  });

  test('sin consentimiento o cuota, la solicitud explícita falla con el error de siempre', async () => {
    consent.assertGranted.mockRejectedValue(new AppError(403, 'AI_CONSENT_REQUIRED', 'Falta consentimiento'));
    for (const url of [`/api/policies/${P}/versions/${V}/insights/refresh`, `/api/claims/${C}/insights/refresh`]) {
      const response = await as('owner', 'post', url, {});
      expect(response.status).toBe(403);
      expect(response.body.error).toBe('AI_CONSENT_REQUIRED');
    }
    for (const [url, body] of [
      [`/api/policies/${P}/cost-estimate`, { amount: '10', currency: 'CRC' }],
      ['/api/finance/insights', {}],
    ])
      expect((await as('owner', 'post', url, body)).body.error).toBe('AI_CONSENT_REQUIRED');
    expect(jobs.emitSafely).not.toHaveBeenCalled();
    expect(jobs.runInline).not.toHaveBeenCalled();
    consent.assertGranted.mockResolvedValue(undefined);
    jobs.emitSafely.mockResolvedValue({ queued: 0, skipped: ['QUOTA'] });
    expect((await as('owner', 'post', `/api/claims/${C}/insights/refresh`, {})).body.error).toBe('AI_QUOTA_EXCEEDED');
    jobs.emitSafely.mockResolvedValue({ queued: 0, skipped: ['AI_DISABLED'] });
    expect((await as('owner', 'post', `/api/claims/${C}/insights/refresh`, {})).status).toBe(503);
  });

  test('refresh de trámite emite el evento y responde 202', async () => {
    const response = await as('owner', 'post', `/api/claims/${C}/insights/refresh`, {});
    expect(response.status).toBe(202);
    expect(jobs.emitSafely).toHaveBeenCalledWith(expect.anything(), 'claim_insights_refresh_requested', { claimId: C });
  });

  test('estimación de gasto: Zod estricto, versión vigente por defecto y ejecución en línea', async () => {
    const url = `/api/policies/${P}/cost-estimate`;
    for (const body of [
      {},
      { amount: '0', currency: 'CRC' },
      { amount: '10.999', currency: 'CRC' },
      { amount: '10', currency: 'EUR' },
      { amount: '10', currency: 'CRC', scenario: 'x'.repeat(301) },
      { amount: '10', currency: 'CRC', userId: randomUUID() },
      { amount: '10', currency: 'CRC', versionId: 'no-uuid' },
    ])
      expect((await as('owner', 'post', url, body)).status).toBe(400);
    expect(jobs.runInline).not.toHaveBeenCalled();

    const ok = await as('owner', 'post', url, { amount: '500000', currency: 'CRC', scenario: 'Consulta' });
    expect(ok.status).toBe(200);
    expect(ok.body).toMatchObject({ estimate: { kind: 'cost' }, cached: false });
    expect(jobs.runInline).toHaveBeenCalledWith(expect.anything(), 'cost_estimate_requested', {
      policyId: P,
      versionId: V,
      estimate: { amount: '500000', currency: 'CRC', scenario: 'Consulta' },
    });

    policies.getOwnPolicyReference.mockResolvedValue({ id: P, activeVersionId: null });
    expect((await as('owner', 'post', url, { amount: '10', currency: 'CRC' })).body.error).toBe(
      'POLICY_VERSION_UNAVAILABLE',
    );
  });

  test('análisis financiero: filtros validados y ejecución en línea', async () => {
    for (const body of [
      { currency: 'EUR' },
      { from: '2026-12-31', to: '2026-01-01' },
      { userId: randomUUID() },
      { policyId: 'x' },
    ])
      expect((await as('owner', 'post', '/api/finance/insights', body)).status).toBe(400);
    expect((await as('owner', 'get', '/api/finance/insights?currency=EUR')).status).toBe(400);
    expect(jobs.runInline).not.toHaveBeenCalled();
    jobs.runInline.mockResolvedValue({ views: [view('financial')], cached: true });
    const ok = await as('owner', 'post', '/api/finance/insights', { currency: 'CRC' });
    expect(ok.body).toMatchObject({ filters: { currency: 'CRC' }, insights: { kind: 'financial' }, cached: true });
    expect(jobs.runInline).toHaveBeenCalledWith(expect.anything(), 'finance_insights_requested', {
      filters: { currency: 'CRC' },
    });
  });
});

describe('eventos de negocio: se emiten tras el servicio y nunca en caso de error', () => {
  test('alta de póliza, nueva versión y confirmación', async () => {
    jest.spyOn(policies, 'create').mockResolvedValue({ id: P, versionId: V, status: 'pending_review' });
    jest.spyOn(policies, 'addVersion').mockResolvedValue({ id: V, versionNumber: 2, status: 'pending_review' });
    jest.spyOn(policies, 'confirmVersion').mockResolvedValue({ id: V, versionNumber: 2, status: 'active' });
    const pdf = createPolicyPdf();
    const upload = (url) =>
      request(app)
        .post(url)
        .set('x-test-user', who.owner)
        .field('effectiveFrom', '2026-01-01')
        .attach('file', pdf, { filename: 's.pdf', contentType: 'application/pdf' });
    // Desde ec532ba (2026-12-10) subir una póliza o una versión NO emite policy_created ni
    // policy_version_added (antes sí): el análisis lo pide la pantalla. ADR 0034, enmienda del 14/12.
    const emittedEvents = () => jobs.emitSafely.mock.calls.map(([, event]) => event);
    expect((await upload('/api/policies')).status).toBe(201);
    expect(emittedEvents()).not.toContain('policy_created');
    expect((await upload(`/api/policies/${P}/versions`)).status).toBe(201);
    expect(emittedEvents()).not.toContain('policy_version_added');
    expect((await as('owner', 'post', `/api/policies/${P}/versions/${V}/confirm`, {})).status).toBe(200);
    expect(jobs.emitSafely).toHaveBeenLastCalledWith(expect.anything(), 'analysis_confirmed', {
      policyId: P,
      versionId: V,
    });
    jobs.emitSafely.mockClear();
    policies.confirmVersion.mockRejectedValue(new AppError(409, 'INVALID_VERSION_TRANSITION', 'ya'));
    expect((await as('owner', 'post', `/api/policies/${P}/versions/${V}/confirm`, {})).status).toBe(409);
    expect(jobs.emitSafely).not.toHaveBeenCalled();
  });

  test('confirmar el análisis desde /api/ai emite analysis_confirmed', async () => {
    jest.spyOn(reader, 'confirm').mockResolvedValue({ status: 'succeeded', confirmed: true });
    expect((await as('owner', 'post', `/api/ai/policies/${P}/versions/${V}/analysis/confirm`, {})).status).toBe(200);
    expect(jobs.emitSafely).toHaveBeenCalledWith(expect.anything(), 'analysis_confirmed', {
      policyId: P,
      versionId: V,
    });
  });

  test('un fallo de IA al emitir no cambia la respuesta del negocio', async () => {
    jest.spyOn(claims, 'create').mockResolvedValue({ id: C });
    jobs.emitSafely.mockResolvedValue({ queued: 0, skipped: ['CONSENT_REQUIRED'] });
    const body = {
      policyId: P,
      claimType: 'reimbursement',
      title: 'Reembolso sintético',
      eventDate: '2026-12-01',
      amountRequested: '10.00',
      currency: 'CRC',
    };
    const response = await as('owner', 'post', '/api/claims', body);
    expect(response.status).toBe(201);
    expect(jobs.emitSafely).toHaveBeenCalledWith(expect.anything(), 'claim_created', { claimId: C });
  });

  test('trámite: solo el cambio de estado, el requisito y el documento activan eventos', async () => {
    const R = randomUUID();
    const D = randomUUID();
    const update = jest.spyOn(claims, 'update');
    claims.get.mockResolvedValue({ id: C, status: 'draft', requirements: [{ id: R, fulfilled: false }] });

    update.mockResolvedValue({ id: C, status: 'draft' });
    expect((await as('owner', 'patch', `/api/claims/${C}`, { title: 'Otro título' })).status).toBe(200);
    update.mockResolvedValue({ id: C, status: 'draft' });
    expect((await as('owner', 'patch', `/api/claims/${C}`, { status: 'draft' })).status).toBe(200);
    expect(jobs.emitSafely).not.toHaveBeenCalled();

    update.mockResolvedValue({ id: C, status: 'submitted' });
    expect((await as('owner', 'patch', `/api/claims/${C}`, { status: 'submitted' })).status).toBe(200);
    expect(jobs.emitSafely).toHaveBeenLastCalledWith(expect.anything(), 'claim_status_changed', { claimId: C });

    jobs.emitSafely.mockClear();
    jest.spyOn(claims, 'setRequirement').mockResolvedValue({ id: C });
    await as('owner', 'patch', `/api/claims/${C}/requirements/${R}`, { fulfilled: false });
    expect(jobs.emitSafely).not.toHaveBeenCalled();
    await as('owner', 'patch', `/api/claims/${C}/requirements/${R}`, { fulfilled: true });
    expect(jobs.emitSafely).toHaveBeenCalledWith(expect.anything(), 'claim_status_changed', { claimId: C });

    // Con un análisis en cola o reciente, alternar requisitos no reencola.
    jobs.emitSafely.mockClear();
    jobs.hasRecentClaimAnalysis.mockResolvedValue(true);
    await as('owner', 'patch', `/api/claims/${C}/requirements/${R}`, { fulfilled: true });
    expect(jobs.emitSafely).not.toHaveBeenCalled();
    jobs.hasRecentClaimAnalysis.mockResolvedValue(false);

    jest.spyOn(claims, 'attachDocument').mockResolvedValue({ id: C });
    await as('owner', 'post', `/api/claims/${C}/documents`, { documentId: D });
    expect(jobs.emitSafely).toHaveBeenLastCalledWith(expect.anything(), 'claim_document_attached', { claimId: C });

    jobs.emitSafely.mockClear();
    claims.attachDocument.mockRejectedValue(notFound());
    expect((await as('owner', 'post', `/api/claims/${C}/documents`, { documentId: D })).status).toBe(404);
    expect(jobs.emitSafely).not.toHaveBeenCalled();
  });
});

describe('GET /api/admin/ai-engine', () => {
  test('solo platform_admin; ventana 1, 7 o 30 días', async () => {
    metrics.getEngineOverview.mockResolvedValue({ windowDays: 30, agents: [] });
    for (const user of ['owner', 'manager']) expect((await as(user, 'get', '/api/admin/ai-engine')).status).toBe(403);
    expect((await request(app).get('/api/admin/ai-engine')).status).toBe(401);
    expect(metrics.getEngineOverview).not.toHaveBeenCalled();

    const ok = await as('admin', 'get', '/api/admin/ai-engine?days=30');
    expect(ok.status).toBe(200);
    expect(ok.headers['cache-control']).toBe('no-store');
    expect(ok.body).toEqual({ windowDays: 30, agents: [] });
    expect(metrics.getEngineOverview).toHaveBeenCalledWith(expect.objectContaining({ role: 'platform_admin' }), {
      days: 30,
    });
    await as('admin', 'get', '/api/admin/ai-engine');
    expect(metrics.getEngineOverview).toHaveBeenLastCalledWith(expect.anything(), { days: 7 });
    for (const days of ['2', '0', 'abc', '30.5'])
      expect((await as('admin', 'get', `/api/admin/ai-engine?days=${days}`)).status).toBe(400);
    expect((await as('admin', 'get', '/api/admin/ai-engine?days=1&days=7')).status).toBe(400);
  });
});
