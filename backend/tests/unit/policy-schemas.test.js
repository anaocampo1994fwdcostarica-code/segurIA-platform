const { parseCreate, parseVersion } = require('../../src/modules/insurance-policies/policy.schema');
const { parseCreateProduct, parseEffectiveFrom } = require('../../src/modules/insurance-policies/product.schema');

const uuid = '123e4567-e89b-42d3-a456-426614174000';
const validPolicy = { policyType: 'medical', policyNumber: 'SYNTHETIC-0001' };

describe('policy schemas', () => {
  test('accepts a complete policy and rejects invalid dates, pairings and extra fields', () => {
    expect(parseCreate({ ...validPolicy, startDate: '2026-01-01', endDate: '2027-01-01' }).success).toBe(true);
    expect(parseCreate({ ...validPolicy, startDate: '2026-02-30' }).success).toBe(false);
    expect(parseCreate({ ...validPolicy, startDate: '2027-01-01', endDate: '2026-01-01' }).success).toBe(false);
    expect(parseCreate({ ...validPolicy, insurerOrganizationId: uuid }).success).toBe(false);
    expect(parseCreate({ ...validPolicy, insuranceProductId: uuid }).success).toBe(false);
    expect(
      parseCreate({ ...validPolicy, insurerOrganizationId: uuid, insuranceProductId: uuid, extra: true }).success,
    ).toBe(false);
  });

  test('validates policy number length, currency, premium and version date', () => {
    expect(
      parseCreate({ ...validPolicy, policyNumber: '  SYNTHETIC-0002  ', premiumAmount: '0', currency: 'CRC' }),
    ).toMatchObject({ success: true, data: { policyNumber: 'SYNTHETIC-0002' } });
    expect(parseCreate({ ...validPolicy, policyNumber: 'x' }).success).toBe(false);
    expect(parseCreate({ ...validPolicy, premiumAmount: '-1' }).success).toBe(false);
    expect(parseCreate({ ...validPolicy, currency: 'EUR' }).success).toBe(false);
    expect(parseVersion({ effectiveFrom: '2026-01-15' })).toBe('2026-01-15');
    expect(parseVersion({ effectiveFrom: '2026-13-40' })).toBeNull();
    expect(parseVersion({ effectiveFrom: 'tomorrow' })).toBeNull();
  });
});

describe('product schemas', () => {
  test('normalizes product code and rejects unsupported type or extra fields', () => {
    expect(parseCreateProduct({ policyType: 'auto', name: 'Synthetic auto', productCode: ' auto-01 ' })).toEqual({
      policyType: 'auto',
      name: 'Synthetic auto',
      productCode: 'AUTO-01',
    });
    expect(parseCreateProduct({ policyType: 'unknown', name: 'Test', productCode: 'X' })).toBeNull();
    expect(parseCreateProduct({ policyType: 'life', name: 'Test', productCode: 'X', ownerUserId: uuid })).toBeNull();
    expect(parseCreateProduct({ policyType: 'home', name: 'T', productCode: 'X' })).toBeNull();
  });

  test('checks effective date format and calendar validity', () => {
    expect(parseEffectiveFrom('2026-02-28')).toBe('2026-02-28');
    expect(parseEffectiveFrom('2026-02-30')).toBeNull();
    expect(parseEffectiveFrom('2026/02/28')).toBeNull();
    expect(parseEffectiveFrom('')).toBeNull();
  });
});

test.each(['deductible', 'copay'])(
  'el registro manual de cláusulas admite %s, igual que PolicyReader',
  (clauseType) => {
    const { contractClause } = require('../../src/modules/insurance-policies/policy.schema');
    const input = {
      sourceContractDocumentId: '123e4567-e89b-42d3-a456-426614174000',
      clauseKey: 'parametro_de_costo',
      clauseType,
      title: 'Parámetro de costo',
      sourcePage: 1,
      sourceQuote: 'Texto sintético del parámetro',
    };

    expect(contractClause.safeParse(input).success).toBe(true);
    expect(contractClause.safeParse({ ...input, clauseType: 'inventado' }).success).toBe(false);
  },
);
