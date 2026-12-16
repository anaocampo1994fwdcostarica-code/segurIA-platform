// El número leído del PDF se guarda cifrado y con HMAC al confirmar; nunca sustituye uno existente.
const { UniqueConstraintError } = require('sequelize');

jest.mock('../../src/shared/crypto/policy-number-crypto', () => ({
  encryptPolicyNumber: jest.fn(() => ({ encrypted: 'cifrado', hash: 'hmac' })),
  decryptPolicyNumber: jest.fn(),
}));
jest.mock('../../src/database/models', () => ({ Policy: { update: jest.fn() } }));

const { Policy } = require('../../src/database/models');
const { encryptPolicyNumber } = require('../../src/shared/crypto/policy-number-crypto');
const { writtenPolicyNumber } = require('../../src/modules/insurance-intelligence/document-facts');
const policies = require('../../src/modules/insurance-policies/policy.service');

const ctx = { userId: 'u1', role: 'insured' };

beforeEach(() => jest.clearAllMocks());

test('lee el número de la portada sin enmascararlo y devuelve null si no consta', () => {
  const pages = [{ pageNumber: 1, text: 'Número de póliza\tSV-EMP-2026-000184' }];
  expect(writtenPolicyNumber(pages)).toBe('SV-EMP-2026-000184');
  expect(writtenPolicyNumber([{ pageNumber: 1, text: 'Sin datos' }])).toBeNull();
});

test('guarda cifrado solo en la póliza propia que aún no tiene número', async () => {
  Policy.update.mockResolvedValue([1]);
  await expect(policies.setNumberIfMissing(ctx, 'p1', 'SV-1')).resolves.toBe(true);
  expect(encryptPolicyNumber).toHaveBeenCalledWith('SV-1');
  const [values, options] = Policy.update.mock.calls[0];
  expect(values).toEqual({ policyNumberEncrypted: 'cifrado', policyNumberHash: 'hmac' });
  expect(options.where).toMatchObject({ id: 'p1', ownerUserId: 'u1', policyNumberEncrypted: null });
});

test('si otra póliza propia ya tiene ese número, no falla y queda sin él', async () => {
  Policy.update.mockRejectedValue(new UniqueConstraintError({}));
  await expect(policies.setNumberIfMissing(ctx, 'p1', 'SV-1')).resolves.toBe(false);
});

test('la vigencia leída se guarda solo en la póliza propia que no tiene ninguna fecha', async () => {
  Policy.update.mockResolvedValue([1]);
  const validity = { startDate: '2026-01-01', endDate: '2026-12-31' };
  await expect(policies.setValidityIfMissing(ctx, 'p1', validity)).resolves.toBe(true);
  const [values, options] = Policy.update.mock.calls[0];
  expect(values).toEqual(validity);
  expect(options.where).toMatchObject({ id: 'p1', ownerUserId: 'u1', startDate: null, endDate: null });
});

test('si la póliza ya tenía vigencia registrada no se sobrescribe', async () => {
  Policy.update.mockResolvedValue([0]);
  await expect(
    policies.setValidityIfMissing(ctx, 'p1', { startDate: '2026-01-01', endDate: '2026-12-31' }),
  ).resolves.toBe(false);
});
