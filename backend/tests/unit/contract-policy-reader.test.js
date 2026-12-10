const policies = require('../../src/modules/insurance-policies/policy.service');
const contractDocuments = require('../../src/modules/insurance-policies/contract-document.service');
const documents = require('../../src/modules/document-management/document.service');
const interactions = require('../../src/modules/insurance-intelligence/interaction.service');
const runtime = require('../../src/modules/insurance-intelligence/agents/runtime');
const service = require('../../src/modules/insurance-intelligence/contract-policy-reader.service');
const clauses = require('../../src/modules/insurance-policies/contract-clause.service');

const ctx = { userId: 'owner', role: 'insured' };
const source = {
  id: 'contract-doc',
  documentId: 'document',
  documentType: 'individual_certificate',
  effectiveFrom: '2026-01-01',
  effectiveTo: null,
  versionLabel: 'renewal-1',
};
const policy = { id: 'policy', policyType: 'medical', policyNumber: 'SYN-1234' };
const output = {
  summary: [{ statement: 'La póliza contempla atención en red.', clauseIndexes: [0] }],
  clauses: [
    {
      clauseType: 'coverage',
      title: 'Atención en red',
      sectionRef: '4.1',
      pageNumber: 1,
      quote: 'Atención en red autorizada para hospitalización.',
      amount: null,
      currency: null,
    },
  ],
};

afterEach(() => jest.restoreAllMocks());

function setupAnalysis({ rawPage = 'Atención en red autorizada para hospitalización.' } = {}) {
  jest.spyOn(interactions, 'assertCanRun').mockResolvedValue('generation');
  jest.spyOn(policies, 'get').mockResolvedValue(policy);
  jest.spyOn(contractDocuments, 'list').mockResolvedValue([source]);
  jest.spyOn(documents, 'extractOwnDocumentPages').mockResolvedValue({
    pages: [{ pageNumber: 1, text: rawPage }],
    characterCount: rawPage.length,
  });
  jest.spyOn(runtime, 'runAgent').mockResolvedValue({
    kind: 'final',
    output,
    run: {
      id: 'e4a73869-29dc-4e6a-9d96-c9c43b610eef',
      mode: 'simulated',
      usage: { input: null, output: null },
      state: { facts: { pagesRead: new Set([1]) } },
    },
  });
}

test('PolicyReader persiste propuestas solo para citas literales y las deja pendientes', async () => {
  setupAnalysis();
  const persisted = {
    id: 'candidate',
    ...output.clauses[0],
    evidenceStatus: 'needs_review',
    sourceType: 'policy_reader',
    analysisRunId: 'e4a73869-29dc-4e6a-9d96-c9c43b610eef',
  };
  jest.spyOn(clauses, 'recordPolicyReaderProposals').mockResolvedValue([persisted]);
  const result = await service.analyze(ctx, 'policy', source.id);
  expect(interactions.assertCanRun).toHaveBeenCalledWith(ctx);
  expect(runtime.runAgent).toHaveBeenCalledWith(
    expect.objectContaining({
      agentId: 'policy_reader',
      scope: { version: expect.objectContaining({ documentType: 'individual_certificate', versionId: null }) },
    }),
  );
  expect(clauses.recordPolicyReaderProposals).toHaveBeenCalledWith(
    ctx,
    'policy',
    source.id,
    'e4a73869-29dc-4e6a-9d96-c9c43b610eef',
    [
      expect.objectContaining({
        evidenceStatus: 'needs_review',
        sourceType: 'policy_reader',
        sourceContractDocumentId: source.id,
      }),
    ],
    { onWrite: expect.any(Function) },
  );
  expect(result).toMatchObject({ status: 'needs_review', mode: 'simulated', clauses: [persisted] });
});

test('descarta como evidencia cualquier cita que no aparezca literalmente en el PDF original', async () => {
  setupAnalysis({ rawPage: 'Texto diferente del contenido citado por el modelo.' });
  jest.spyOn(clauses, 'recordPolicyReaderProposals').mockResolvedValue([]);
  const result = await service.analyze(ctx, 'policy', source.id);
  expect(clauses.recordPolicyReaderProposals).toHaveBeenCalledWith(ctx, 'policy', source.id, expect.any(String), [], {
    onWrite: expect.any(Function),
  });
  expect(result).toMatchObject({ status: 'insufficient_evidence', clauses: [] });
});

test('las propuestas pendientes no se incluyen en la resolución contractual', () => {
  const resolvedSources = { status: 'resolved_sources', applicable: [{ id: source.id, affectedClauseIds: [] }] };
  const resolved = clauses.resolveClauses(
    [
      { ...output.clauses[0], id: 'pending', sourceContractDocumentId: source.id, evidenceStatus: 'needs_review' },
      { ...output.clauses[0], id: 'verified', sourceContractDocumentId: source.id, evidenceStatus: 'literal_verified' },
    ],
    resolvedSources,
    '2026-06-01',
  );
  expect(resolved).toHaveLength(1);
  expect(resolved[0].effective.map((item) => item.id)).toEqual(['verified']);
});

test('una adenda que identifica una exclusión derogada la retira aunque la nueva cláusula use otra clave', () => {
  const original = {
    ...output.clauses[0],
    id: 'excluded-clause',
    clauseKey: 'exclusion_preexistence',
    clauseType: 'exclusion',
    sourceContractDocumentId: 'base',
    evidenceStatus: 'literal_verified',
  };
  const replacement = {
    ...output.clauses[0],
    id: 'exception-clause',
    clauseKey: 'exception_preexistence',
    clauseType: 'exception',
    sourceContractDocumentId: 'amendment',
    evidenceStatus: 'literal_verified',
  };
  const resolved = clauses.resolveClauses(
    [original, replacement],
    {
      status: 'resolved_sources',
      applicable: [
        { id: 'base', affectedClauseIds: [] },
        { id: 'amendment', modifiesDocumentId: 'base', affectedClauseIds: ['excluded-clause'] },
      ],
    },
    '2026-06-01',
  );

  expect(resolved.find((entry) => entry.clauseKey === 'exclusion_preexistence')).toMatchObject({
    status: 'superseded',
    effective: [],
    overridden: [expect.objectContaining({ id: 'excluded-clause' })],
  });
  expect(resolved.find((entry) => entry.clauseKey === 'exception_preexistence').status).toBe('documented');
});

test('claves de cláusula son estables ante tildes y mayúsculas', () => {
  expect(service.clauseKey({ clauseType: 'coverage', title: 'Atención Médica' })).toBe(
    service.clauseKey({ clauseType: 'coverage', title: 'ATENCION MEDICA' }),
  );
});
