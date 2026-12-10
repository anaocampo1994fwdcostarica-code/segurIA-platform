const { PolicyContractClause, sequelize } = require('../../src/database/models');
const contractDocuments = require('../../src/modules/insurance-policies/contract-document.service');
const documents = require('../../src/modules/document-management/document.service');
const memory = require('../../src/modules/insurance-intelligence/agent-memory.service');
const service = require('../../src/modules/insurance-policies/contract-clause.service');

const ctx = { userId: 'owner', role: 'insured' };
const source = { id: 'source-1', documentId: 'document-1', effectiveFrom: '2026-01-01', effectiveTo: null };
const quote = 'Atención en red autorizada para hospitalización.';
const candidate = {
  clauseKey: 'coverage_atencion_en_red',
  clauseType: 'coverage',
  title: 'Atención en red',
  sectionRef: '4.1',
  sourcePage: 1,
  sourceQuote: quote,
  effectiveFrom: source.effectiveFrom,
  effectiveTo: null,
};

afterEach(() => jest.restoreAllMocks());

test('guarda propuestas de PolicyReader como pendientes vinculadas a la ejecución', async () => {
  jest.spyOn(contractDocuments, 'list').mockResolvedValue([source]);
  jest.spyOn(sequelize, 'transaction').mockImplementation((callback) => callback({}));
  jest.spyOn(PolicyContractClause, 'bulkCreate').mockResolvedValue([]);
  jest.spyOn(PolicyContractClause, 'findAll').mockResolvedValue([
    {
      toJSON: () => ({
        ...candidate,
        evidenceStatus: 'needs_review',
        sourceType: 'policy_reader',
        analysisRunId: 'run-1',
      }),
    },
  ]);
  const result = await service.recordPolicyReaderProposals(ctx, 'policy-1', source.id, 'run-1', [candidate]);
  expect(PolicyContractClause.bulkCreate).toHaveBeenCalledWith(
    [
      expect.objectContaining({
        ...candidate,
        policyId: 'policy-1',
        ownerUserId: ctx.userId,
        evidenceStatus: 'needs_review',
        sourceType: 'policy_reader',
        analysisRunId: 'run-1',
      }),
    ],
    expect.objectContaining({ ignoreDuplicates: true }),
  );
  expect(result[0]).toMatchObject({ evidenceStatus: 'needs_review', sourceType: 'policy_reader' });
});

test('no confirma una propuesta si la cita ya no coincide con el PDF original', async () => {
  jest.spyOn(contractDocuments, 'list').mockResolvedValue([source]);
  jest.spyOn(PolicyContractClause, 'findOne').mockResolvedValue({
    id: 'clause-1',
    sourceContractDocumentId: source.id,
    sourceType: 'policy_reader',
    sourcePage: 1,
    sourceQuote: quote,
    evidenceStatus: 'needs_review',
  });
  jest.spyOn(documents, 'extractOwnDocumentPages').mockResolvedValue({
    pages: [{ pageNumber: 1, text: 'El contenido fuente fue reemplazado.' }],
    characterCount: 40,
  });
  const transaction = jest.spyOn(sequelize, 'transaction');
  const invalidation = jest.spyOn(memory, 'invalidateForPolicy');
  await expect(service.confirmPolicyReaderCandidate(ctx, 'policy-1', 'clause-1')).rejects.toMatchObject({
    code: 'QUOTE_NOT_VERIFIED',
    status: 409,
  });
  expect(transaction).not.toHaveBeenCalled();
  expect(invalidation).not.toHaveBeenCalled();
});

test('confirma la propuesta solo tras cotejar la cita e invalida memoria de la póliza', async () => {
  jest.spyOn(contractDocuments, 'list').mockResolvedValue([source]);
  const row = {
    id: 'clause-1',
    sourceContractDocumentId: source.id,
    sourceType: 'policy_reader',
    sourcePage: 1,
    sourceQuote: quote,
    evidenceStatus: 'needs_review',
    update: jest.fn(async (values) => Object.assign(row, values)),
    toJSON: () => ({ id: row.id, evidenceStatus: row.evidenceStatus }),
  };
  jest.spyOn(PolicyContractClause, 'findOne').mockResolvedValueOnce(row).mockResolvedValueOnce(row);
  jest.spyOn(documents, 'extractOwnDocumentPages').mockResolvedValue({
    pages: [{ pageNumber: 1, text: `Sección 4.1: ${quote}` }],
    characterCount: 80,
  });
  jest.spyOn(sequelize, 'transaction').mockImplementation((callback) => callback({ LOCK: { UPDATE: 'UPDATE' } }));
  jest.spyOn(memory, 'invalidateForPolicy').mockResolvedValue();
  await expect(service.confirmPolicyReaderCandidate(ctx, 'policy-1', 'clause-1')).resolves.toEqual({
    id: 'clause-1',
    evidenceStatus: 'literal_verified',
  });
  expect(memory.invalidateForPolicy).toHaveBeenCalledWith(ctx, 'policy-1', expect.any(Object));
});

test('la confirmación exige que la cláusula provenga de PolicyReader', async () => {
  jest.spyOn(contractDocuments, 'list').mockResolvedValue([source]);
  jest.spyOn(PolicyContractClause, 'findOne').mockResolvedValue({
    id: 'manual-clause',
    sourceContractDocumentId: source.id,
    sourceType: 'manual',
    evidenceStatus: 'needs_review',
    sourcePage: 1,
    sourceQuote: quote,
  });
  const extract = jest.spyOn(documents, 'extractOwnDocumentPages');
  await expect(service.confirmPolicyReaderCandidate(ctx, 'policy-1', 'manual-clause')).rejects.toMatchObject({
    status: 404,
  });
  expect(extract).not.toHaveBeenCalled();
});
