// Expediente contractual: propiedad, validaciones de entrada, limpieza ante fallos y confirmación con cita.
const { sequelize, Policy, PolicyContractDocument, PolicyContractClause } = require('../../src/database/models');
const documents = require('../../src/modules/document-management/document.service');
const agentMemory = require('../../src/modules/insurance-intelligence/agent-memory.service');
const service = require('../../src/modules/insurance-policies/contract-document.service');

const ctx = { userId: 'owner', role: 'insured' };
const transaction = { LOCK: { UPDATE: 'UPDATE' } };
const policy = { id: 'policy', policyType: 'medical' };
const upload = { buffer: Buffer.from('sintetico') };
const prepared = { key: 'clave-temporal', pdf: { status: 'succeeded' } };
const library = { id: 'library-doc', mimeType: 'application/pdf', processingStatus: 'succeeded' };
const row = (overrides = {}) => ({ id: 'contract-doc', policyId: 'policy', documentId: 'document', ...overrides });

let create;
let findDocument;
beforeEach(() => {
  jest.spyOn(sequelize, 'transaction').mockImplementation(async (work) => work(transaction));
  jest.spyOn(Policy, 'findOne').mockResolvedValue(policy);
  create = jest.spyOn(PolicyContractDocument, 'create').mockImplementation(async (values) => row(values));
  findDocument = jest.spyOn(PolicyContractDocument, 'findOne').mockResolvedValue(null);
  jest.spyOn(PolicyContractClause, 'count').mockResolvedValue(0);
  jest.spyOn(documents, 'preparePdf').mockResolvedValue(prepared);
  jest.spyOn(documents, 'createPolicyDocument').mockResolvedValue({ id: 'uploaded-doc' });
  jest.spyOn(documents, 'getOwnDocumentMetadata').mockResolvedValue([library]);
  jest.spyOn(documents, 'removePreparedFile').mockResolvedValue();
  jest.spyOn(agentMemory, 'invalidateForPolicy').mockResolvedValue();
});
afterEach(() => jest.restoreAllMocks());

describe('listado', () => {
  test('una póliza ajena o inexistente responde 404', async () => {
    Policy.findOne.mockResolvedValue(null);

    await expect(service.list(ctx, 'policy')).rejects.toMatchObject({ status: 404 });
  });

  test('filtra por titular y expone del archivo solo sus metadatos', async () => {
    const stored = {
      id: 'document',
      originalFilename: 'certificado.pdf',
      mimeType: 'application/pdf',
      sha256: 'a'.repeat(64),
      status: 'ready',
      storageKey: 'no-debe-salir',
    };
    const findAll = jest
      .spyOn(PolicyContractDocument, 'findAll')
      .mockResolvedValue([row({ document: stored }), row({ id: 'sin-archivo' })]);

    const [first, second] = await service.list(ctx, 'policy');

    expect(findAll.mock.calls[0][0].where).toEqual({ policyId: 'policy', ownerUserId: 'owner' });
    expect(first.document).toEqual({
      id: 'document',
      filename: 'certificado.pdf',
      mimeType: 'application/pdf',
      sha256: 'a'.repeat(64),
      status: 'ready',
    });
    expect(second.document).toBeUndefined();
  });
});

describe('incorporación', () => {
  const add = (input, file) => service.add(ctx, 'policy', { documentType: 'addendum', ...input }, file);

  test('exige exactamente una fuente', async () => {
    await expect(add({})).rejects.toMatchObject({ code: 'DOCUMENT_REQUIRED' });
    await expect(add({ documentId: library.id }, upload)).rejects.toMatchObject({ code: 'AMBIGUOUS_DOCUMENT' });
    expect(create).not.toHaveBeenCalled();
  });

  test('un archivo subido queda sin confirmar, invalida la memoria y no infiere datos ausentes', async () => {
    const result = await add({}, upload);

    expect(create.mock.calls[0][0]).toMatchObject({
      documentId: 'uploaded-doc',
      ownerUserId: 'owner',
      sourceType: 'holder_upload',
      extractionStatus: 'extracted',
      confirmationStatus: 'unconfirmed',
      versionLabel: null,
      effectiveFrom: null,
      effectiveTo: null,
      affectedClauseIds: [],
      affectedBenefitKeys: [],
    });
    expect(agentMemory.invalidateForPolicy).toHaveBeenCalledWith(ctx, 'policy', transaction);
    expect(result.id).toBe('contract-doc');
  });

  test.each([
    ['no_text', 'no_text'],
    [undefined, 'pending'],
  ])('conserva el estado de extracción de un documento propio (%s)', async (processingStatus, expected) => {
    documents.getOwnDocumentMetadata.mockResolvedValue([{ ...library, processingStatus }]);

    await add({ documentId: library.id });

    expect(create.mock.calls[0][0]).toMatchObject({ sourceType: 'holder_library', extractionStatus: expected });
  });

  test('rechaza un documento propio que no es PDF o que ya está en el expediente', async () => {
    documents.getOwnDocumentMetadata.mockResolvedValueOnce([{ ...library, mimeType: 'image/png' }]);
    await expect(add({ documentId: library.id })).rejects.toMatchObject({ code: 'PDF_REQUIRED' });

    findDocument.mockResolvedValueOnce(row());
    await expect(add({ documentId: library.id })).rejects.toMatchObject({ code: 'DOCUMENT_ALREADY_LINKED' });
    expect(documents.removePreparedFile).not.toHaveBeenCalled();
  });

  test('un documento modificado de otro expediente responde 404 y borra el archivo preparado', async () => {
    await expect(add({ modifiesDocumentId: 'ajeno' }, upload)).rejects.toMatchObject({ status: 404 });

    expect(documents.removePreparedFile).toHaveBeenCalledWith('clave-temporal');
    expect(create).not.toHaveBeenCalled();
  });

  test('solo permite modificar cláusulas que pertenecen al documento indicado', async () => {
    findDocument.mockResolvedValue(row({ id: 'base' }));
    const input = { modifiesDocumentId: 'base', affectedClauseIds: ['uno', 'uno'] };

    await expect(add(input, upload)).rejects.toMatchObject({ status: 404 });

    PolicyContractClause.count.mockResolvedValue(1);
    await add({ ...input, relationNote: 'Modifica la cláusula uno' }, upload);
    expect(create.mock.calls[0][0]).toMatchObject({ modifiesDocumentId: 'base', affectedClauseIds: ['uno', 'uno'] });
  });

  test('no admite cláusulas modificadas sin decir qué documento se modifica', async () => {
    await expect(add({ affectedClauseIds: ['uno'] }, upload)).rejects.toMatchObject({
      code: 'MODIFIED_DOCUMENT_REQUIRED',
    });
  });

  test('si falla la limpieza del archivo, se propaga el error original', async () => {
    const failure = new Error('fallo de escritura');
    create.mockRejectedValue(failure);
    documents.removePreparedFile.mockRejectedValue(new Error('no se pudo borrar'));

    await expect(add({}, upload)).rejects.toBe(failure);
  });
});

describe('confirmación', () => {
  const input = { pageNumber: 1, quote: 'Plan   médico sintético' };
  const confirm = () => service.confirm(ctx, 'policy', 'contract-doc', input);
  const stored = (overrides) => ({
    ...row({ documentType: 'individual_certificate', confirmationStatus: 'unconfirmed', ...overrides }),
    update: jest.fn(async function update(values) {
      Object.assign(this, values);
    }),
  });
  const pages = (text) =>
    jest.spyOn(documents, 'extractOwnDocumentPages').mockResolvedValue({ pages: [{ pageNumber: 1, text }] });

  test('un documento ajeno responde 404', async () => {
    await expect(confirm()).rejects.toMatchObject({ status: 404 });
  });

  test('exige clasificar el documento antes de confirmarlo', async () => {
    findDocument.mockResolvedValue(stored({ documentType: 'unclassified' }));

    await expect(confirm()).rejects.toMatchObject({ code: 'DOCUMENT_TYPE_REQUIRED' });
  });

  test.each(['Otro texto', ''])('rechaza una cita que no está en la página (%s)', async (text) => {
    findDocument.mockResolvedValue(stored());
    pages(text);

    await expect(confirm()).rejects.toMatchObject({ code: 'QUOTE_NOT_VERIFIED' });
    expect(sequelize.transaction).not.toHaveBeenCalled();
  });

  test('confirma con la cita literal aunque cambien los espacios', async () => {
    findDocument.mockResolvedValue(stored());
    pages('Plan médico\n sintético vigente');

    await expect(confirm()).resolves.toMatchObject({ confirmationStatus: 'confirmed', confirmationPage: 1 });
    expect(agentMemory.invalidateForPolicy).toHaveBeenCalledWith(ctx, 'policy', transaction);
  });

  test('si desaparece o ya fue confirmado mientras se verificaba, no se reescribe', async () => {
    pages('Plan médico sintético');
    findDocument.mockResolvedValueOnce(stored()).mockResolvedValueOnce(null);
    await expect(confirm()).rejects.toMatchObject({ status: 404 });

    const confirmed = stored({ confirmationStatus: 'confirmed' });
    findDocument.mockResolvedValueOnce(stored()).mockResolvedValueOnce(confirmed);
    await expect(confirm()).rejects.toMatchObject({ code: 'DOCUMENT_ALREADY_CONFIRMED' });
    expect(confirmed.update).not.toHaveBeenCalled();
  });
});
