// Integración de la orquestación con el consentimiento (revocación) y la baja de cuenta (ADR 0034).
const mockCancel = jest.fn(async () => 2);
const mockForget = jest.fn(async () => {});
const mockErase = jest.fn(async () => {});
const mockCreate = jest.fn(async () => ({}));
const mockTransaction = jest.fn(async (fn) => fn('tx'));
const mockLatest = { event: { decision: 'granted', legalDocumentVersionId: 'v1', grantedAt: new Date() } };

jest.mock('../../src/database/models', () => ({
  sequelize: { transaction: mockTransaction, query: jest.fn(async () => [{ generation: 1 }]) },
  LegalDocument: {},
  LegalDocumentVersion: {
    findAll: async () => [{ id: 'v1', version: '1', content: 'texto', effectiveFrom: new Date(0), effectiveTo: null }],
  },
  User: {},
  UserConsent: { findOne: async () => mockLatest.event, create: mockCreate },
}));
jest.mock('../../src/modules/platform-administration/audit.service', () => ({ record: jest.fn(async () => {}) }));
jest.mock('../../src/modules/insurance-intelligence/agent-memory.service', () => ({ forget: mockForget }));
jest.mock('../../src/modules/insurance-intelligence/agent-orchestration.service', () => ({
  cancelForUser: mockCancel,
  eraseOwn: mockErase,
}));

const consent = require('../../src/modules/identity-access/ai-consent.service');

const ctx = { userId: 'u1', sessionId: 's', role: 'insured' };

test('revocar el consentimiento cancela los trabajos en cola dentro de la misma transacción', async () => {
  await consent.setDecision(ctx, 'revoked');
  expect(mockCreate).toHaveBeenCalledWith(expect.objectContaining({ decision: 'revoked' }), { transaction: 'tx' });
  expect(mockForget).toHaveBeenCalledWith('u1', 'tx');
  expect(mockCancel).toHaveBeenCalledWith('u1', 'tx');
});

test('conceder el consentimiento no activa ni cancela nada (no hay análisis retroactivo)', async () => {
  mockLatest.event = { decision: 'revoked', legalDocumentVersionId: 'v1', grantedAt: new Date() };
  await consent.setDecision(ctx, 'granted');
  expect(mockCreate).toHaveBeenCalledWith(expect.objectContaining({ decision: 'granted' }), { transaction: 'tx' });
  expect(mockCancel).not.toHaveBeenCalled();
});

test('la baja de cuenta incluye la limpieza de trabajos y resultados de agentes, antes de la memoria', () => {
  const source = require('node:fs').readFileSync(
    require('node:path').join(__dirname, '../../src/modules/identity-access/account-deletion.service.js'),
    'utf8',
  );
  const list = source
    .match(/const ERASERS = \[([\s\S]*?)\];/)[1]
    .replace(/\s+/g, ' ')
    .trim();
  expect(list).toMatch(/agentOrchestration, agentMemory/);
});
