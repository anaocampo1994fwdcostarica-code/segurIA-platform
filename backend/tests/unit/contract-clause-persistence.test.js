// Registro, propuestas y confirmación de cláusulas contractuales: citas literales, permisos y atomicidad.
const { UniqueConstraintError } = require('sequelize');
const { sequelize, PolicyContractClause } = require('../../src/database/models');
const documents = require('../../src/modules/document-management/document.service');
const agentMemory = require('../../src/modules/insurance-intelligence/agent-memory.service');
const contractDocuments = require('../../src/modules/insurance-policies/contract-document.service');
const service = require('../../src/modules/insurance-policies/contract-clause.service');

const ctx = { userId: 'owner', role: 'insured' };
const transaction = { LOCK: { UPDATE: 'UPDATE' } };
const source = { id: 'source', documentId: 'document' };
const input = {
  sourceContractDocumentId: source.id,
  clauseKey: 'deducible_anual',
  clauseType: 'deductible',
  sourcePage: 1,
  sourceQuote: 'Deducible anual de CRC 1000',
};
const stored = { ...input, id: 'clause' };
const asRow = (values) => ({ ...values, toJSON: () => values });

beforeEach(() => {
  jest.spyOn(sequelize, 'transaction').mockImplementation(async (work) => work(transaction));
  jest.spyOn(contractDocuments, 'list').mockResolvedValue([source]);
  jest.spyOn(documents, 'extractOwnDocumentPages').mockResolvedValue({
    pages: [{ pageNumber: 1, text: 'Cláusula 4.1 Deducible anual de CRC 1000' }],
  });
  jest.spyOn(agentMemory, 'invalidateForPolicy').mockResolvedValue();
});
afterEach(() => jest.restoreAllMocks());

describe('registro manual', () => {
  test('verifica documento, cita y sección antes de escribir', async () => {
    const create = jest.spyOn(PolicyContractClause, 'create');

    await expect(service.add(ctx, 'policy', { ...input, sourceContractDocumentId: 'ajeno' })).rejects.toMatchObject({
      status: 404,
    });
    await expect(service.add(ctx, 'policy', { ...input, sourceQuote: 'Texto inventado' })).rejects.toMatchObject({
      code: 'QUOTE_NOT_VERIFIED',
    });
    await expect(service.add(ctx, 'policy', { ...input, sourcePage: 9 })).rejects.toMatchObject({
      code: 'QUOTE_NOT_VERIFIED',
    });
    await expect(service.add(ctx, 'policy', { ...input, sectionRef: '9.9' })).rejects.toMatchObject({
      code: 'SECTION_NOT_VERIFIED',
    });
    expect(create).not.toHaveBeenCalled();
  });

  test('queda como manual y verificada; un duplicado responde 409 y otro error se propaga', async () => {
    const create = jest.spyOn(PolicyContractClause, 'create').mockResolvedValue(asRow(stored));

    await expect(service.add(ctx, 'policy', { ...input, sectionRef: '4.1' })).resolves.toEqual(stored);
    expect(create.mock.calls[0][0]).toMatchObject({
      ownerUserId: 'owner',
      sourceType: 'manual',
      analysisRunId: null,
      evidenceStatus: 'literal_verified',
    });

    create.mockRejectedValueOnce(new UniqueConstraintError({}));
    await expect(service.add(ctx, 'policy', input)).rejects.toMatchObject({ code: 'CLAUSE_ALREADY_RECORDED' });
    const failure = new Error('sin conexión');
    create.mockRejectedValueOnce(failure);
    await expect(service.add(ctx, 'policy', input)).rejects.toBe(failure);
  });
});

describe('propuestas de PolicyReader', () => {
  beforeEach(() => {
    jest.spyOn(PolicyContractClause, 'bulkCreate').mockResolvedValue([]);
    jest.spyOn(PolicyContractClause, 'findAll').mockResolvedValue([asRow(stored)]);
  });

  test('no admite documentos que no son del titular', async () => {
    await expect(service.recordPolicyReaderProposals(ctx, 'policy', 'ajeno', 'run', [])).rejects.toMatchObject({
      status: 404,
    });
    await expect(
      service.recordPolicyReaderProposalBatch(ctx, 'policy', 'run', [
        { sourceContractDocumentId: 'ajeno', proposals: [] },
      ]),
    ).rejects.toMatchObject({ status: 404 });
  });

  test('escribe el historial en la misma transacción, también sin propuestas', async () => {
    const onWrite = jest.fn();

    await service.recordPolicyReaderProposals(ctx, 'policy', source.id, 'run', [], { onWrite });
    await service.recordPolicyReaderProposalBatch(ctx, 'policy', 'run', [], { onWrite });
    expect(onWrite.mock.calls).toEqual([
      [transaction, []],
      [transaction, []],
    ]);
    expect(PolicyContractClause.bulkCreate).not.toHaveBeenCalled();

    const batch = [{ sourceContractDocumentId: source.id, proposals: [input] }];
    await expect(service.recordPolicyReaderProposalBatch(ctx, 'policy', 'run', batch, { onWrite })).resolves.toEqual([
      stored,
    ]);
    expect(onWrite).toHaveBeenLastCalledWith(transaction, [stored]);
    expect(PolicyContractClause.bulkCreate.mock.calls[0][0][0]).toMatchObject({
      evidenceStatus: 'needs_review',
      sourceType: 'policy_reader',
      analysisRunId: 'run',
    });
  });
});

describe('confirmación de una propuesta', () => {
  const candidate = (overrides) => ({
    ...stored,
    sourceType: 'policy_reader',
    evidenceStatus: 'needs_review',
    update: jest.fn(),
    toJSON: () => stored,
    ...overrides,
  });
  const confirm = () => service.confirmPolicyReaderCandidate(ctx, 'policy', 'clause');

  test.each([
    ['inexistente', null],
    ['manual', candidate({ sourceType: 'manual' })],
    ['de un documento retirado', candidate({ sourceContractDocumentId: 'otro' })],
  ])('una cláusula %s responde 404', async (_name, found) => {
    jest.spyOn(PolicyContractClause, 'findOne').mockResolvedValue(found);

    await expect(confirm()).rejects.toMatchObject({ status: 404 });
  });

  test('no confirma una cita que ya no está en la página', async () => {
    jest.spyOn(PolicyContractClause, 'findOne').mockResolvedValue(candidate({ sourceQuote: 'Otra cita' }));

    await expect(confirm()).rejects.toMatchObject({ status: 409, code: 'QUOTE_NOT_VERIFIED' });
  });

  test('bloquea la fila antes de confirmar y rechaza si ya no está pendiente', async () => {
    const locked = candidate();
    const find = jest
      .spyOn(PolicyContractClause, 'findOne')
      .mockResolvedValueOnce(candidate())
      .mockResolvedValueOnce(locked);

    await expect(confirm()).resolves.toEqual(stored);
    expect(locked.update).toHaveBeenCalledWith({ evidenceStatus: 'literal_verified' }, { transaction });

    find.mockResolvedValueOnce(candidate()).mockResolvedValueOnce(null);
    await expect(confirm()).rejects.toMatchObject({ status: 404 });
  });
});
