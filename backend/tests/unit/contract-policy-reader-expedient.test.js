const policies = require('../../src/modules/insurance-policies/policy.service');
const contractDocuments = require('../../src/modules/insurance-policies/contract-document.service');
const documents = require('../../src/modules/document-management/document.service');
const interactions = require('../../src/modules/insurance-intelligence/interaction.service');
const runtime = require('../../src/modules/insurance-intelligence/agents/runtime');
const service = require('../../src/modules/insurance-intelligence/contract-policy-reader.service');
const clauses = require('../../src/modules/insurance-policies/contract-clause.service');

const ctx = { userId: 'owner', role: 'insured' };
const policy = {
  id: 'policy',
  policyType: 'medical',
  policyNumber: 'SYN-1234',
  versions: [{ id: 'version-1', versionNumber: 1 }],
};
const makeSource = (overrides) => ({
  id: 'source-1',
  documentId: 'document-1',
  documentType: 'individual_certificate',
  confirmationStatus: 'confirmed',
  effectiveFrom: '2026-01-01',
  effectiveTo: null,
  ...overrides,
});

afterEach(() => jest.restoreAllMocks());

test('one execution compares confirmed documents and retains each literal citation source/page', async () => {
  const first = makeSource({});
  const second = makeSource({
    id: 'source-2',
    documentId: 'document-2',
    documentType: 'endorsement',
    effectiveFrom: '2026-02-01',
  });
  const unconfirmed = makeSource({ id: 'source-3', documentId: 'document-3', confirmationStatus: 'unconfirmed' });
  jest.spyOn(interactions, 'assertCanRun').mockResolvedValue('generation');
  jest.spyOn(policies, 'get').mockResolvedValue(policy);
  jest.spyOn(contractDocuments, 'list').mockResolvedValue([first, second, unconfirmed]);
  jest
    .spyOn(documents, 'extractOwnDocumentPages')
    .mockResolvedValueOnce({
      pages: [{ pageNumber: 1, text: 'Base coverage applies for hospital stays.' }],
      characterCount: 42,
    })
    .mockResolvedValueOnce({
      pages: [{ pageNumber: 3, text: 'Endorsement modifies hospital coverage.' }],
      characterCount: 40,
    });
  const output = {
    summary: [],
    clauses: [
      {
        clauseType: 'coverage',
        title: 'Base coverage',
        sectionRef: null,
        pageNumber: 1,
        quote: 'Base coverage applies for hospital stays.',
        amount: null,
        currency: null,
      },
      {
        clauseType: 'special_condition',
        title: 'Endorsement',
        sectionRef: null,
        pageNumber: 2,
        quote: 'Endorsement modifies hospital coverage.',
        amount: null,
        currency: null,
      },
    ],
  };
  const runId = 'e4a73869-29dc-4e6a-9d96-c9c43b610eef';
  jest.spyOn(runtime, 'runAgent').mockResolvedValue({
    kind: 'final',
    output,
    run: {
      id: runId,
      mode: 'simulated',
      usage: { input: null, output: null },
      state: { facts: { pagesRead: new Set([1, 2]) } },
    },
  });
  jest
    .spyOn(clauses, 'recordPolicyReaderProposalBatch')
    .mockImplementation(async (_ctx, _policy, _run, batches) =>
      batches.flatMap(({ sourceContractDocumentId, proposals }) =>
        proposals.map((item) => ({ ...item, id: `${sourceContractDocumentId}-candidate` })),
      ),
    );

  const result = await service.analyzeExpedient(ctx, 'policy');
  expect(runtime.runAgent).toHaveBeenCalledTimes(1);
  // Aunque la póliza tenga versiones, el expediente contractual no se atribuye a ninguna.
  expect(runtime.runAgent.mock.calls[0][0].scope.version).toMatchObject({ policyId: 'policy', versionId: null });
  expect(JSON.parse(runtime.runAgent.mock.calls[0][0].sections.fuentes_del_expediente)).toEqual(
    expect.arrayContaining([
      expect.objectContaining({ documentType: 'individual_certificate', firstVirtualPage: 1, lastVirtualPage: 1 }),
      expect.objectContaining({ documentType: 'endorsement', firstVirtualPage: 2, lastVirtualPage: 2 }),
    ]),
  );
  expect(clauses.recordPolicyReaderProposalBatch).toHaveBeenCalledWith(
    ctx,
    'policy',
    runId,
    [
      {
        sourceContractDocumentId: first.id,
        proposals: [expect.objectContaining({ sourcePage: 1, sourceQuote: output.clauses[0].quote })],
      },
      {
        sourceContractDocumentId: second.id,
        proposals: [expect.objectContaining({ sourcePage: 3, sourceQuote: output.clauses[1].quote })],
      },
    ],
    { onWrite: expect.any(Function) },
  );
  expect(result).toMatchObject({
    status: 'needs_review',
    sourceCount: 2,
    excludedDocuments: 1,
    clauses: [
      expect.objectContaining({ sourceContractDocumentId: first.id, evidenceStatus: 'needs_review' }),
      expect.objectContaining({ sourceContractDocumentId: second.id, evidenceStatus: 'needs_review' }),
    ],
  });
});

test('requires confirmed typed documents and rejects an oversized expediente before model execution', async () => {
  jest.spyOn(runtime, 'runAgent');
  jest.spyOn(interactions, 'assertCanRun').mockResolvedValue('generation');
  jest.spyOn(policies, 'get').mockResolvedValue(policy);
  jest.spyOn(contractDocuments, 'list').mockResolvedValue([makeSource({ confirmationStatus: 'unconfirmed' })]);
  await expect(service.analyzeExpedient(ctx, 'policy')).rejects.toMatchObject({
    code: 'CONTRACT_DOCUMENTS_NOT_CONFIRMED',
  });
  expect(runtime.runAgent).not.toHaveBeenCalled();

  jest.spyOn(contractDocuments, 'list').mockResolvedValue([makeSource({})]);
  jest.spyOn(documents, 'extractOwnDocumentPages').mockResolvedValue({
    pages: Array.from({ length: 101 }, (_, index) => ({ pageNumber: index + 1, text: 'text' })),
    characterCount: 101,
  });
  await expect(service.analyzeExpedient(ctx, 'policy')).rejects.toMatchObject({ code: 'AI_INPUT_TOO_LARGE' });
  expect(runtime.runAgent).not.toHaveBeenCalled();
});
