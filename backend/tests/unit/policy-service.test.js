jest.mock('../../src/database/models', () => {
  const documentAssociation = { target: { associations: { processingJob: { name: 'processingJob' } } } };
  const policyAssociation = { name: 'policy' };
  const productAssociation = { name: 'product' };
  return {
    sequelize: { transaction: jest.fn((callback) => callback({ LOCK: { UPDATE: 'UPDATE' } })) },
    InsuranceProduct: {
      associations: { termsVersions: { name: 'termsVersions' } },
      findAll: jest.fn(),
      findOne: jest.fn(),
      create: jest.fn(),
    },
    Policy: {
      associations: { versions: { name: 'versions' } },
      findAll: jest.fn(),
      findOne: jest.fn(),
      create: jest.fn(),
    },
    PolicyVersion: {
      associations: { document: documentAssociation, policy: policyAssociation },
      findAll: jest.fn(),
      findOne: jest.fn(),
      create: jest.fn(),
      update: jest.fn(),
    },
    PolicyContractDocument: {
      associations: { document: { name: 'document' } },
      findAll: jest.fn(),
      findOne: jest.fn(),
      create: jest.fn(),
      update: jest.fn(),
    },
    ProductTermsVersion: {
      associations: { document: documentAssociation, product: productAssociation },
      findAll: jest.fn(),
      findOne: jest.fn(),
      create: jest.fn(),
      update: jest.fn(),
    },
  };
});
jest.mock('../../src/modules/document-management/document.service', () => ({
  preparePdf: jest.fn(),
  createPolicyDocument: jest.fn(),
  createInstitutionalDocument: jest.fn(),
  readOwnPolicyDocument: jest.fn(),
  readInstitutionalDocument: jest.fn(),
  removePreparedFile: jest.fn(),
}));
jest.mock('../../src/modules/insurance-intelligence/agent-outbox.service', () => ({ recordEvent: jest.fn() }));
jest.mock('../../src/modules/organizations/organization.service', () => ({
  getActiveOrganization: jest.fn(),
  getOrganization: jest.fn(),
}));

const { UniqueConstraintError } = require('sequelize');
const AppError = require('../../src/shared/errors/AppError');
const {
  InsuranceProduct,
  Policy,
  PolicyVersion,
  PolicyContractDocument,
  ProductTermsVersion,
} = require('../../src/database/models');
const documents = require('../../src/modules/document-management/document.service');
const organizations = require('../../src/modules/organizations/organization.service');
const service = require('../../src/modules/insurance-policies/policy.service');

const ownerId = '123e4567-e89b-42d3-a456-426614174000';
const organizationId = '123e4567-e89b-42d3-a456-426614174001';
const productId = '123e4567-e89b-42d3-a456-426614174002';
const policyId = '123e4567-e89b-42d3-a456-426614174003';
const versionId = '123e4567-e89b-42d3-a456-426614174004';
const ctx = (role = 'insured', org = null) => ({ userId: ownerId, role, organizationId: org });
const document = {
  id: '123e4567-e89b-42d3-a456-426614174005',
  category: 'medical',
  originalFilename: 'medical-poliza.pdf',
  sizeBytes: '120',
  sha256: 'a'.repeat(64),
  createdAt: '2026-12-07T00:00:00.000Z',
};
const policyRow = {
  id: policyId,
  ownerUserId: ownerId,
  insurerOrganizationId: null,
  insuranceProductId: null,
  policyType: 'medical',
  policyNumberEncrypted: 'encrypted',
  startDate: '2026-01-01',
  endDate: null,
  renewalDate: null,
  premiumAmount: null,
  currency: null,
  paymentFrequency: null,
  notes: null,
  createdAt: '2026-12-07T00:00:00.000Z',
  versions: [],
};
const prepared = {
  key: 'prepared-key.pdf',
  size: 120,
  sha256: document.sha256,
  pdf: { status: 'succeeded', pageCount: 1, characterCount: 10 },
};

beforeEach(() => {
  jest.clearAllMocks();
  documents.preparePdf.mockResolvedValue(prepared);
  documents.createPolicyDocument.mockResolvedValue(document);
  documents.createInstitutionalDocument.mockResolvedValue(document);
  documents.readOwnPolicyDocument.mockResolvedValue({ buffer: Buffer.from('synthetic'), filename: 'policy.pdf' });
  documents.readInstitutionalDocument.mockResolvedValue({ buffer: Buffer.from('synthetic'), filename: 'terms.pdf' });
  documents.removePreparedFile.mockResolvedValue();
  organizations.getActiveOrganization.mockResolvedValue({ id: organizationId });
  organizations.getOrganization.mockResolvedValue({ id: organizationId, name: 'Aseguradora sintética' });
  Policy.findAll.mockResolvedValue([]);
  Policy.findOne.mockResolvedValue(policyRow);
  Policy.create.mockResolvedValue({ id: policyId });
  PolicyVersion.findAll.mockResolvedValue([]);
  PolicyVersion.findOne.mockResolvedValue({ id: versionId, policyId, document: { id: document.id } });
  PolicyVersion.create.mockResolvedValue({ id: versionId, versionNumber: 1, status: 'pending_review' });
  PolicyVersion.update.mockResolvedValue([1]);
  PolicyContractDocument.findAll.mockResolvedValue([]);
  PolicyContractDocument.create.mockResolvedValue({ id: 'contract-document-synthetic' });
  PolicyContractDocument.update.mockResolvedValue([1]);
  InsuranceProduct.findAll.mockResolvedValue([]);
  InsuranceProduct.findOne.mockResolvedValue({ id: productId });
  InsuranceProduct.create.mockImplementation(async (data) => ({ id: productId, ...data }));
  ProductTermsVersion.findAll.mockResolvedValue([]);
  ProductTermsVersion.findOne.mockResolvedValue(null);
  ProductTermsVersion.create.mockResolvedValue({ id: versionId, versionNumber: 1, status: 'draft' });
  ProductTermsVersion.update.mockResolvedValue([1]);
});

describe('policy service', () => {
  test('lists owner policies with masked number, organization and version fallback', async () => {
    Policy.findAll.mockResolvedValue([
      {
        ...policyRow,
        policyNumberEncrypted: require('../../src/shared/crypto/policy-number-crypto').encryptPolicyNumber('SYNTH-1234')
          .encrypted,
      },
      {
        ...policyRow,
        id: 'policy-with-version',
        insurerOrganizationId: organizationId,
        policyNumberEncrypted: require('../../src/shared/crypto/policy-number-crypto').encryptPolicyNumber('SYNTH-5678')
          .encrypted,
        versions: [{ id: versionId, versionNumber: 2, effectiveFrom: '2026-01-01', status: 'active', document }],
      },
    ]);
    const rows = await service.list(ctx());
    expect(rows[0]).toMatchObject({
      status: 'pending_review',
      currentVersion: null,
      policyNumberMasked: expect.stringContaining('1234'),
    });
    expect(rows[1]).toMatchObject({
      insurerName: 'Aseguradora sintética',
      status: 'active',
      currentVersion: { versionNumber: 2, document: { sizeBytes: 120 } },
    });
    expect(Policy.findAll).toHaveBeenCalledWith(expect.objectContaining({ where: { ownerUserId: ownerId } }));
  });

  test('gets private policy details and returns not found for another owner/missing row', async () => {
    Policy.findOne.mockResolvedValueOnce(null);
    await expect(service.get(ctx(), policyId)).rejects.toMatchObject({ status: 404 });
    const encrypted = require('../../src/shared/crypto/policy-number-crypto').encryptPolicyNumber(
      'SYNTH-4321',
    ).encrypted;
    Policy.findOne.mockResolvedValueOnce({
      ...policyRow,
      policyNumberEncrypted: encrypted,
      versions: [
        {
          id: versionId,
          versionNumber: 1,
          effectiveFrom: '2026-01-01',
          status: 'pending_review',
          document,
        },
      ],
    });
    await expect(service.get(ctx(), policyId)).resolves.toMatchObject({
      policyNumber: 'SYNTH-4321',
      insurerOrganizationId: null,
      versions: [{ versionNumber: 1 }],
    });
  });

  test('rejects malformed policy creation and creates a synthetic policy transactionally', async () => {
    await expect(service.create(ctx(), {}, {})).rejects.toMatchObject({ code: 'INVALID_POLICY' });
    await expect(
      service.create(ctx(), { policyType: 'medical', policyNumber: 'SYNTH-123' }, null),
    ).rejects.toMatchObject({ code: 'INVALID_POLICY' });
    await expect(
      service.create(ctx(), { policyType: 'medical', policyNumber: 'SYNTH-123' }, { buffer: Buffer.from('pdf') }),
    ).resolves.toMatchObject({ id: policyId, versionId, status: 'pending_review', document: { sizeBytes: 120 } });
    expect(Policy.create).toHaveBeenCalledWith(
      expect.objectContaining({
        ownerUserId: ownerId,
        insurerOrganizationId: null,
        insuranceProductId: null,
        policyType: 'medical',
      }),
      expect.any(Object),
    );
    expect(PolicyVersion.create).toHaveBeenCalledWith(
      expect.objectContaining({
        policyId,
        versionNumber: 1,
        status: 'pending_review',
      }),
      expect.any(Object),
    );
    await expect(
      service.create(ctx(), { policyType: 'medical' }, { buffer: Buffer.from('pdf') }),
    ).resolves.toMatchObject({ id: policyId, versionId, status: 'pending_review' });
    expect(Policy.create).toHaveBeenLastCalledWith(
      expect.objectContaining({ policyNumberEncrypted: null, policyNumberHash: null }),
      expect.any(Object),
    );
    expect(PolicyVersion.create).toHaveBeenLastCalledWith(
      expect.objectContaining({ effectiveFrom: null }),
      expect.any(Object),
    );
  });

  test('returns the existing owned policy and version for a duplicate PDF', async () => {
    documents.createPolicyDocument.mockRejectedValueOnce(
      new AppError(409, 'DUPLICATE_POLICY_DOCUMENT', 'Duplicado', {
        documentId: document.id,
      }),
    );
    PolicyVersion.findOne.mockResolvedValueOnce({ id: versionId, policyId });
    await expect(
      service.create(ctx(), { policyType: 'medical' }, { buffer: Buffer.from('pdf') }),
    ).rejects.toMatchObject({
      status: 409,
      code: 'DUPLICATE_POLICY_DOCUMENT',
      detalles: { policyId, versionId },
    });
  });

  test('validates insurer organization/product and removes the staged PDF after transaction failure', async () => {
    organizations.getActiveOrganization.mockResolvedValueOnce(null);
    await expect(
      service.create(
        ctx(),
        {
          policyType: 'medical',
          policyNumber: 'SYNTH-123',
          insurerOrganizationId: organizationId,
          insuranceProductId: productId,
        },
        { buffer: Buffer.from('pdf') },
      ),
    ).rejects.toMatchObject({ code: 'INVALID_INSURANCE_PRODUCT' });
    expect(documents.removePreparedFile).toHaveBeenCalledWith(prepared.key);
    organizations.getActiveOrganization.mockResolvedValue({ id: organizationId });
    InsuranceProduct.findOne.mockResolvedValueOnce(null);
    await expect(
      service.create(
        ctx(),
        {
          policyType: 'medical',
          policyNumber: 'SYNTH-123',
          insurerOrganizationId: organizationId,
          insuranceProductId: productId,
        },
        { buffer: Buffer.from('pdf') },
      ),
    ).rejects.toMatchObject({ code: 'INVALID_INSURANCE_PRODUCT' });
    Policy.create.mockRejectedValueOnce(new Error('synthetic database failure'));
    documents.removePreparedFile.mockRejectedValueOnce(new Error('synthetic cleanup failure'));
    await expect(
      service.create(ctx(), { policyType: 'medical', policyNumber: 'SYNTH-124' }, { buffer: Buffer.from('pdf') }),
    ).rejects.toThrow('synthetic database failure');
    expect(documents.removePreparedFile).toHaveBeenCalledTimes(3);
  });

  test('adds sequential versions and rejects missing fields or policies', async () => {
    await expect(service.addVersion(ctx(), policyId, '', {})).rejects.toMatchObject({ code: 'INVALID_POLICY_VERSION' });
    PolicyVersion.findAll.mockResolvedValue([{ versionNumber: 1 }, { versionNumber: 3 }]);
    await expect(
      service.addVersion(ctx(), policyId, '2027-01-01', { buffer: Buffer.from('pdf') }),
    ).resolves.toMatchObject({ id: versionId, versionNumber: 1, status: 'pending_review' });
    expect(PolicyVersion.create).toHaveBeenCalledWith(
      expect.objectContaining({ versionNumber: 4 }),
      expect.any(Object),
    );
    Policy.findOne.mockResolvedValueOnce(null);
    documents.removePreparedFile.mockRejectedValueOnce(new Error('synthetic cleanup failure'));
    await expect(
      service.addVersion(ctx(), policyId, '2027-01-01', { buffer: Buffer.from('pdf') }),
    ).rejects.toMatchObject({ status: 404 });
    expect(documents.removePreparedFile).toHaveBeenCalled();
  });

  test('confirms only pending versions with successful PDF extraction', async () => {
    const version = {
      id: versionId,
      versionNumber: 1,
      status: 'pending_review',
      document: { processingJob: { status: 'succeeded' } },
      update: jest.fn(async (data) => Object.assign(version, data)),
    };
    PolicyVersion.findOne.mockResolvedValue(version);
    await expect(service.confirmVersion(ctx(), policyId, versionId)).resolves.toMatchObject({ status: 'active' });
    expect(PolicyVersion.update).toHaveBeenCalledWith({ status: 'superseded' }, expect.any(Object));
    version.status = 'active';
    await expect(service.confirmVersion(ctx(), policyId, versionId)).rejects.toMatchObject({
      code: 'INVALID_VERSION_TRANSITION',
    });
    version.status = 'pending_review';
    version.document.processingJob.status = 'needs_review';
    await expect(service.confirmVersion(ctx(), policyId, versionId)).rejects.toMatchObject({
      code: 'DOCUMENT_NEEDS_REVIEW',
    });
    Policy.findOne.mockResolvedValueOnce(null);
    await expect(service.confirmVersion(ctx(), policyId, versionId)).rejects.toMatchObject({ status: 404 });
  });

  test('reads only versions attached to an owner policy', async () => {
    PolicyVersion.findOne.mockResolvedValueOnce(null);
    await expect(service.readVersionDocument(ctx(), policyId, versionId)).rejects.toMatchObject({ status: 404 });
    PolicyVersion.findOne.mockResolvedValueOnce({ document: { id: document.id } });
    await expect(service.readVersionDocument(ctx(), policyId, versionId)).resolves.toMatchObject({
      filename: 'policy.pdf',
    });
    await expect(
      service.readVersionDocument(ctx('insurer_manager', organizationId), policyId, versionId),
    ).rejects.toMatchObject({ status: 404 });
  });
});

describe('insurance product service', () => {
  const manager = ctx('insurer_manager', organizationId);
  const product = {
    id: productId,
    organizationId,
    policyType: 'auto',
    name: 'Auto sintético',
    productCode: 'AUTO-1',
    isActive: true,
    termsVersions: [],
  };

  test('lists only public active catalog items for insured and own organization for manager', async () => {
    InsuranceProduct.findAll.mockResolvedValue([
      {
        ...product,
        termsVersions: [{ id: versionId, versionNumber: 1, effectiveFrom: '2026-01-01', status: 'active', document }],
      },
    ]);
    await expect(service.listProducts(ctx())).resolves.toMatchObject([
      { name: 'Auto sintético', organizationName: 'Aseguradora sintética' },
    ]);
    expect(InsuranceProduct.findAll).toHaveBeenLastCalledWith(expect.objectContaining({ where: { isActive: true } }));
    await service.listProducts(manager);
    expect(InsuranceProduct.findAll).toHaveBeenLastCalledWith(expect.objectContaining({ where: { organizationId } }));
    await expect(service.listProducts(ctx('platform_admin'))).rejects.toMatchObject({ status: 404 });
  });

  test('creates products only for an active manager organization and handles duplicate code', async () => {
    await expect(
      service.createProduct(ctx(), { policyType: 'auto', name: 'Test', productCode: 'A' }),
    ).rejects.toMatchObject({ status: 404 });
    await expect(service.createProduct(manager, {})).rejects.toMatchObject({ code: 'INVALID_INSURANCE_PRODUCT' });
    organizations.getActiveOrganization.mockResolvedValueOnce(null);
    await expect(
      service.createProduct(manager, { policyType: 'auto', name: 'Auto', productCode: 'A-1' }),
    ).rejects.toMatchObject({ status: 404 });
    await expect(
      service.createProduct(manager, { policyType: 'auto', name: 'Auto', productCode: 'A-1' }),
    ).resolves.toMatchObject({ id: productId, organizationId, productCode: 'A-1' });
    InsuranceProduct.create.mockRejectedValueOnce(new UniqueConstraintError({ message: 'duplicate' }));
    await expect(
      service.createProduct(manager, { policyType: 'auto', name: 'Auto', productCode: 'A-1' }),
    ).rejects.toMatchObject({ code: 'PRODUCT_CODE_EXISTS', status: 409 });
    InsuranceProduct.create.mockRejectedValueOnce(new Error('database error'));
    await expect(
      service.createProduct(manager, { policyType: 'auto', name: 'Auto', productCode: 'A-1' }),
    ).rejects.toThrow('database error');
  });

  test('adds product terms as immutable drafts and cleans staged files on transaction failure', async () => {
    await expect(service.addProductTerms(ctx(), productId, '2026-01-01', {})).rejects.toMatchObject({ status: 404 });
    await expect(service.addProductTerms(manager, productId, '', {})).rejects.toMatchObject({
      code: 'INVALID_PRODUCT_TERMS',
    });
    ProductTermsVersion.findAll.mockResolvedValueOnce([{ versionNumber: 2 }]);
    await expect(
      service.addProductTerms(manager, productId, '2026-01-01', { buffer: Buffer.from('pdf') }),
    ).resolves.toMatchObject({ status: 'draft', needsReview: false, document: { sizeBytes: 120 } });
    InsuranceProduct.findOne.mockResolvedValueOnce(null);
    documents.removePreparedFile.mockRejectedValueOnce(new Error('synthetic cleanup failure'));
    await expect(
      service.addProductTerms(manager, productId, '2026-01-01', { buffer: Buffer.from('pdf') }),
    ).rejects.toMatchObject({ status: 404 });
    expect(documents.removePreparedFile).toHaveBeenCalled();
  });

  test('publishes only extracted draft conditions, superseding the prior active version', async () => {
    const version = {
      id: versionId,
      versionNumber: 1,
      status: 'draft',
      document: { processingJob: { status: 'succeeded' } },
      update: jest.fn(async (data) => Object.assign(version, data)),
    };
    InsuranceProduct.findOne.mockResolvedValue(product);
    ProductTermsVersion.findOne.mockResolvedValue(version);
    await expect(service.publishProductTerms(manager, productId, versionId)).resolves.toMatchObject({
      status: 'active',
    });
    expect(ProductTermsVersion.update).toHaveBeenCalledWith({ status: 'superseded' }, expect.any(Object));
    version.status = 'active';
    await expect(service.publishProductTerms(manager, productId, versionId)).rejects.toMatchObject({
      code: 'INVALID_TERMS_TRANSITION',
    });
    version.status = 'draft';
    version.document.processingJob.status = 'needs_review';
    await expect(service.publishProductTerms(manager, productId, versionId)).rejects.toMatchObject({
      code: 'DOCUMENT_NEEDS_REVIEW',
    });
    await expect(service.publishProductTerms(ctx(), productId, versionId)).rejects.toMatchObject({ status: 404 });
  });

  test('reads only organization-scoped manager terms or published active insured terms', async () => {
    const terms = { id: versionId, status: 'active', product: { isActive: true }, document: { id: document.id } };
    ProductTermsVersion.findOne.mockResolvedValue(terms);
    await expect(service.readProductTerms(manager, productId, versionId)).resolves.toMatchObject({
      filename: 'terms.pdf',
    });
    expect(documents.readInstitutionalDocument).toHaveBeenLastCalledWith(manager, document.id, { published: true });
    await expect(service.readProductTerms(ctx(), productId, versionId)).resolves.toMatchObject({
      filename: 'terms.pdf',
    });
    ProductTermsVersion.findOne.mockResolvedValueOnce(null);
    await expect(service.readProductTerms(ctx('platform_admin'), productId, versionId)).rejects.toMatchObject({
      status: 404,
    });
    await expect(service.readProductTerms(manager, productId, versionId)).rejects.toMatchObject({ status: 404 });
  });
});
