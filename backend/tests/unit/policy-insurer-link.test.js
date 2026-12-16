// Vínculo explícito de una póliza con una aseguradora: consentimiento, validación y auditoría.
const { UniqueConstraintError } = require('sequelize');

const mockRecord = jest.fn();
jest.mock('../../src/modules/platform-administration/audit.service', () => ({ record: (...a) => mockRecord(...a) }));
jest.mock('../../src/modules/organizations/organization.service', () => ({ getActiveOrganization: jest.fn() }));
jest.mock('../../src/database/models', () => ({
  sequelize: { transaction: jest.fn(async (work) => work({ id: 'tx', LOCK: { UPDATE: 'UPDATE' } })) },
  Policy: { findOne: jest.fn() },
  InsuranceProduct: { findOne: jest.fn() },
}));

const models = require('../../src/database/models');
const organizations = require('../../src/modules/organizations/organization.service');
const policies = require('../../src/modules/insurance-policies/policy.service');
const { policyInsurerLink } = require('../../src/modules/insurance-policies/policy.schema');

const ctx = { userId: 'u1', role: 'insured' };
const ORG = '11111111-1111-4111-8111-111111111111';
const PRODUCT = '22222222-2222-4222-8222-222222222222';
const POLICY = '33333333-3333-4333-8333-333333333333';
const row = (extra = {}) => ({
  id: POLICY,
  policyType: 'medical',
  insurerOrganizationId: null,
  update: jest.fn(),
  ...extra,
});

beforeEach(() => {
  jest.clearAllMocks();
  organizations.getActiveOrganization.mockResolvedValue({ id: ORG });
  models.InsuranceProduct.findOne.mockResolvedValue({ id: PRODUCT });
});

describe('esquema del consentimiento', () => {
  const valid = { insurerOrganizationId: ORG, insuranceProductId: PRODUCT, consent: true };
  test('exige consentimiento literal y rechaza campos extra', () => {
    expect(policyInsurerLink.safeParse(valid).success).toBe(true);
    expect(policyInsurerLink.safeParse({ ...valid, consent: false }).success).toBe(false);
    expect(policyInsurerLink.safeParse({ ...valid, consent: undefined }).success).toBe(false);
    expect(policyInsurerLink.safeParse({ ...valid, ownerUserId: 'x' }).success).toBe(false);
    expect(policyInsurerLink.safeParse({ ...valid, insuranceProductId: 'no-uuid' }).success).toBe(false);
  });
});

describe('linkInsurer', () => {
  const input = { insurerOrganizationId: ORG, insuranceProductId: PRODUCT };

  test('vincula la póliza propia y audita sin datos personales', async () => {
    const policy = row();
    models.Policy.findOne.mockResolvedValue(policy);
    await policies.linkInsurer(ctx, POLICY, input);
    expect(policy.update).toHaveBeenCalledWith(
      { insurerOrganizationId: ORG, insuranceProductId: PRODUCT },
      expect.anything(),
    );
    expect(mockRecord).toHaveBeenCalledWith(
      { action: 'policy.insurer_linked', resourceType: 'policy', resourceId: POLICY, organizationId: ORG },
      { transaction: expect.objectContaining({ id: 'tx' }) },
    );
    expect(JSON.stringify(mockRecord.mock.calls)).not.toMatch(/u1|policyNumber/);
  });

  test('una póliza ajena o inexistente responde 404 y no audita', async () => {
    models.Policy.findOne.mockResolvedValue(null);
    await expect(policies.linkInsurer(ctx, POLICY, input)).rejects.toMatchObject({ status: 404 });
    expect(mockRecord).not.toHaveBeenCalled();
  });

  test('aseguradora inactiva o producto de otro ramo responde 400 y no modifica', async () => {
    const policy = row();
    models.Policy.findOne.mockResolvedValue(policy);
    models.InsuranceProduct.findOne.mockResolvedValue(null);
    await expect(policies.linkInsurer(ctx, POLICY, input)).rejects.toMatchObject({
      status: 400,
      code: 'INVALID_INSURANCE_PRODUCT',
    });
    expect(policy.update).not.toHaveBeenCalled();
    expect(mockRecord).not.toHaveBeenCalled();
  });

  test('un gestor no puede vincular pólizas de asegurados', async () => {
    await expect(policies.linkInsurer({ userId: 'm', role: 'insurer_manager' }, POLICY, input)).rejects.toMatchObject({
      status: 404,
    });
  });

  test('si otra póliza propia ya usa ese número con esa aseguradora responde 409', async () => {
    const policy = row({ update: jest.fn().mockRejectedValue(new UniqueConstraintError({})) });
    models.Policy.findOne.mockResolvedValue(policy);
    await expect(policies.linkInsurer(ctx, POLICY, input)).rejects.toMatchObject({ status: 409 });
  });
});

describe('cambio de aseguradora', () => {
  const OTHER = '44444444-4444-4444-8444-444444444444';
  test('cambiar de aseguradora audita la revocación de la anterior y el nuevo vínculo', async () => {
    models.Policy.findOne.mockResolvedValue(row({ insurerOrganizationId: OTHER, insuranceProductId: 'p-old' }));
    await policies.linkInsurer(ctx, POLICY, { insurerOrganizationId: ORG, insuranceProductId: PRODUCT });
    expect(mockRecord.mock.calls.map(([event]) => [event.action, event.organizationId])).toEqual([
      ['policy.insurer_unlinked', OTHER],
      ['policy.insurer_linked', ORG],
    ]);
  });

  test('repetir el mismo vínculo no modifica ni audita', async () => {
    const policy = row({ insurerOrganizationId: ORG, insuranceProductId: PRODUCT });
    models.Policy.findOne.mockResolvedValue(policy);
    await policies.linkInsurer(ctx, POLICY, { insurerOrganizationId: ORG, insuranceProductId: PRODUCT });
    expect(policy.update).not.toHaveBeenCalled();
    expect(mockRecord).not.toHaveBeenCalled();
  });

  test('bloquea la fila de la póliza al leerla', async () => {
    models.Policy.findOne.mockResolvedValue(row());
    await policies.linkInsurer(ctx, POLICY, { insurerOrganizationId: ORG, insuranceProductId: PRODUCT });
    expect(models.Policy.findOne).toHaveBeenCalledWith(expect.objectContaining({ lock: 'UPDATE' }));
  });
});

describe('unlinkInsurer', () => {
  test('si otra póliza propia sin vínculo ya tiene ese número responde 409', async () => {
    const policy = row({
      insurerOrganizationId: ORG,
      update: jest.fn().mockRejectedValue(new UniqueConstraintError({})),
    });
    models.Policy.findOne.mockResolvedValue(policy);
    await expect(policies.unlinkInsurer(ctx, POLICY)).rejects.toMatchObject({ status: 409 });
  });

  test('desvincula, audita con la aseguradora anterior y es idempotente', async () => {
    const policy = row({ insurerOrganizationId: ORG });
    models.Policy.findOne.mockResolvedValue(policy);
    await policies.unlinkInsurer(ctx, POLICY);
    expect(policy.update).toHaveBeenCalledWith(
      { insurerOrganizationId: null, insuranceProductId: null },
      expect.anything(),
    );
    expect(mockRecord).toHaveBeenCalledWith(
      { action: 'policy.insurer_unlinked', resourceType: 'policy', resourceId: POLICY, organizationId: ORG },
      { transaction: expect.objectContaining({ id: 'tx' }) },
    );
    mockRecord.mockClear();
    models.Policy.findOne.mockResolvedValue(row());
    await policies.unlinkInsurer(ctx, POLICY);
    expect(mockRecord).not.toHaveBeenCalled();
  });

  test('una póliza ajena responde 404', async () => {
    models.Policy.findOne.mockResolvedValue(null);
    await expect(policies.unlinkInsurer(ctx, POLICY)).rejects.toMatchObject({ status: 404 });
  });
});
