// Mis reembolsos: cálculos financieros, validación de entrada y transiciones (sin base de datos).
const schema = require('../../src/modules/claims-tracking/claims.schema');
const service = require('../../src/modules/claims-tracking/claims.service');

const policyId = '30000000-0000-4000-8000-000000000001';
const base = {
  policyId,
  careType: 'psychology',
  eventDate: '2026-12-01',
  providerName: 'Clínica sintética',
  amountPaidProvider: '45000',
  amountRequested: '45000',
  currency: 'CRC',
};
const row = (changes) => ({
  status: 'paid',
  amountPaidProvider: '45000.00',
  amountRequested: '45000.00',
  amountApproved: '36000.00',
  amountReceived: '36000.00',
  ...changes,
});

describe('cálculos financieros del reembolso', () => {
  test('₡45 000 pagados con 80 % reconocido: ₡36 000 recibidos, ₡9 000 asumidos y 80 % recuperado', () => {
    expect(service.financials(row())).toMatchObject({
      costOriginal: '45000.00',
      costSource: 'provider',
      approvedPending: '0.00',
      unrecovered: '9000.00',
      unrecoveredIsFinal: true,
      recoveredPercent: 80,
    });
  });

  test('un pago parcial deja saldo aprobado pendiente y no confunde aprobado con recibido', () => {
    const result = service.financials(row({ status: 'partially_paid', amountReceived: '20000.00' }));
    expect(result).toMatchObject({ approvedPending: '16000.00', unrecovered: '25000.00', unrecoveredIsFinal: false });
    expect(result.recoveredPercent).toBe(44.44);
  });

  test('sin monto aprobado el saldo pendiente es nulo y lo recuperado es 0 %', () => {
    const result = service.financials(
      row({ status: 'submitted', amountApproved: null, amountReceived: '0.00', amountPaidProvider: null }),
    );
    expect(result).toMatchObject({ approvedPending: null, recoveredPercent: 0, costSource: 'requested' });
    expect(result.unrecovered).toBe('45000.00');
  });

  test('suma centavos sin errores binarios', () => {
    expect(
      service.financials(row({ amountPaidProvider: '0.30', amountApproved: '0.30', amountReceived: '0.20' })),
    ).toMatchObject({ approvedPending: '0.10', unrecovered: '0.10' });
  });
});

describe('validación de «Nuevo reembolso»', () => {
  test('no exige número de seguimiento ni fecha de presentación', () => {
    const data = schema.parse(schema.createClaim, base);
    expect(data).toMatchObject({ claimType: 'reimbursement', careType: 'psychology', externalReference: '' });
  });

  test('rechaza tipos de atención desconocidos y solicitar más de lo pagado al proveedor', () => {
    expect(schema.parse(schema.createClaim, { ...base, careType: 'estetica' })).toBeNull();
    expect(schema.parse(schema.createClaim, { ...base, amountRequested: '45000.01' })).toBeNull();
    expect(schema.parse(schema.createClaim, { ...base, amountRequested: '36000' })).not.toBeNull();
  });

  test('exige tipo de atención (o título) y moneda válida', () => {
    const { careType, ...withoutType } = base;
    expect(careType).toBe('psychology');
    expect(schema.parse(schema.createClaim, withoutType)).toBeNull();
    expect(schema.parse(schema.createClaim, { ...base, currency: 'EUR' })).toBeNull();
  });
});

describe('estados', () => {
  test('el flujo nuevo conserva los estados históricos y agrega listo para enviar y pago parcial', () => {
    expect(schema.STATUSES).toEqual(expect.arrayContaining(['draft', 'ready_to_send', 'partially_paid', 'paid']));
    expect(service.TRANSITIONS.approved).toEqual(expect.arrayContaining(['partially_paid', 'paid']));
    expect(service.TRANSITIONS.partially_paid).toEqual(['paid', 'closed']);
    expect(service.TRANSITIONS.rejected).toEqual(['closed']);
  });
});
