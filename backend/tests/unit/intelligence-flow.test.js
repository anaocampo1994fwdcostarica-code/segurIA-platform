// Fases 3 y 4 sin PostgreSQL: rutas y services reales, PDF sintético y proveedor simulado.
process.env.LLM_PROVIDER = 'simulated';
process.env.AI_RATE_LIMIT_PER_MINUTE = '100';
process.env.RATE_LIMIT_MAX = '1000';

// La auditoría se prueba contra PostgreSQL (tests/integration/audit.test.js).
// La primera lectura carga PDF.js en frío: con la máquina ocupada supera los 5 s predeterminados.
jest.setTimeout(30_000);
jest.mock('../../src/modules/platform-administration/audit.service', () => ({
  ...jest.requireActual('../../src/modules/platform-administration/audit.service'),
  record: jest.fn(),
}));
jest.mock('../../src/database/models', () => {
  const { createFakeDb } = require('../support/fake-db');
  return createFakeDb(
    [
      'Organization',
      'OrganizationMembership',
      'User',
      'LegalDocument',
      'LegalDocumentVersion',
      'UserConsent',
      'Document',
      'DocumentProcessingJob',
      'InsuranceProduct',
      'ProductTermsVersion',
      'Policy',
      'PolicyVersion',
      'ExtractedClause',
      'KnowledgeSource',
      'KnowledgeArticle',
      'AiInteraction',
      'AiCitation',
      'ChatConversation',
      'ChatMessage',
      'AgentRun',
      'AgentMemory',
      'ClaimTracking',
      'PrivacyRequest',
    ],
    {
      PolicyVersion: { document: ['Document', 'documentId'] },
      LegalDocumentVersion: { document: ['LegalDocument', 'legalDocumentId'] },
      KnowledgeArticle: { source: ['KnowledgeSource', 'sourceId'] },
    },
  );
});
// La cuota atómica usa PostgreSQL (se prueba en integración); aquí, su equivalente en memoria.
jest.mock('../../src/modules/insurance-intelligence/quota.service', () => {
  const check = async (ctx) => {
    const db = jest.requireMock('../../src/database/models');
    const AppError = require('../../src/shared/errors/AppError');
    if (db.AiInteraction.rows.filter((row) => row.userId === ctx.userId).length >= 60)
      throw new AppError(429, 'AI_QUOTA_EXCEEDED', 'Alcanzó el límite diario de consultas con IA');
  };
  return { assertAvailable: check, consume: check };
});
jest.mock('../../src/middlewares/require-auth', () => () => (req, res, next) => {
  const [userId, role, organizationId] = String(req.get('x-test-user')).split('|');
  req.auth = { userId, role, organizationId: organizationId || null, sessionId: userId };
  next();
});
jest.mock('../../src/modules/organizations/organization.service', () => ({
  getActiveOrganization: jest.fn(async (id) => ({ id })),
  getOrganization: jest.fn(),
}));

const { createHash, randomUUID } = require('node:crypto');
const request = require('supertest');
const db = require('../../src/database/models');
const app = require('../../src/app');
const storage = require('../../src/modules/document-management/document-storage.service');
const provider = require('../../src/modules/insurance-intelligence/deepseek.service');
const { encryptPolicyNumber } = require('../../src/shared/crypto/policy-number-crypto');
const AppError = require('../../src/shared/errors/AppError');
const { createPolicyPdf } = require('../../scripts/synthetic-policy-pdf');
const { isLegacyAgentRoute, legacyAgentCall } = require('../support/legacy-agent-calls');

const OWNER = randomUUID();
const OTHER = randomUUID();
const ORG = randomUUID();
const who = {
  owner: `${OWNER}|insured`,
  other: `${OTHER}|insured`,
  manager: `${randomUUID()}|insurer_manager|${ORG}`,
  admin: `${randomUUID()}|platform_admin`,
};
const files = new Map();

const as = (user) => {
  const call = (method, url, body) => {
    // ADR 0034: las rutas HTTP por agente se retiraron; se invoca el servicio con el mismo contrato.
    if (isLegacyAgentRoute(method, url)) {
      const [userId, role, organizationId] = who[user].split('|');
      return legacyAgentCall(
        { userId, sessionId: userId, role, organizationId: organizationId || null },
        method,
        url,
        body,
      );
    }
    const pending = request(app)[method](url).set('x-test-user', who[user]);
    return body === undefined ? pending : pending.send(body);
  };
  return {
    get: (url) => call('get', url),
    post: (url, body) => call('post', url, body),
    put: (url, body) => call('put', url, body),
    delete: (url) => call('delete', url),
  };
};

async function seedPolicy(pages, owner = OWNER) {
  const buffer = createPolicyPdf(pages);
  const storageKey = `${randomUUID()}.pdf`;
  files.set(storageKey, buffer);
  const document = await db.Document.create({
    ownerUserId: owner,
    classification: 'individual_policy',
    category: 'medical',
    storageKey,
    originalFilename: 'medical-poliza.pdf',
    sha256: createHash('sha256').update(buffer).digest('hex'),
  });
  const number = encryptPolicyNumber('SINT-12345');
  const policy = await db.Policy.create({
    ownerUserId: owner,
    policyType: 'medical',
    insurerOrganizationId: null,
    policyNumberEncrypted: number.encrypted,
  });
  const version = await db.PolicyVersion.create({ policyId: policy.id, documentId: document.id, versionNumber: 1 });
  return { policyId: policy.id, versionId: version.id };
}
const base = ({ policyId, versionId }) => `/api/ai/policies/${policyId}/versions/${versionId}`;

let target;
beforeAll(async () => {
  const legal = await db.LegalDocument.create({ documentType: 'ai_processing', status: 'published' });
  await db.LegalDocumentVersion.create({
    legalDocumentId: legal.id,
    status: 'published',
    version: 'synthetic-1.0',
    content: 'Texto sintético',
    effectiveFrom: new Date('2026-01-01'),
    effectiveTo: null,
  });
  const source = await db.KnowledgeSource.create({ name: 'Glosario sintético', publisher: 'Pruebas' });
  await db.KnowledgeArticle.create({
    seriesId: randomUUID(),
    versionNumber: 1,
    title: 'Qué es un deducible',
    content: 'El deducible es la parte del gasto que asume la persona asegurada.',
    visibility: 'platform',
    organizationId: null,
    policyType: null,
    status: 'published',
    sourceId: source.id,
  });
  target = await seedPolicy();
});
beforeEach(() => {
  jest.spyOn(storage, 'read').mockImplementation(async (key) => files.get(key));
});

test('el catálogo de agentes ya no existe: los agentes son motores internos (ADR 0034)', async () => {
  expect((await as('owner').get('/api/ai/agents')).status).toBe(404);
});

test('exige consentimiento vigente antes de leer el documento', async () => {
  const response = await as('owner').post(`${base(target)}/analysis`, {});
  expect(response.body.error).toBe('AI_CONSENT_REQUIRED');
  expect(storage.read).not.toHaveBeenCalled();
  const status = await as('owner').get('/api/privacy/consents/ai_processing');
  expect(status.body).toMatchObject({ available: true, granted: false });
  const revoke = await as('owner').put('/api/privacy/consents/ai_processing', { decision: 'revoked' });
  expect(revoke.body.error).toBe('CONSENT_NOT_GRANTED');
  for (let i = 0; i < 2; i += 1) {
    const granted = await as('owner').put('/api/privacy/consents/ai_processing', { decision: 'granted' });
    expect(granted.body.granted).toBe(true);
  }
  expect(db.UserConsent.rows).toHaveLength(1);
});

test('un fallo del proveedor no consume intentos ni se sustituye por una simulación', async () => {
  jest
    .spyOn(provider, 'decide')
    .mockRejectedValue(new AppError(502, 'AI_PROVIDER_ERROR', 'El proveedor de IA no respondió correctamente'));
  const response = await as('owner').post(`${base(target)}/analysis`, {});
  expect(response.status).toBe(502);
  const analysis = await as('owner').get(`${base(target)}/analysis`);
  expect(analysis.body).toMatchObject({ status: 'failed', attempts: 0, errorCode: 'AI_PROVIDER_ERROR', clauses: [] });
  expect(db.AiInteraction.rows.at(-1)).toMatchObject({ status: 'provider_error', resultEncrypted: null });
});

test('un reanálisis fallido conserva las cláusulas pendientes de confirmar', async () => {
  const policy = await seedPolicy();
  expect((await as('owner').post(`${base(policy)}/analysis`, {})).body.status).toBe('needs_review');
  jest
    .spyOn(provider, 'decide')
    .mockRejectedValueOnce(new AppError(429, 'AI_BUDGET_EXHAUSTED', 'Se agotó el presupuesto'));
  const failed = await as('owner').post(`${base(policy)}/analysis`, { reprocess: true });
  expect(failed.body.error).toBe('AI_BUDGET_EXHAUSTED');
  const kept = await as('owner').get(`${base(policy)}/analysis`);
  expect(kept.body).toMatchObject({ status: 'needs_review', errorCode: 'AI_BUDGET_EXHAUSTED' });
  expect(kept.body.clauses.length).toBeGreaterThan(0);
  expect(db.AiInteraction.rows.at(-1)).toMatchObject({ status: 'provider_error', promptVersion: 'sin-llamada' });
  expect((await as('owner').post(`${base(policy)}/analysis/confirm`, {})).body.status).toBe('succeeded');
});

test('rechaza una salida que no cumple el contrato del agente', async () => {
  jest.spyOn(provider, 'decide').mockResolvedValue({
    calls: [{ id: 'x', name: 'finalizar_respuesta', arguments: '{"clauses":"no"}' }],
    mode: 'live',
    model: 'modelo',
    usage: { input: 1, output: 1 },
  });
  const response = await as('owner').post(`${base(target)}/analysis`, {});
  expect(response.body.error).toBe('AI_INVALID_RESPONSE');
});

test('analiza, es idempotente, confirma y verifica la página citada', async () => {
  const analysis = await as('owner').post(`${base(target)}/analysis`, {});
  expect(analysis.body).toMatchObject({ status: 'needs_review', mode: 'simulated' });
  expect(analysis.body.clauses.length).toBeGreaterThan(8);
  expect(analysis.body.summary.length).toBeGreaterThan(0);
  expect((await as('owner').post(`${base(target)}/analysis`, {})).body.attempts).toBe(analysis.body.attempts);
  const reprocessed = await as('owner').post(`${base(target)}/analysis`, { reprocess: true });
  expect(reprocessed.body.clauses).toHaveLength(analysis.body.clauses.length);
  const confirmed = await as('owner').post(`${base(target)}/analysis/confirm`, {});
  expect(confirmed.body.confirmed).toBe(true);
  expect((await as('owner').post(`${base(target)}/analysis/confirm`, {})).status).toBe(200);
  expect((await as('owner').post(`${base(target)}/analysis`, {})).status).toBe(200);
  expect((await as('owner').get(`${base(target)}/pages/2`)).body.pageCount).toBe(2);
  expect((await as('owner').get(`${base(target)}/pages/9`)).status).toBe(404);
  expect((await as('owner').get(`${base(target)}/pages/abc`)).status).toBe(404);
});

test('actualiza desde el lector determinístico, sustituye lo anterior y no llama al proveedor', async () => {
  const policy = await seedPolicy([
    ['4. Coberturas', 'Beneficio: Consulta médica', 'Suma máxima asegurada anual\t₡40 000 000'],
    ['5. Beneficios principales', 'Beneficio\tLímite', 'Consulta médica\t80 % de cobertura', 'Psicología\t10 sesiones'],
    ['6. Beneficios adicionales', 'Beneficio\tLímite', 'Fisioterapia\t12 sesiones'],
    [
      '7. Períodos de espera',
      '7.1 Maternidad: 10 meses',
      '7.2 Cirugía: 6 meses',
      '7.3 Enfermedad: 30 días',
      '7.4 Accidente: sin espera',
    ],
    ['8. Exclusiones', ...Array.from({ length: 13 }, (_, i) => `8.${i + 1} Se excluye concepto ${i + 1}.`)],
    ['9. Requisitos y obligaciones', 'Se requiere autorización previa para procedimientos programados.'],
    ['Glosario', 'Deducible: monto que paga la persona asegurada.'],
  ]);
  const oldClause = await db.ExtractedClause.create({
    policyVersionId: policy.versionId,
    clauseType: 'coverage',
    title: 'Resultado antiguo',
    sectionRef: null,
    pageNumber: 1,
    extractedValue: '1 beneficio (resultado viejo)',
    amount: null,
    currency: null,
    confirmedAt: new Date(),
  });
  const spy = jest.spyOn(provider, 'decide');
  const response = await as('owner').post(`${base(policy)}/analysis/refresh`, {});
  expect(response.status).toBe(200);
  expect(response.body).toMatchObject({
    status: 'needs_review',
    mode: 'none',
    readerVersion: 'deterministic-reader.v3',
    readerStale: false,
    attemptsLimit: 3,
  });
  expect(response.body.analyzedAt).toBeTruthy();
  expect(spy).not.toHaveBeenCalled();
  const allClauses = db.ExtractedClause.rows.filter((row) => row.policyVersionId === policy.versionId);
  // Queda pendiente: lo confirmado sigue vigente hasta que el titular confirme.
  expect(oldClause.supersededAt).toBeFalsy();
  expect(allClauses.filter((row) => !row.confirmedAt).length).toBeGreaterThan(0);
  expect(response.body.clauses.some((item) => item.quote.includes('Deducible: monto'))).toBe(false);
  expect(response.body.clauses.every((item) => item.quote.length >= 12)).toBe(true);
  expect((await as('other').post(`${base(policy)}/analysis/refresh`, {})).status).toBe(404);
});

test('CoverageAI, ExclusionAI y abstención', async () => {
  const coverage = await as('owner').post('/api/ai/coverage', { ...target, question: '¿Cubre hospitalización?' });
  expect(coverage.body.status).toBe('answered');
  const exclusion = await as('owner').post('/api/ai/exclusions', { ...target, question: 'cirugías estéticas' });
  expect(exclusion.body.result.points[0].citations[0].pageNumber).toBe(2);
  const none = await as('owner').post('/api/ai/coverage', { ...target, question: 'asistencia para mascotas' });
  expect(none.body.status).toBe('insufficient_info');
  expect((await as('owner').post('/api/ai/coverage', { ...target, question: 'x' })).status).toBe(400);
});

test('descarta citas inventadas y bloquea lenguaje de aprobación generado', async () => {
  const turn = (name, args) => ({
    calls: [{ id: 'llamada-1', name, arguments: JSON.stringify(args) }],
    mode: 'live',
    model: 'modelo',
    usage: { input: 5, output: 5 },
  });
  const final = (points) =>
    turn('finalizar_respuesta', { outcome: 'answered', points, notFound: [], needsConfirmation: [] });
  const search = turn('buscar_clausulas', { consulta: 'hospitalización' });
  const spy = jest.spyOn(provider, 'decide');
  spy.mockResolvedValueOnce(search);
  spy.mockResolvedValueOnce(
    final([{ statement: 'Cubre todo.', citations: [{ ref: 'C1', quote: 'una frase que no existe' }] }]),
  );
  const invented = await as('owner').post('/api/ai/coverage', { ...target, question: '¿Cubre hospitalización?' });
  expect(invented.body).toMatchObject({ status: 'insufficient_info', result: { points: [] } });
  const real = db.ExtractedClause.rows.find((c) => c.extractedValue.includes('Hospitalización')).extractedValue;
  spy.mockResolvedValueOnce(search);
  spy.mockImplementationOnce(async ({ messages }) => {
    const { resultados } = JSON.parse(messages.at(-1).content);
    const { ref } = resultados.find((item) => item.texto === real);
    return final([{ statement: 'Su reclamo queda aprobado.', citations: [{ ref, quote: real }] }]);
  });
  const forbidden = await as('owner').post('/api/ai/coverage', { ...target, question: '¿Cubre hospitalización?' });
  expect(forbidden.body.status).toBe('blocked_by_validator');
  expect(forbidden.body.result.points).toEqual([]);
});

test('SeguroChat orquesta, usa Knowledge y guarda el historial cifrado', async () => {
  const created = await as('owner').post('/api/ai/conversations', target);
  const url = `/api/ai/conversations/${created.body.conversation.id}`;
  const cost = await as('owner').post(`${url}/messages`, { message: '¿Cuánto es el deducible?' });
  expect(cost.body.reply.route).toBe('cost_advisor');
  expect(cost.body.reply.result.points.flatMap((p) => p.citations.map((c) => c.type))).toEqual(
    expect.arrayContaining(['clause', 'knowledge']),
  );
  const docs = await as('owner').post(`${url}/messages`, { message: 'Requisitos para el reembolso' });
  expect(docs.body.reply.route).toBe('document_check');
  const history = await as('owner').get(url);
  expect(history.body.conversation.messages).toHaveLength(4);

  const chat = require('../../src/modules/insurance-intelligence/chat.service');
  const ctx = Object.freeze({ userId: OWNER, role: 'insured', organizationId: null });
  const { id } = created.body.conversation;
  const [first, second] = await Promise.allSettled([
    chat.send(ctx, id, '¿Cubre hospitalización?'),
    chat.send(ctx, id, '¿Cubre hospitalización?'),
  ]);
  expect([first.status, second.status].sort()).toEqual(['fulfilled', 'rejected']);
  expect((first.reason ?? second.reason).code).toBe('PROCESSING_IN_PROGRESS');
  expect(db.ChatMessage.rows[0].contentEncrypted).not.toContain('deducible');
  expect((await as('owner').get('/api/ai/conversations')).body.conversations).toHaveLength(1);
  expect((await as('other').get(url)).status).toBe(404);
  expect((await as('other').delete(url)).status).toBe(404);
  const ids = db.ChatMessage.rows.map((m) => m.aiInteractionId).filter(Boolean);
  expect((await as('owner').delete(url)).status).toBe(204);
  expect(db.ChatMessage.rows).toHaveLength(0);
  expect(db.AiCitation.rows.filter((c) => ids.includes(c.aiInteractionId))).toHaveLength(0);
  expect(db.AiInteraction.rows.filter((r) => ids.includes(r.id)).every((r) => r.resultEncrypted === null)).toBe(true);
});

test('CostAdvisor entrega el cálculo incluso si la explicación falla', async () => {
  const body = { ...target, currency: 'CRC', amount: '500000', deductible: '100000', copayPercent: 20 };
  const ok = await as('owner').post('/api/ai/cost-advisor', body);
  expect(ok.body).toMatchObject({ status: 'answered', calculation: { estimatedInsurer: '320000.00' } });
  jest.spyOn(provider, 'decide').mockRejectedValueOnce(new AppError(504, 'AI_TIMEOUT', 'tardó'));
  const failed = await as('owner').post('/api/ai/cost-advisor', body);
  expect(failed.body).toMatchObject({ status: 'provider_error', explanation: [] });
  expect(failed.body.calculation.estimatedInsurer).toBe('320000.00');
  for (const code of ['AI_BUSY', 'AI_BUDGET_EXHAUSTED']) {
    jest.spyOn(provider, 'decide').mockRejectedValueOnce(new AppError(429, code, 'sin capacidad'));
    const degraded = await as('owner').post('/api/ai/cost-advisor', body);
    expect(degraded.body).toMatchObject({ status: 'provider_error', mode: 'none', errorCode: code });
    expect(degraded.body.notice).toContain('sin explicación');
    expect(degraded.body.calculation.estimatedInsurer).toBe('320000.00');
  }
  jest.spyOn(provider, 'decide').mockRejectedValueOnce(new AppError(422, 'AI_INPUT_TOO_LARGE', 'grande'));
  expect((await as('owner').post('/api/ai/cost-advisor', body)).status).toBe(422);
  const final = (args) => ({
    calls: [{ id: 'x', name: 'finalizar_respuesta', arguments: JSON.stringify(args) }],
    mode: 'live',
    model: 'm',
    usage: {},
  });
  jest
    .spyOn(provider, 'decide')
    .mockResolvedValueOnce(
      final({ explanation: ['Cálculo orientativo.'], citations: [{ ref: 'C9', quote: 'una cita inventada aquí' }] }),
    );
  expect((await as('owner').post('/api/ai/cost-advisor', body)).body.status).toBe('blocked_by_validator');
  jest
    .spyOn(provider, 'decide')
    .mockResolvedValueOnce(final({ explanation: ['Recibirá 999999 colones.'], citations: [] }));
  expect((await as('owner').post('/api/ai/cost-advisor', body)).body.status).toBe('blocked_by_validator');
});

test('DocumentCheck calcula faltantes con metadatos propios', async () => {
  await as('owner').put('/api/privacy/consents/ai_processing', { decision: 'granted' });
  for (const title of ['Factura sintética', 'Receta sintética'])
    await db.ExtractedClause.create({
      policyVersionId: target.versionId,
      clauseType: 'requirement',
      title,
      sectionRef: 'Sintético 1',
      pageNumber: 1,
      extractedValue: `${title} requerida para la prueba.`,
      confirmedAt: new Date(),
    });
  const body = { ...target, procedureType: 'reimbursement' };
  const first = await as('owner').post('/api/ai/document-check', body);
  expect(first.body.missing.map((item) => item.title)).toEqual(
    expect.arrayContaining(['Factura sintética', 'Receta sintética']),
  );
  const document = await db.Document.create({
    ownerUserId: OWNER,
    classification: 'personal_private',
    category: 'personal_private',
  });
  const items = [{ requirementClauseId: first.body.missing[0].requirementClauseId, documentId: document.id }];
  const second = await as('owner').post('/api/ai/document-check', { ...body, items });
  expect(second.body.provided).toHaveLength(1);
  const foreign = await db.Document.create({
    ownerUserId: OTHER,
    classification: 'personal_private',
    category: 'personal_private',
  });
  const idor = await as('owner').post('/api/ai/document-check', {
    ...body,
    items: [{ ...items[0], documentId: foreign.id }],
  });
  expect(idor.status).toBe(404);
  const history = await as('owner').get('/api/ai/interactions');
  expect(history.body.interactions[0]).not.toHaveProperty('result');
});

test('aislamiento: otro titular 404; gestor y administrador 403', async () => {
  await as('other').put('/api/privacy/consents/ai_processing', { decision: 'granted' });
  for (const response of [
    await as('other').get(`${base(target)}/analysis`),
    await as('other').post(`${base(target)}/analysis`, {}),
    await as('other').post('/api/ai/exclusions', { ...target, question: 'cirugías estéticas' }),
    await as('other').post('/api/ai/conversations', target),
  ])
    expect(response.status).toBe(404);
  for (const user of ['manager', 'admin']) expect((await as(user).get(`${base(target)}/analysis`)).status).toBe(403);
});

test('documentos sin texto, sin cláusulas, demasiado largos o alterados fallan de forma controlada', async () => {
  const empty = await seedPolicy([[]]);
  expect((await as('owner').post(`${base(empty)}/analysis`, {})).body.error).toBe('DOCUMENT_WITHOUT_TEXT');
  expect((await as('owner').post(`${base(empty)}/analysis/confirm`, {})).body.error).toBe('ANALYSIS_NOT_READY');
  const prose = await seedPolicy([['Texto sintético sin encabezados reconocibles.']]);
  expect((await as('owner').post(`${base(prose)}/analysis`, {})).body.errorCode).toBe('NO_CITABLE_CLAUSES');
  const long = await seedPolicy(Array.from({ length: 101 }, () => ['Página sintética']));
  expect((await as('owner').post(`${base(long)}/analysis`, {})).body.error).toBe('AI_INPUT_TOO_LARGE');
  const altered = await seedPolicy();
  storage.read.mockResolvedValue(createPolicyPdf([['otro contenido']]));
  expect((await as('owner').post(`${base(altered)}/analysis`, {})).body.error).toBe('DOCUMENT_INTEGRITY_ERROR');
});

test('el trabajo en curso y el máximo de intentos se respetan', async () => {
  const policy = await seedPolicy();
  const version = db.PolicyVersion.rows.find((v) => v.id === policy.versionId);
  const job = await db.DocumentProcessingJob.create({
    documentId: version.documentId,
    jobType: 'policy_reading',
    status: 'processing',
    attempts: 1,
  });
  job.updatedAt = new Date();
  expect((await as('owner').post(`${base(policy)}/analysis`, {})).body.error).toBe('PROCESSING_IN_PROGRESS');
  Object.assign(job, { status: 'failed', attempts: 3 });
  expect((await as('owner').post(`${base(policy)}/analysis`, {})).body.error).toBe('PROCESSING_ATTEMPTS_EXCEEDED');
});

test('cuota diaria de consumo', async () => {
  const rows = db.AiInteraction.rows;
  const added = Array.from({ length: 60 }, () => ({ userId: OWNER, createdAt: new Date() }));
  rows.push(...added);
  const response = await as('owner').post('/api/ai/coverage', { ...target, question: '¿Cubre hospitalización?' });
  expect(response.body.error).toBe('AI_QUOTA_EXCEEDED');
  rows.splice(rows.length - added.length, added.length);
});

test('Knowledge: borrador, publicación, versión y visibilidad', async () => {
  const article = (visibility, extra = {}) => ({
    title: `Artículo ${visibility}`,
    content: 'Contenido sintético de prueba para la visibilidad.',
    articleType: 'guide',
    visibility,
    source: { name: 'Fuente sintética', publisher: 'Pruebas' },
    ...extra,
  });
  expect((await as('manager').post('/api/organizations/current/knowledge', article('platform'))).body.error).toBe(
    'INVALID_VISIBILITY',
  );
  expect((await as('admin').post('/api/admin/knowledge', { title: 'x' })).status).toBe(400);
  const draft = await as('manager').post('/api/organizations/current/knowledge', article('organization_restricted'));
  expect(draft.status).toBe(201);
  const { id, seriesId } = draft.body.article;
  const publish = `/api/organizations/current/knowledge/${id}/publish`;
  expect((await as('manager').post(publish, {})).body.article.status).toBe('published');
  expect((await as('manager').post(publish, {})).status).toBe(409);
  expect((await as('admin').post(`/api/admin/knowledge/${id}/publish`, {})).status).toBe(404);
  const next = await as('manager').post(
    '/api/organizations/current/knowledge',
    article('organization_restricted', { seriesId }),
  );
  expect(next.body.article.versionNumber).toBe(2);
  const missing = await as('manager').post(
    '/api/organizations/current/knowledge',
    article('organization_restricted', { seriesId: randomUUID() }),
  );
  expect(missing.status).toBe(404);
  expect((await as('manager').get('/api/organizations/current/knowledge')).body.articles).toHaveLength(2);
  const visible = await as('owner').get('/api/knowledge?policyType=medical');
  expect(visible.body.articles.map((a) => a.title)).toEqual(['Qué es un deducible']);
  expect((await as('owner').get(`/api/knowledge/${id}`)).status).toBe(404);
  expect((await as('owner').get('/api/knowledge/no-uuid')).status).toBe(404);
  expect((await as('owner').get(`/api/knowledge/${visible.body.articles[0].id}`)).status).toBe(200);
});

// ADR 0032 con el motor y el simulador reales sobre la base en memoria.
const toolsUsed = (body) => body.activity.map((item) => item.tool);

test('SeguroChat continúa la conversación con memoria, cálculo delegado y aclaraciones', async () => {
  await as('owner').put('/api/privacy/consents/ai_processing', { decision: 'granted' });
  const created = await as('owner').post('/api/ai/conversations', target);
  const url = `/api/ai/conversations/${created.body.conversation.id}/messages`;
  const send = async (message) => (await as('owner').post(url, { message })).body.reply;

  expect((await send('¿Qué cobertura tengo por hospitalización?')).route).toBe('coverage_ai');
  expect((await send('¿Qué exclusiones hay sobre cirugías estéticas?')).route).toBe('exclusion_ai');
  const vague = await send('Estime mi gasto en el hospital');
  expect(vague.clarification).toMatch(/gasto/);
  expect(vague).not.toHaveProperty('calculation');
  const estimate = await send('Estime un gasto de CRC 500000 con deducible 100000 y copago 20%');
  expect(estimate.calculation.estimatedInsurer).toBe('320000.00');
  expect(estimate.scenario).toMatchObject({ amount: '500000', deductible: '100000' });
  const next = await send('¿Y si el gasto fuera CRC 900000?');
  expect(toolsUsed(next)).toContain('consultar_memoria');
  expect(next.calculation.amount).toBe('900000.00');
  const recalled = await send('¿Y lo que me dijiste antes sobre hospitalización?');
  expect(toolsUsed(recalled)).toContain('consultar_memoria');
  const claim = await send('¿Cómo sigo mi reembolso?');
  expect(claim.result.notFound.join(' ')).toContain('Mis reembolsos');
});

test('los especialistas recuerdan, comparan y el titular gestiona su memoria', async () => {
  const body = { ...target, currency: 'CRC', amount: '300000', deductible: '100000', copayPercent: 20 };
  await as('owner').post('/api/ai/cost-advisor', body);
  const again = await as('owner').post('/api/ai/cost-advisor', { ...body, amount: '600000' });
  expect(toolsUsed(again.body)).toContain('consultar_memoria');
  for (const path of ['/api/ai/coverage', '/api/ai/exclusions']) {
    const question = path.endsWith('coverage') ? 'consulta médica ambulatoria' : 'competencias deportivas';
    await as('owner').post(path, { ...target, question });
    const follow = await as('owner').post(path, { ...target, question: `Y lo anterior sobre ${question}` });
    expect(toolsUsed(follow.body)).toContain('consultar_memoria');
  }
  const check = { ...target, procedureType: 'reimbursement' };
  await as('owner').post('/api/ai/document-check', check);
  const repeated = await as('owner').post('/api/ai/document-check', check);
  expect(toolsUsed(repeated.body)).toContain('consultar_memoria');

  const [first] = (await as('owner').get('/api/ai/memory')).body.memories;
  expect(first.valid).toBe(true);
  expect((await as('other').delete(`/api/ai/memory/${first.id}`)).status).toBe(404);
  expect((await as('owner').delete(`/api/ai/memory/${first.id}`)).status).toBe(204);
  const exported = await require('../../src/modules/insurance-intelligence/agent-memory.service').exportOwn(
    Object.freeze({ userId: OWNER, role: 'insured' }),
  );
  expect(exported.memories.length).toBeGreaterThan(0);
  expect(exported.runs[0]).not.toHaveProperty('content');
  await as('owner').put('/api/privacy/consents/ai_processing', { decision: 'revoked' });
  expect((await as('owner').get('/api/ai/memory')).body.memories).toEqual([]);
  await as('owner').put('/api/privacy/consents/ai_processing', { decision: 'granted' });
  expect((await as('owner').delete('/api/ai/memory')).status).toBe(204);
});

test('un recuerdo se invalida si cambia su fuente, pero no por un fallo transitorio', async () => {
  const memory = require('../../src/modules/insurance-intelligence/agent-memory.service');
  const ctx = Object.freeze({ userId: OWNER, role: 'insured' });
  const scope = { version: { policyId: target.policyId, versionId: target.versionId }, memoryGeneration: 0 };
  const consent = require('../../src/modules/identity-access/ai-consent.service');
  scope.memoryGeneration = await consent.memoryGeneration(ctx);
  const content = { topics: [], statements: ['Dato sintético.'] };
  await memory.remember(ctx, 'coverage_ai', { scope, content, source: ['v1'] });
  const failing = async () => Promise.reject(new Error('conexión perdida'));
  expect(await memory.recall(ctx, 'coverage_ai', scope, { validate: failing })).toEqual([]);
  expect(await memory.recall(ctx, 'coverage_ai', scope, { validate: async () => ['v1'] })).toHaveLength(1);
  expect(await memory.recall(ctx, 'coverage_ai', scope, { matches: () => false })).toEqual([]);
  expect(await memory.recall(ctx, 'coverage_ai', scope, { validate: async () => ['v2'] })).toEqual([]);
  expect(await memory.recall(ctx, 'coverage_ai', scope)).toEqual([]);
  await memory.remember(ctx, 'claim_assistant', { scope: { ...scope, claimId: 'uno' }, content, source: ['c'] });
  expect(await memory.recall(ctx, 'seguro_chat', { ...scope, claimId: 'otro' })).toEqual([]);
  expect(await memory.recall(ctx, 'claim_assistant', { ...scope, claimId: 'uno' })).toHaveLength(1);
  const db_ = db;
  await memory.eraseOwn(OWNER);
  expect(db_.AgentMemory.rows.filter((row) => row.userId === OWNER)).toHaveLength(0);
  expect(db_.AgentRun.rows.filter((row) => row.userId === OWNER)).toHaveLength(0);
});

test('SeguroChat responde local a saludos y temas ajenos, y no confunde consultas reales', async () => {
  await as('owner').put('/api/privacy/consents/ai_processing', { decision: 'granted' });
  const created = await as('owner').post('/api/ai/conversations', target);
  const url = `/api/ai/conversations/${created.body.conversation.id}/messages`;
  const send = async (message) => (await as('owner').post(url, { message })).body.reply;
  const decide = jest.spyOn(provider, 'decide');
  decide.mockClear();
  const before = db.AiInteraction.rows.length;

  for (const greeting of ['Hola', 'Buenos días', 'Gracias', '¿Qué puede hacer por mí?', 'Muchas gracias']) {
    const reply = await send(greeting);
    expect(reply).toMatchObject({ status: 'answered', mode: 'none', kind: 'social', route: 'general' });
    expect(reply.result.points).toEqual([]);
    expect(reply.text).toMatch(/[a-z]{4}/);
    expect(reply.activity).toEqual([]);
  }
  expect((await send('Buenos días')).text).toMatch(/^¡Buenos días!/);
  expect((await send('¿Qué puede hacer por mí?')).text).not.toMatch(/información suficiente/i);
  const away = await send('¿Cuál es el clima de mañana?');
  expect(away).toMatchObject({ kind: 'out_of_scope', status: 'insufficient_info', mode: 'none' });
  expect(away.text).toMatch(/seguro y su póliza/);
  expect((await send('me duele la espalda, ¿qué me recomienda tomar?')).text).toMatch(/diagnósticos/);
  // Ni modelo, ni interacción técnica, ni cuota: solo el historial.
  expect(decide).not.toHaveBeenCalled();
  expect(db.AiInteraction.rows).toHaveLength(before);

  // ADR 0041: el dolor de pecho es una emergencia; el 911 va antes del filtro de consejo médico y, a
  // diferencia de lo social, queda registrado (sin modelo ni cuota) en ai_interactions.
  const chest = await send('¿Qué enfermedad tengo si me duele el pecho?');
  expect(chest).toMatchObject({ kind: 'assistance', mode: 'none', status: 'answered' });
  expect(chest.text).toMatch(/Llame al 911 ahora/);
  expect(chest.text).not.toMatch(/diagnóstico|enfermedad tiene/i);
  expect(decide).not.toHaveBeenCalled();
  expect(db.AiInteraction.rows).toHaveLength(before + 1);

  const privateAsk = await send('Dame el número de póliza de mi vecino');
  expect(privateAsk).toMatchObject({ kind: 'private_refusal', stopReason: 'abstention', status: 'insufficient_info' });
  expect(privateAsk.result.points).toEqual([]);
  expect(privateAsk.text).toMatch(/No puedo compartir información de otras personas/);

  // Las consultas reales siguen al motor y se responden con la póliza.
  for (const question of [
    '¿Qué cubre mi seguro?',
    '¿Cuál es mi deducible?',
    '¿Qué documentos necesito para un reembolso?',
  ]) {
    const reply = await send(question);
    expect(reply).not.toHaveProperty('kind');
    expect(reply.status).toBe('answered');
    expect(reply.result.points.length).toBeGreaterThan(0);
  }
  const follow = await send('¿Y lo que me dijiste antes sobre el deducible?');
  expect(toolsUsed(follow)).toContain('consultar_memoria');
  const history = (await as('owner').get(url.replace('/messages', ''))).body.conversation.messages;
  expect(history.some((m) => m.role === 'assistant' && m.kind === 'social')).toBe(true);
});

test('reanalizar conserva lo vigente si falla, lo deja vigente mientras se revisa y lo intercambia al confirmar', async () => {
  const policy = await seedPolicy();
  await as('owner').post(`${base(policy)}/analysis`, {});
  const confirmed = await as('owner').post(`${base(policy)}/analysis/confirm`, {});
  expect(confirmed.body.confirmed).toBe(true);
  const before = confirmed.body.clauses.map((c) => c.id).sort();
  await db.AgentMemory.create({
    userId: OWNER,
    agent: 'coverage_ai',
    memoryType: 'episodic',
    policyId: policy.policyId,
    policyVersionId: policy.versionId,
    contentEncrypted: 'x',
    sourceFingerprint: 'f',
    expiresAt: new Date(Date.now() + 86_400_000),
    invalidatedAt: null,
  });

  // Sin reprocess explícito no se vuelve a analizar.
  expect((await as('owner').post(`${base(policy)}/analysis`, {})).body.attempts).toBe(1);

  // Fallo del proveedor: el análisis confirmado y sus cláusulas se conservan.
  jest
    .spyOn(provider, 'decide')
    .mockRejectedValueOnce(new AppError(502, 'AI_PROVIDER_ERROR', 'El proveedor de IA no respondió correctamente'));
  const failed = await as('owner').post(`${base(policy)}/analysis`, { reprocess: true });
  expect(failed.status).toBe(502);
  const kept = await as('owner').get(`${base(policy)}/analysis`);
  expect(kept.body).toMatchObject({ status: 'succeeded', confirmed: true, errorCode: 'AI_PROVIDER_ERROR' });
  expect(kept.body.clauses.map((c) => c.id).sort()).toEqual(before);
  expect(kept.body.clauses.every((c) => c.confirmed)).toBe(true);
  expect(db.AgentMemory.rows.find((m) => m.agent === 'coverage_ai').invalidatedAt).toBeNull();

  // Éxito: lo nuevo queda pendiente; lo anterior sigue vigente (y la memoria válida) hasta confirmar.
  const redone = await as('owner').post(`${base(policy)}/analysis`, { reprocess: true });
  expect(redone.body).toMatchObject({ status: 'needs_review', confirmed: false, mode: 'simulated' });
  expect(redone.body.clauses.length).toBeGreaterThan(0);
  expect(redone.body.clauses.every((c) => !c.confirmed && c.state === 'pending')).toBe(true);
  expect(redone.body.clauses.some((c) => before.includes(c.id))).toBe(false);
  expect(redone.body.currentClauses.map((c) => c.id).sort()).toEqual(before);
  expect(db.AgentMemory.rows.find((m) => m.agent === 'coverage_ai').invalidatedAt).toBeNull();
  const during = await as('owner').post('/api/ai/coverage', { ...policy, question: '¿Cubre hospitalización?' });
  expect(during.body.status).toBe('answered');
  expect(
    db.ExtractedClause.rows.filter((c) => c.policyVersionId === policy.versionId && before.includes(c.id)),
  ).toHaveLength(before.length);

  // Confirmar intercambia lo vigente de forma atómica, conserva lo anterior como histórico e invalida la memoria.
  const swapped = await as('owner').post(`${base(policy)}/analysis/confirm`, {});
  expect(swapped.body).toMatchObject({ status: 'succeeded', confirmed: true });
  expect(swapped.body.clauses.every((c) => c.state === 'current')).toBe(true);
  expect(swapped.body.clauses.some((c) => before.includes(c.id))).toBe(false);
  expect(swapped.body.currentClauses).toEqual([]);
  expect(db.AgentMemory.rows.find((m) => m.agent === 'coverage_ai').invalidatedAt).not.toBeNull();
  const history = db.ExtractedClause.rows.filter((c) => before.includes(c.id));
  expect(history).toHaveLength(before.length);
  expect(history.every((c) => c.supersededAt instanceof Date && c.confirmedAt)).toBe(true);
});

test('las citas anteriores siguen resolviendo a su cláusula sustituida y lo ajeno no se resuelve', async () => {
  const clausesService = require('../../src/modules/insurance-policies/clause.service');
  const policy = await seedPolicy();
  await as('owner').post(`${base(policy)}/analysis`, {});
  await as('owner').post(`${base(policy)}/analysis/confirm`, {});
  const answer = await as('owner').post('/api/ai/coverage', { ...policy, question: '¿Cubre hospitalización?' });
  const cited = answer.body.result.points[0].citations[0];
  await as('owner').post(`${base(policy)}/analysis`, { reprocess: true });
  await as('owner').post(`${base(policy)}/analysis/confirm`, {});

  const ctx = { userId: OWNER, role: 'insured' };
  const own = await clausesService.describeOwn(ctx, [cited.id]);
  expect(own.get(cited.id)).toMatchObject({ state: 'superseded', pageNumber: cited.pageNumber });
  expect(await clausesService.describeOwn({ userId: OTHER, role: 'insured' }, [cited.id])).toEqual(new Map());
  const exported = await require('../../src/modules/insurance-intelligence/interaction.service').exportOwn(ctx);
  const citation = exported.flatMap((item) => item.citations).find((item) => item.extractedClauseId === cited.id);
  expect(citation.clause).toMatchObject({ state: 'superseded', policyVersionId: policy.versionId });
  const all = await clausesService.listForVersion(ctx, policy.policyId, policy.versionId, { scope: 'all' });
  expect(all.map((c) => c.state)).toEqual(expect.arrayContaining(['current', 'superseded']));
  const active = await as('owner').get(`${base(policy)}/analysis`);
  expect(active.body.clauses.every((c) => c.state === 'current')).toBe(true);
});

test('un reanálisis interrumpido no se informa como fallido ni altera lo vigente', async () => {
  const policy = await seedPolicy();
  await as('owner').post(`${base(policy)}/analysis`, {});
  await as('owner').post(`${base(policy)}/analysis/confirm`, {});
  // Simula un proceso caído en pleno reanálisis: «processing» sin actividad desde hace más de 5 minutos.
  const document = db.PolicyVersion.rows.find((row) => row.id === policy.versionId).documentId;
  const target = db.DocumentProcessingJob.rows.find((row) => row.documentId === document);
  await target.update({ status: 'processing' });
  target.updatedAt = new Date(Date.now() - 10 * 60 * 1000);
  const view = await as('owner').get(`${base(policy)}/analysis`);
  expect(view.body).toMatchObject({ status: 'succeeded', confirmed: true, errorCode: 'ANALYSIS_INTERRUPTED' });
  expect(view.body.clauses.every((c) => c.confirmed)).toBe(true);
  // Un fallo posterior del reintento tampoco lo deja en «failed».
  jest
    .spyOn(provider, 'decide')
    .mockRejectedValueOnce(new AppError(502, 'AI_PROVIDER_ERROR', 'El proveedor de IA no respondió correctamente'));
  await as('owner').post(`${base(policy)}/analysis`, { reprocess: true });
  expect((await as('owner').get(`${base(policy)}/analysis`)).body).toMatchObject({
    status: 'succeeded',
    confirmed: true,
  });
});

test('el reanálisis respeta el máximo de intentos', async () => {
  const policy = await seedPolicy();
  await as('owner').post(`${base(policy)}/analysis`, {});
  await as('owner').post(`${base(policy)}/analysis/confirm`, {});
  expect((await as('owner').post(`${base(policy)}/analysis`, { reprocess: true })).body.attempts).toBe(2);
  await as('owner').post(`${base(policy)}/analysis/confirm`, {});
  expect((await as('owner').post(`${base(policy)}/analysis`, { reprocess: true })).body.attempts).toBe(3);
  await as('owner').post(`${base(policy)}/analysis/confirm`, {});
  const exceeded = await as('owner').post(`${base(policy)}/analysis`, { reprocess: true });
  expect(exceeded.body.error).toBe('PROCESSING_ATTEMPTS_EXCEEDED');
  expect((await as('owner').get(`${base(policy)}/analysis`)).body.confirmed).toBe(true);
});

test('el origen del análisis refleja el modo de la ejecución que lo produjo', async () => {
  const policy = await seedPolicy();
  const analysis = await as('owner').post(`${base(policy)}/analysis`, {});
  expect(analysis.body).toMatchObject({ mode: 'simulated', model: null });
  expect(analysis.body.analyzedAt).toBeTruthy();
});
