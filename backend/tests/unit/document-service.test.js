jest.mock('../../src/database/models', () => ({
  sequelize: { transaction: jest.fn((callback) => callback({ LOCK: { UPDATE: 'UPDATE' } })) },
  Document: { findAll: jest.fn(), findOne: jest.fn(), create: jest.fn() },
  DocumentProcessingJob: { create: jest.fn() },
}));
jest.mock('../../src/modules/document-management/document-storage.service', () => ({
  validatePdfUpload: jest.fn(),
  inspectPdf: jest.fn(),
  put: jest.fn(),
  read: jest.fn(),
  remove: jest.fn(),
}));
jest.mock('../../src/modules/organizations/organization.service', () => ({
  getActiveOrganization: jest.fn(),
}));

const { Document, DocumentProcessingJob } = require('../../src/database/models');
const storage = require('../../src/modules/document-management/document-storage.service');
const organizations = require('../../src/modules/organizations/organization.service');
const { buildAccessContext } = require('../../src/shared/access/access-context');
const service = require('../../src/modules/document-management/document.service');

const userId = '123e4567-e89b-42d3-a456-426614174000';
const orgId = '123e4567-e89b-42d3-a456-426614174002';
const otherOrgId = '123e4567-e89b-42d3-a456-426614174003';
const sessionId = '123e4567-e89b-42d3-a456-426614174004';
const file = { buffer: Buffer.from('%PDF-1.7 synthetic'), size: 18, mimetype: 'application/pdf' };
const prepared = {
  key: '123e4567-e89b-42d3-a456-426614174005.pdf',
  size: 18,
  sha256: 'a'.repeat(64),
  pdf: { pageCount: 1, characterCount: 20, status: 'succeeded' },
};
const ctx = (role = 'insured', id = userId, organizationId = null) =>
  buildAccessContext({ userId: id, sessionId, role, organizationId });

beforeEach(() => {
  jest.clearAllMocks();
  storage.validatePdfUpload.mockReturnValue({ size: prepared.size, sha256: prepared.sha256 });
  storage.inspectPdf.mockResolvedValue(prepared.pdf);
  storage.put.mockResolvedValue(prepared.key);
  storage.remove.mockResolvedValue();
  storage.read.mockResolvedValue(file.buffer);
  organizations.getActiveOrganization.mockResolvedValue({ id: orgId, isActive: true });
  Document.findAll.mockResolvedValue([]);
  Document.findOne.mockResolvedValue(null);
  Document.create.mockImplementation(async (data) => ({
    id: '123e4567-e89b-42d3-a456-426614174006',
    createdAt: new Date('2026-12-07T00:00:00Z'),
    ...data,
  }));
  DocumentProcessingJob.create.mockResolvedValue({});
});

describe('document service', () => {
  test('lists owner documents and serializes processing metadata', async () => {
    Document.findAll.mockResolvedValue([
      {
        id: 'document-1',
        classification: 'personal_private',
        category: 'personal_private',
        originalFilename: 'personal_private.pdf',
        mimeType: 'application/pdf',
        sizeBytes: '18',
        sha256: prepared.sha256,
        status: 'ready',
        processingJob: { status: 'succeeded' },
        createdAt: 'now',
      },
    ]);
    await expect(service.list(ctx())).resolves.toMatchObject([
      { id: 'document-1', sizeBytes: 18, processingStatus: 'succeeded' },
    ]);
    expect(Document.findAll).toHaveBeenCalledWith(
      expect.objectContaining({ where: { ownerUserId: userId }, limit: 200 }),
    );
  });

  test('manager scope is limited to its organization and unsupported roles fail closed', async () => {
    await service.list(ctx('insurer_manager', userId, orgId));
    expect(Document.findAll).toHaveBeenCalledWith(expect.objectContaining({ where: { organizationId: orgId } }));
    await expect(service.list(ctx('platform_admin'))).rejects.toMatchObject({ status: 404, code: 'NOT_FOUND' });
  });

  test('uploads a private PDF with derived owner and processing job', async () => {
    const result = await service.upload(ctx(), { category: 'personal_private', file });
    expect(result).toMatchObject({ classification: 'personal_private', sizeBytes: 18, processingStatus: null });
    expect(Document.create).toHaveBeenCalledWith(
      expect.objectContaining({ ownerUserId: userId, organizationId: null, category: 'personal_private' }),
      expect.any(Object),
    );
    expect(DocumentProcessingJob.create).toHaveBeenCalledWith(
      expect.objectContaining({ status: 'succeeded', documentId: '123e4567-e89b-42d3-a456-426614174006' }),
      expect.any(Object),
    );
  });

  test('creates an individual policy document and processing record', async () => {
    const result = await service.createPolicyDocument(ctx(), 'medical', prepared, {});
    expect(result).toMatchObject({ classification: 'individual_policy', ownerUserId: userId, category: 'medical' });
    expect(DocumentProcessingJob.create).toHaveBeenCalledWith(
      expect.objectContaining({ documentId: result.id, jobType: 'text_extraction', status: 'succeeded' }),
      expect.any(Object),
    );
  });

  test('rejects a duplicate policy PDF for the same insured', async () => {
    Document.findOne.mockResolvedValueOnce({ id: 'already-associated' });
    await expect(service.createPolicyDocument(ctx(), 'medical', prepared, {})).rejects.toMatchObject({
      status: 409,
      code: 'DUPLICATE_POLICY_DOCUMENT',
      detalles: { documentId: 'already-associated' },
    });
    expect(Document.create).not.toHaveBeenCalled();
  });

  test('stores institutional documents only for an active organization', async () => {
    const result = await service.upload(ctx('insurer_manager', userId, orgId), { category: 'institutional', file });
    expect(result.classification).toBe('institutional_document');
    expect(Document.create).toHaveBeenCalledWith(
      expect.objectContaining({ organizationId: orgId, ownerUserId: null, uploadedByUserId: userId }),
      expect.any(Object),
    );
    organizations.getActiveOrganization.mockResolvedValueOnce(null);
    storage.remove.mockRejectedValueOnce(new Error('synthetic cleanup failure'));
    await expect(
      service.upload(ctx('insurer_manager', userId, otherOrgId), { category: 'institutional', file }),
    ).rejects.toMatchObject({ status: 404 });
    expect(storage.remove).toHaveBeenCalledTimes(1);
  });

  test.each([
    [ctx(), { category: 'medical', file }, 404],
    [ctx('insurer_manager', userId, null), { category: 'institutional', file }, 404],
    [ctx(), { category: 'personal_private', file: null }, 400],
  ])('rejects invalid category, missing organization, or missing file', async (access, input, status) => {
    await expect(service.upload(access, input)).rejects.toMatchObject({ status });
  });

  test('prepares a PDF using validation, extraction and private storage', async () => {
    await expect(service.preparePdf(file)).resolves.toMatchObject({ key: prepared.key, pdf: prepared.pdf });
    expect(storage.validatePdfUpload).toHaveBeenCalledWith(file);
    expect(storage.inspectPdf).toHaveBeenCalledWith(file);
    expect(storage.put).toHaveBeenCalledWith(file);
  });

  test('reads only an owner policy document and detects a changed file hash', async () => {
    await expect(service.readOwnPolicyDocument(ctx('platform_admin'), 'doc')).rejects.toMatchObject({ status: 404 });
    await expect(service.readOwnPolicyDocument(ctx(), 'doc')).rejects.toMatchObject({ status: 404 });
    Document.findOne.mockResolvedValueOnce({
      id: 'doc',
      classification: 'individual_policy',
      ownerUserId: userId,
      organizationId: null,
      storageKey: prepared.key,
      originalFilename: 'policy.pdf',
      sha256: require('node:crypto').createHash('sha256').update(file.buffer).digest('hex'),
    });
    await expect(service.readOwnPolicyDocument(ctx(), 'doc')).resolves.toMatchObject({ filename: 'policy.pdf' });
    expect(Document.findOne).toHaveBeenLastCalledWith(
      expect.objectContaining({ where: { id: 'doc', ownerUserId: userId, classification: 'individual_policy' } }),
    );
    Document.findOne.mockResolvedValueOnce({
      id: 'doc',
      classification: 'individual_policy',
      ownerUserId: userId,
      organizationId: null,
      storageKey: prepared.key,
      originalFilename: 'policy.pdf',
      sha256: 'b'.repeat(64),
    });
    await expect(service.readOwnPolicyDocument(ctx(), 'doc')).rejects.toMatchObject({
      code: 'DOCUMENT_INTEGRITY_ERROR',
    });
  });

  test('reads institutional content only when AccessContext permits it', async () => {
    const row = {
      id: 'doc',
      classification: 'institutional_document',
      organizationId: orgId,
      storageKey: prepared.key,
      originalFilename: 'institutional.pdf',
      sha256: require('node:crypto').createHash('sha256').update(file.buffer).digest('hex'),
    };
    Document.findOne.mockResolvedValue(row);
    await expect(
      service.readInstitutionalDocument(ctx('insurer_manager', userId, orgId), 'doc'),
    ).resolves.toMatchObject({ filename: 'institutional.pdf' });
    await expect(
      service.readInstitutionalDocument(ctx('insurer_manager', userId, otherOrgId), 'doc'),
    ).rejects.toMatchObject({ status: 404 });
    await expect(service.readInstitutionalDocument(ctx('insured'), 'doc')).rejects.toMatchObject({ status: 404 });
    await expect(service.readInstitutionalDocument(ctx('insured'), 'doc', { published: true })).resolves.toMatchObject({
      filename: 'institutional.pdf',
    });
    await expect(service.readInstitutionalDocument(ctx('platform_admin'), 'doc')).rejects.toMatchObject({
      status: 404,
    });
  });

  test('downloads scope records and validates stored hashes', async () => {
    const row = {
      id: 'doc',
      classification: 'personal_private',
      ownerUserId: userId,
      organizationId: null,
      storageKey: prepared.key,
      originalFilename: 'private.pdf',
      sha256: require('node:crypto').createHash('sha256').update(file.buffer).digest('hex'),
    };
    Document.findOne.mockResolvedValueOnce(row);
    await expect(service.download(ctx(), 'doc')).resolves.toMatchObject({ filename: 'private.pdf' });
    expect(Document.findOne).toHaveBeenCalledWith(
      expect.objectContaining({ where: { id: 'doc', ownerUserId: userId } }),
    );
    Document.findOne.mockResolvedValueOnce(null);
    await expect(service.download(ctx(), 'other')).rejects.toMatchObject({ status: 404 });
    await expect(service.download(ctx('insurer_manager', userId, orgId), 'doc')).rejects.toMatchObject({ status: 404 });
  });
});
