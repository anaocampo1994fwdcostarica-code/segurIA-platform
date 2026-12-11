const claims = require('../../src/modules/claims-tracking/claims.schema');
const finance = require('../../src/modules/insurance-finance/finance.schema');
const calculations = require('../../src/modules/insurance-finance/finance.service');
const claimsService = require('../../src/modules/claims-tracking/claims.service');
const models = require('../../src/database/models');

const policyId = '30000000-0000-4000-8000-000000000001';
const ctx = {
  userId: '30000000-0000-4000-8000-000000000002',
  sessionId: '30000000-0000-4000-8000-000000000002',
  role: 'insured',
  organizationId: null,
};
const baseClaim = {
  policyId,
  claimType: 'reimbursement',
  title: 'Consulta médica sintética',
  eventDate: '2026-12-01',
  amountRequested: '1500000.10',
  currency: 'CRC',
};

describe('validación de seguimiento personal y movimientos financieros', () => {
  test('acepta únicamente datos de dominio permitidos y no acepta propietario ni rol del cliente', () => {
    expect(claims.parse(claims.createClaim, baseClaim)).toMatchObject(baseClaim);
    expect(claims.parse(claims.createClaim, { ...baseClaim, ownerUserId: policyId })).toMatchObject(baseClaim);
    expect(claims.parse(claims.createClaim, { ...baseClaim, amountRequested: '0.001' })).toBeNull();
    expect(claims.parse(claims.createClaim, { ...baseClaim, amountRequested: '10000000000.00' })).toBeNull();
    expect(claims.parse(claims.createClaim, { ...baseClaim, eventDate: '2026-02-30' })).toBeNull();
    expect(claims.parse(claims.createClaim, { ...baseClaim, currency: 'EUR' })).toBeNull();
  });

  test('filtra por fechas y rechaza rangos invertidos o identificadores inválidos', () => {
    expect(claims.parse(claims.listFilter, { from: '2026-01-01', to: '2026-12-31' })).toEqual({
      from: '2026-01-01',
      to: '2026-12-31',
    });
    expect(claims.parse(claims.listFilter, { from: '2026-12-31', to: '2026-01-01' })).toBeNull();
    expect(claims.parse(claims.listFilter, { policyId: 'no-uuid' })).toBeNull();
  });

  test('movimientos deben ser positivos, de una categoría permitida y con relaciones coherentes', () => {
    const expense = {
      policyId,
      claimTrackingId: null,
      expenseType: 'premium',
      description: 'Prima sintética pagada',
      amount: '100.01',
      currency: 'CRC',
      incurredOn: '2026-12-01',
    };
    expect(finance.parse(finance.createExpense, expense)).toMatchObject(expense);
    expect(finance.parse(finance.createExpense, { ...expense, expenseType: 'reimbursement' })).toBeNull();
    expect(finance.parse(finance.createExpense, { ...expense, amount: '0' })).toBeNull();
    expect(finance.parse(finance.createExpense, { ...expense, claimTrackingId: policyId, policyId: null })).toBeNull();
  });

  test('las operaciones monetarias trabajan con centavos BigInt sin errores binarios', () => {
    expect(calculations.toMinor('9999999999.99')).toBe(999999999999n);
    expect(calculations.fromMinor(calculations.toMinor('0.10') + calculations.toMinor('0.20'))).toBe('0.30');
  });

  test('transiciones quedan limitadas al flujo de seguimiento externo', () => {
    expect(claimsService.TRANSITIONS.draft).toEqual(['ready_to_send', 'submitted', 'closed']);
    expect(claimsService.TRANSITIONS.paid).toEqual(['closed']);
    expect(claimsService.TRANSITIONS.closed).toEqual([]);
  });

  test('resumen agrupa gastos y abonos por separado para cada moneda', async () => {
    const expenseRows = [
      { currency: 'CRC', expenseType: 'premium', total: '100.10' },
      { currency: 'CRC', expenseType: 'copay', total: '20.20' },
      { currency: 'USD', expenseType: 'other', total: '3.00' },
    ];
    const monthlyRows = [
      { month: '2026-12', currency: 'CRC', category: 'premium', total: '100.10' },
      { month: '2026-12', currency: 'CRC', category: 'copay', total: '20.20' },
    ];
    jest.spyOn(models.PersonalExpense, 'findAll').mockResolvedValue(expenseRows);
    jest.spyOn(models.sequelize, 'query').mockResolvedValue(monthlyRows);
    jest
      .spyOn(claimsService, 'aggregateReceipts')
      .mockResolvedValueOnce([{ currency: 'CRC', total: '25.00' }])
      .mockResolvedValueOnce([{ month: '2026-12', currency: 'CRC', total: '25.00' }]);
    jest.spyOn(claimsService, 'aggregateClaimSpend').mockResolvedValue([]);

    const result = await calculations.summary(ctx, { from: '2026-12-01', to: '2026-12-31' });
    expect(result.currencies).toEqual([
      expect.objectContaining({
        currency: 'CRC',
        expenses: '120.30',
        premiums: '100.10',
        copay: '20.20',
        reimbursementsReceived: '25.00',
        totalOutflow: '120.30',
      }),
      expect.objectContaining({
        currency: 'USD',
        expenses: '3.00',
        other: '3.00',
        reimbursementsReceived: '0.00',
      }),
    ]);
    expect(result.monthly).toEqual([
      expect.objectContaining({
        month: '2026-12',
        currency: 'CRC',
        expenses: '120.30',
        reimbursementsReceived: '25.00',
      }),
    ]);
  });

  test('filtro por categoría excluye abonos y conserva un resumen vacío', async () => {
    jest.spyOn(models.PersonalExpense, 'findAll').mockResolvedValue([]);
    jest.spyOn(models.sequelize, 'query').mockResolvedValue([]);
    jest.spyOn(claimsService, 'aggregateClaimSpend').mockResolvedValue([]);
    const receiptQuery = jest.spyOn(claimsService, 'aggregateReceipts');
    const result = await calculations.summary(ctx, { expenseType: 'copay', currency: 'CRC' });
    expect(result.currencies).toEqual([]);
    expect(result.monthly).toEqual([]);
    expect(receiptQuery).not.toHaveBeenCalled();
  });

  test('lista seguimientos propios con estados de plazo e historial serializados', async () => {
    jest.spyOn(models.ClaimRequirementEvidence, 'findAll').mockResolvedValue([]);
    const date = (days) => new Date(Date.now() + days * 86_400_000).toISOString().slice(0, 10);
    const base = {
      id: 'claim-1',
      policyId,
      insuranceType: 'medical',
      claimType: 'reimbursement',
      title: 'Caso sintético',
      description: null,
      status: 'submitted',
      eventDate: date(-2),
      submittedAt: null,
      amountRequested: '100.00',
      amountApproved: null,
      amountReceived: '0.00',
      currency: 'CRC',
      externalReference: null,
      requirements: [
        {
          id: 'requirement-1',
          sourceClauseId: null,
          title: 'Factura',
          description: 'Factura sintética',
          isFulfilled: false,
          fulfilledAt: null,
        },
      ],
      documents: [
        {
          id: 'document-1',
          category: 'personal_private',
          originalFilename: 'factura.pdf',
          sizeBytes: '1024',
          sha256: 'synthetic-hash',
          createdAt: new Date(),
        },
      ],
      receipts: [],
      history: [],
      createdAt: new Date(),
      updatedAt: new Date(),
    };
    const find = jest.spyOn(models.ClaimTracking, 'findAll').mockResolvedValue([
      { ...base, nextDeadline: null },
      { ...base, id: 'overdue', nextDeadline: date(-2) },
      { ...base, id: 'upcoming', nextDeadline: date(5) },
      { ...base, id: 'scheduled', nextDeadline: date(10), requirements: null, documents: null },
    ]);
    const result = await claimsService.list(ctx, {
      status: 'submitted',
      claimType: 'reimbursement',
      policyId,
      currency: 'CRC',
      from: date(-30),
      to: date(30),
      q: 'caso_%',
    });
    expect(result.map((item) => item.deadlineStatus)).toEqual(['none', 'overdue', 'upcoming', 'scheduled']);
    expect(result[0].requirements[0]).toMatchObject({ fulfilled: false });
    expect(result[0].documents[0]).toMatchObject({ filename: 'factura.pdf', sizeBytes: 1024 });
    expect(find.mock.calls[0][0].where.status).toBe('submitted');
    find.mockResolvedValueOnce([]);
    await expect(claimsService.list(ctx)).resolves.toEqual([]);
  });

  test('encuentra el seguimiento abierto más reciente de la póliza propia', async () => {
    const find = jest.spyOn(models.ClaimTracking, 'findOne').mockResolvedValueOnce({ id: 'claim-1' });
    await expect(claimsService.findLatestForPolicy(ctx, policyId)).resolves.toBe('claim-1');
    find.mockResolvedValueOnce(null);
    await expect(claimsService.findLatestForPolicy(ctx, policyId)).resolves.toBeNull();
  });
});
