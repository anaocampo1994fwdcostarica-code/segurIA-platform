// Reglas del servicio del expediente sin base de datos: manifiesto, orden, idempotencia y limpieza.
jest.mock('../../src/database/models', () => ({
  sequelize: { transaction: jest.fn((work) => work({ LOCK: { UPDATE: 'UPDATE' } })) },
  ClaimRequirement: {},
  ClaimReceipt: {},
  ClaimTracking: { findOne: jest.fn() },
  ClaimTrackingDocument: { findAll: jest.fn(), findOne: jest.fn(), create: jest.fn(), update: jest.fn() },
  ClaimTrackingStep: { create: jest.fn() },
  ClaimExpedientVersion: { findOne: jest.fn(), findAll: jest.fn(), max: jest.fn(), create: jest.fn() },
}));
jest.mock('../../src/modules/insurance-policies/policy.service', () => ({ getOwnPolicyReference: jest.fn() }));
jest.mock('../../src/modules/insurance-policies/clause.service', () => ({}));
jest.mock('../../src/modules/document-management/document.service', () => ({
  getOwnDocumentMetadata: jest.fn(),
  prepareClaimFiles: jest.fn(),
  storeClaimFiles: jest.fn(),
  createClaimDocuments: jest.fn(),
  createGeneratedPdf: jest.fn(),
  removePreparedFile: jest.fn(),
}));
jest.mock('../../src/modules/catalogs/catalog.service', () => ({ assertUsableItem: jest.fn(), labelsFor: jest.fn() }));
jest.mock('../../src/modules/organizations/organization.service', () => ({ getOrganization: jest.fn() }));
jest.mock('../../src/modules/insurance-intelligence/agent-outbox.service', () => ({}));
jest.mock('../../src/modules/claims-tracking/expedient-pdf.service', () => ({ compose: jest.fn() }));

const models = require('../../src/database/models');
const policies = require('../../src/modules/insurance-policies/policy.service');
const documents = require('../../src/modules/document-management/document.service');
const catalogs = require('../../src/modules/catalogs/catalog.service');
const organizations = require('../../src/modules/organizations/organization.service');
const expedientPdf = require('../../src/modules/claims-tracking/expedient-pdf.service');
const service = require('../../src/modules/claims-tracking/claims.service');

const ctx = { role: 'insured', userId: 'titular' };
const rows = [
  { documentId: 'doc-pdf', position: 0, includedInExpedient: true, documentTypeItemId: 'tipo' },
  { documentId: 'doc-img', position: 1, includedInExpedient: true, documentTypeItemId: null },
];
const metadata = [
  { id: 'doc-pdf', mimeType: 'application/pdf', pageCount: 2, filename: 'a.pdf', sizeBytes: 10, sha256: 'a' },
  { id: 'doc-img', mimeType: 'image/png', pageCount: 1, filename: 'b.png', sizeBytes: 5, sha256: 'b' },
];
const page = (sourcePage, position, included = true) => ({ sourcePage, position, included, rotation: 0 });
const manifest = () => ({
  schemaVersion: 1,
  documents: [
    { documentId: 'doc-img', position: 1, pages: [page(1, 0)] },
    { documentId: 'doc-pdf', position: 0, pages: [page(2, 1), page(1, 0, false)] },
  ],
});

beforeEach(() => {
  models.ClaimTracking.findOne.mockResolvedValue({ id: 'tramite', policyId: 'poliza', status: 'draft' });
  models.ClaimTrackingDocument.findAll.mockResolvedValue(rows);
  models.ClaimExpedientVersion.findAll.mockResolvedValue([]);
  models.ClaimExpedientVersion.findOne.mockResolvedValue(null);
  models.ClaimExpedientVersion.max.mockResolvedValue(null);
  documents.getOwnDocumentMetadata.mockImplementation(async (_ctx, ids) =>
    metadata.filter((item) => ids.includes(item.id)),
  );
  documents.removePreparedFile.mockResolvedValue();
  policies.getOwnPolicyReference.mockResolvedValue({ id: 'poliza', insurerOrganizationId: null });
  catalogs.labelsFor.mockResolvedValue(new Map([['tipo', { id: 'tipo', label: 'Factura' }]]));
  expedientPdf.compose.mockResolvedValue({ buffer: Buffer.from('%PDF-sintetico'), pageCount: 2 });
});

test('lista documentos y versiones, con aseguradora declarada sin verificar', async () => {
  policies.getOwnPolicyReference.mockResolvedValue({ insurerOrganizationId: 'org' });
  organizations.getOrganization.mockResolvedValue({ name: 'Aseguradora sintética' });
  models.ClaimExpedientVersion.findAll.mockResolvedValue([
    { id: 'v1', documentId: 'doc-pdf', versionNumber: 1, sha256: 'a', manifest: { pageCount: 2 } },
  ]);
  const expedient = await service.listExpedient(ctx, 'tramite');
  expect(expedient.insurer).toEqual({ name: 'Aseguradora sintética', verification: 'not_verified' });
  expect(expedient.documents.map((item) => item.documentType?.label ?? null)).toEqual(['Factura', null]);
  expect(expedient.versions).toEqual([expect.objectContaining({ versionNumber: 1, filename: 'a.pdf', pageCount: 2 })]);
});

test('un trámite ajeno responde 404 en todas las operaciones', async () => {
  models.ClaimTracking.findOne.mockResolvedValue(null);
  for (const call of [
    () => service.listExpedient(ctx, 'x'),
    () => service.updateExpedientDocument(ctx, 'x', 'doc-pdf', { position: 1 }),
    () => service.reorderExpedientDocuments(ctx, 'x', ['doc-pdf']),
    () => service.updateExpedientDocument(ctx, 'x', 'doc-pdf', { documentTypeItemId: 'tipo' }),
  ])
    await expect(call()).rejects.toMatchObject({ status: 404 });
});

test('normaliza el manifiesto por posición y cuenta solo las páginas incluidas', async () => {
  const result = await service.prepareExpedient(ctx, 'tramite', manifest());
  expect(result.normalized.documents.map((item) => item.documentId)).toEqual(['doc-pdf', 'doc-img']);
  expect(result.normalized.documents[0].pages.map((item) => item.sourcePage)).toEqual([1, 2]);
  expect(result.normalized.pageCount).toBe(2);
});

test.each([
  ['faltan documentos', (m) => m.documents.pop(), 'INVALID_EXPEDIENT_MANIFEST'],
  ['hay un documento repetido', (m) => (m.documents[0] = m.documents[1]), 'NOT_FOUND'],
  ['hay un documento ajeno', (m) => (m.documents[0].documentId = 'ajeno'), 'NOT_FOUND'],
  ['faltan páginas', (m) => m.documents[1].pages.pop(), 'INVALID_EXPEDIENT_MANIFEST'],
  ['hay una página inexistente', (m) => (m.documents[1].pages[0].sourcePage = 9), 'INVALID_EXPEDIENT_MANIFEST'],
  ['se repite una posición', (m) => (m.documents[1].pages[0].position = 0), 'INVALID_EXPEDIENT_MANIFEST'],
  [
    'no queda ninguna página',
    (m) => m.documents.forEach((d) => d.pages.forEach((p) => (p.included = false))),
    'EMPTY_EXPEDIENT',
  ],
])('rechaza el manifiesto si %s', async (_name, alter, code) => {
  const value = manifest();
  alter(value);
  await expect(service.prepareExpedient(ctx, 'tramite', value)).rejects.toMatchObject({ code });
  expect(expedientPdf.compose).not.toHaveBeenCalled();
});

test('comprueba la categoría antes de guardar archivos y de abrir la transacción', async () => {
  documents.prepareClaimFiles.mockResolvedValue([{}]);
  catalogs.assertUsableItem.mockRejectedValue(Object.assign(new Error('no'), { code: 'INVALID_CATALOG_ITEM' }));
  await expect(service.uploadExpedientFiles(ctx, 'tramite', [{}], ['mala'])).rejects.toMatchObject({
    code: 'INVALID_CATALOG_ITEM',
  });
  expect(documents.storeClaimFiles).not.toHaveBeenCalled();
  expect(models.sequelize.transaction).not.toHaveBeenCalled();
});

test('retira los archivos guardados si falla el registro', async () => {
  documents.prepareClaimFiles.mockResolvedValue([{}]);
  documents.storeClaimFiles.mockResolvedValue([{ key: 'clave' }]);
  documents.createClaimDocuments.mockRejectedValue(new Error('fallo'));
  catalogs.assertUsableItem.mockResolvedValue({});
  await expect(service.uploadExpedientFiles(ctx, 'tramite', [{}], ['tipo'])).rejects.toThrow('fallo');
  expect(documents.removePreparedFile).toHaveBeenCalledWith('clave');
});

test('agrega los originales al final del orden actual', async () => {
  documents.prepareClaimFiles.mockResolvedValue([{}]);
  documents.storeClaimFiles.mockResolvedValue([{ key: 'clave' }]);
  documents.createClaimDocuments.mockResolvedValue([{ id: 'nuevo' }]);
  catalogs.assertUsableItem.mockResolvedValue({});
  await service.uploadExpedientFiles(ctx, 'tramite', [{}], ['tipo']);
  expect(models.ClaimTrackingDocument.create).toHaveBeenCalledWith(
    expect.objectContaining({ documentId: 'nuevo', position: 2, documentTypeItemId: 'tipo' }),
    expect.anything(),
  );
  await expect(service.uploadExpedientFiles(ctx, 'tramite', [{}], [])).rejects.toMatchObject({
    code: 'INVALID_DOCUMENT_TYPES',
  });
});

test('actualiza un documento del trámite y reordena solo con la lista completa', async () => {
  const update = jest.fn();
  models.ClaimTrackingDocument.findOne.mockResolvedValueOnce({ update });
  await service.updateExpedientDocument(ctx, 'tramite', 'doc-pdf', { includedInExpedient: false });
  expect(update).toHaveBeenCalledWith({ includedInExpedient: false }, expect.anything());
  models.ClaimTrackingDocument.findOne.mockResolvedValueOnce(null);
  await expect(service.updateExpedientDocument(ctx, 'tramite', 'otro', { position: 1 })).rejects.toMatchObject({
    status: 404,
  });
  await service.reorderExpedientDocuments(ctx, 'tramite', ['doc-img', 'doc-pdf']);
  expect(models.ClaimTrackingDocument.update).toHaveBeenCalledTimes(2);
  await expect(service.reorderExpedientDocuments(ctx, 'tramite', ['doc-img'])).rejects.toMatchObject({ status: 404 });
});

test('genera la versión siguiente y no repite una clave ya usada', async () => {
  documents.createGeneratedPdf.mockResolvedValue({ key: 'pdf', document: { id: 'doc-v', sha256: 'c' } });
  models.ClaimExpedientVersion.max.mockResolvedValue(3);
  await service.generateExpedient(ctx, 'tramite', 'clave', manifest());
  expect(models.ClaimExpedientVersion.create).toHaveBeenCalledWith(
    expect.objectContaining({ versionNumber: 4, generationKey: 'clave', sha256: 'c' }),
    expect.anything(),
  );
  models.ClaimExpedientVersion.findOne.mockResolvedValue({ id: 'ya' });
  models.ClaimExpedientVersion.create.mockClear();
  await service.generateExpedient(ctx, 'tramite', 'clave', manifest());
  expect(models.ClaimExpedientVersion.create).not.toHaveBeenCalled();
});

test('aborta si los documentos cambian mientras se compone, y limpia el PDF si falla el registro', async () => {
  models.ClaimTrackingDocument.findAll.mockResolvedValueOnce(rows).mockResolvedValueOnce([rows[0]]);
  await expect(service.generateExpedient(ctx, 'tramite', 'a', manifest())).rejects.toMatchObject({
    code: 'EXPEDIENT_CHANGED',
  });
  documents.createGeneratedPdf.mockResolvedValue({ key: 'pdf', document: { id: 'doc-v', sha256: 'c' } });
  models.ClaimExpedientVersion.create.mockRejectedValueOnce(new Error('fallo'));
  await expect(service.generateExpedient(ctx, 'tramite', 'b', manifest())).rejects.toThrow('fallo');
  expect(documents.removePreparedFile).toHaveBeenCalledWith('pdf');
});
