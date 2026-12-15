// Historial de las lecturas contractuales: cada desenlace queda registrado sin inventar consumo.
const policies = require('../../src/modules/insurance-policies/policy.service');
const contractDocuments = require('../../src/modules/insurance-policies/contract-document.service');
const clauses = require('../../src/modules/insurance-policies/contract-clause.service');
const documents = require('../../src/modules/document-management/document.service');
const interactions = require('../../src/modules/insurance-intelligence/interaction.service');
const runtime = require('../../src/modules/insurance-intelligence/agents/runtime');
const service = require('../../src/modules/insurance-intelligence/contract-policy-reader.service');
const AppError = require('../../src/shared/errors/AppError');

const ctx = { userId: 'owner', role: 'insured' };
const source = {
  id: 'contract-doc',
  documentId: 'document',
  documentType: 'individual_certificate',
  confirmationStatus: 'confirmed',
};
const run = {
  id: 'run-1',
  mode: 'live',
  model: 'modelo',
  usage: { input: 10, output: 5 },
  state: { facts: { pagesRead: new Set([1]) } },
};
const trace = { agent: 'policy_reader', policyId: 'policy', policyVersionId: null };
const analyses = [
  ['individual', () => service.analyze(ctx, 'policy', source.id)],
  ['conjunto', () => service.analyzeExpedient(ctx, 'policy')],
];

let record;
beforeEach(() => {
  jest.spyOn(interactions, 'assertCanRun').mockResolvedValue('generation');
  jest.spyOn(policies, 'get').mockResolvedValue({ id: 'policy', policyType: 'medical', policyNumber: 'SYN-1' });
  jest.spyOn(contractDocuments, 'list').mockResolvedValue([source]);
  jest
    .spyOn(documents, 'extractOwnDocumentPages')
    .mockResolvedValue({ pages: [{ pageNumber: 1, text: 'Texto sintético' }], characterCount: 15 });
  record = jest.spyOn(interactions, 'record').mockResolvedValue({});
});
afterEach(() => jest.restoreAllMocks());

describe.each(analyses)('análisis %s', (_name, execute) => {
  test.each([
    ['abstention', { status: 'insufficient_info' }, 'insufficient_evidence'],
    ['limit', { status: 'provider_error', errorCode: 'AI_INVALID_RESPONSE' }, 'partial'],
    ['clarification', { status: 'provider_error', errorCode: 'AI_INVALID_RESPONSE' }, 'partial'],
  ])('registra el desenlace %s con el consumo real de la ejecución', async (kind, expected, status) => {
    jest.spyOn(runtime, 'runAgent').mockResolvedValue({ kind, run });

    await expect(execute()).resolves.toMatchObject({ status, clauses: [] });

    expect(record).toHaveBeenCalledTimes(1);
    expect(record.mock.calls[0][1]).toMatchObject({
      ...trace,
      ...expected,
      isSimulated: false,
      model: 'modelo',
      inputTokens: 10,
      outputTokens: 5,
      result: { runId: 'run-1', sourceContractDocumentIds: [source.id] },
    });
  });

  test('un fallo del proveedor queda en el historial y se propaga el error original', async () => {
    const failure = new AppError(502, 'AI_PROVIDER_ERROR', 'El proveedor no respondió');
    jest.spyOn(runtime, 'runAgent').mockRejectedValue(failure);
    const recordFailure = jest.spyOn(interactions, 'recordFailure').mockRejectedValue(new Error('sin base'));

    await expect(execute()).rejects.toBe(failure);

    expect(recordFailure).toHaveBeenCalledWith(ctx, expect.objectContaining(trace), failure, expect.any(Number));
  });

  test('un fallo de guardado se registra y no expone el error de la base', async () => {
    jest.spyOn(runtime, 'runAgent').mockResolvedValue({ kind: 'final', output: { summary: [], clauses: [] }, run });
    const databaseError = Object.assign(new Error('INSERT con texto de la póliza'), { name: 'SequelizeDatabaseError' });
    jest.spyOn(clauses, 'recordPolicyReaderProposals').mockRejectedValue(databaseError);
    jest.spyOn(clauses, 'recordPolicyReaderProposalBatch').mockRejectedValue(databaseError);
    const log = jest.spyOn(console, 'error').mockImplementation(() => {});

    await expect(execute()).rejects.toMatchObject({ status: 500, code: 'PERSISTENCE_FAILED' });

    expect(record.mock.calls[0][1]).toMatchObject({ status: 'provider_error', errorCode: 'PERSISTENCE_FAILED' });
    expect(log.mock.calls.flat().join(' ')).not.toContain('texto de la póliza');
  });

  test('un rechazo propio durante el guardado se propaga y queda registrado con su código', async () => {
    jest.spyOn(runtime, 'runAgent').mockResolvedValue({ kind: 'final', output: { summary: [], clauses: [] }, run });
    const missing = new AppError(404, 'NOT_FOUND', 'Recurso no encontrado');
    jest.spyOn(clauses, 'recordPolicyReaderProposals').mockRejectedValue(missing);
    jest.spyOn(clauses, 'recordPolicyReaderProposalBatch').mockRejectedValue(missing);

    await expect(execute()).rejects.toBe(missing);
    expect(record.mock.calls[0][1]).toMatchObject({ status: 'provider_error', errorCode: 'NOT_FOUND' });
  });

  test.each([
    [new AppError(403, 'AI_CONSENT_REQUIRED', 'Consentimiento retirado'), 'AI_CONSENT_REQUIRED'],
    [new Error('inesperado'), 'AI_RUN_FAILED'],
  ])('tras haber llamado al modelo, %s queda registrado con el consumo acumulado', async (failure, errorCode) => {
    failure.agentRun = { ...run, state: { decisions: 2 } };
    jest.spyOn(runtime, 'runAgent').mockRejectedValue(failure);

    await expect(execute()).rejects.toBe(failure);

    expect(record.mock.calls[0][1]).toMatchObject({
      ...trace,
      status: 'provider_error',
      errorCode,
      isSimulated: false,
      inputTokens: 10,
      outputTokens: 5,
    });
  });
});
