// El inicio suma al gasto médico de «Mis reembolsos» el gasto médico propio de «Mis finanzas»:
// por moneda (nunca se mezclan CRC y USD), sin inventar meses y sin cifras negativas ni redondeos.
const { addPersonalMedical } = require('../../src/modules/dashboard/medical-spend');

const claimRow = (overrides = {}) => ({
  currency: 'CRC',
  count: 1,
  openCount: 0,
  providerPaid: '45000.00',
  requestedOnly: '0.00',
  medicalSpend: '45000.00',
  received: '0.00',
  assumed: '0.00',
  approvedPending: '0.00',
  approvedTotal: '0.00',
  approvedWithoutAmount: 0,
  withoutProviderAmount: 0,
  ...overrides,
});
const month = (overrides = {}) => ({
  month: '2026-12',
  currency: 'CRC',
  count: 1,
  providerPaid: '45000.00',
  requestedOnly: '0.00',
  withoutProviderAmount: 0,
  outOfPocket: '0.00',
  ...overrides,
});

describe('addPersonalMedical', () => {
  test('sin gasto propio devuelve el mismo resumen, sin copiarlo', () => {
    const finance = { claimSpend: [claimRow()], claimSpendMonthly: [month()] };
    expect(addPersonalMedical(finance, [])).toBe(finance);
    expect(addPersonalMedical(finance, undefined)).toBe(finance);
  });

  test('suma el gasto propio al de los trámites de la misma moneda y mes', () => {
    const finance = { claimSpend: [claimRow()], claimSpendMonthly: [month()] };
    const result = addPersonalMedical(finance, [{ month: '2026-12', currency: 'CRC', total: '65000.00' }]);
    expect(result.claimSpend).toHaveLength(1);
    expect(result.claimSpend[0]).toMatchObject({ providerPaid: '110000.00', medicalSpend: '110000.00' });
    expect(result.claimSpendMonthly).toEqual([month({ providerPaid: '110000.00', outOfPocket: '65000.00' })]);
    // No toca lo que no es gasto médico ni los pendientes de pago.
    expect(result.claimSpend[0]).toMatchObject({ approvedPending: '0.00', received: '0.00', count: 1 });
    expect(finance.claimSpend[0].providerPaid).toBe('45000.00');
  });

  test('sin trámites crea la fila de la moneda y del mes con lo demás en cero', () => {
    const result = addPersonalMedical({ claimSpend: [], claimSpendMonthly: [] }, [
      { month: '2026-11', currency: 'USD', total: '120.50' },
      { month: '2026-12', currency: 'USD', total: '30.00' },
    ]);
    expect(result.claimSpend).toEqual([
      expect.objectContaining({
        currency: 'USD',
        providerPaid: '150.50',
        count: 0,
        approvedPending: '0.00',
        withoutProviderAmount: 0,
      }),
    ]);
    expect(result.claimSpendMonthly.map((row) => [row.month, row.providerPaid, row.outOfPocket])).toEqual([
      ['2026-11', '120.50', '120.50'],
      ['2026-12', '30.00', '30.00'],
    ]);
  });

  test('las monedas se mantienen separadas y el resultado sale ordenado', () => {
    const result = addPersonalMedical(
      {
        claimSpend: [claimRow({ currency: 'USD', providerPaid: '10.00', medicalSpend: '10.00' })],
        claimSpendMonthly: [],
      },
      [
        { month: '2026-12', currency: 'CRC', total: '5000.00' },
        { month: '2026-12', currency: 'USD', total: '2.25' },
      ],
    );
    expect(result.claimSpend.map((row) => [row.currency, row.providerPaid])).toEqual([
      ['CRC', '5000.00'],
      ['USD', '12.25'],
    ]);
  });

  test('si el gasto de bolsillo del mes es desconocido (null) sigue siendo desconocido', () => {
    const result = addPersonalMedical({ claimSpend: [claimRow()], claimSpendMonthly: [month({ outOfPocket: null })] }, [
      { month: '2026-12', currency: 'CRC', total: '1000.00' },
    ]);
    expect(result.claimSpendMonthly[0]).toMatchObject({ providerPaid: '46000.00', outOfPocket: null });
  });

  test('suma exacta en unidades menores, sin errores de coma flotante', () => {
    const result = addPersonalMedical(
      { claimSpend: [claimRow({ providerPaid: '0.10', medicalSpend: '0.10' })], claimSpendMonthly: [] },
      [{ month: '2026-12', currency: 'CRC', total: '0.20' }],
    );
    expect(result.claimSpend[0].providerPaid).toBe('0.30');
  });

  test('tolera un resumen parcial sin listas', () => {
    const result = addPersonalMedical({ currencies: [] }, [{ month: '2026-12', currency: 'CRC', total: '1.00' }]);
    expect(result.claimSpend[0].providerPaid).toBe('1.00');
    expect(result.currencies).toEqual([]);
  });
});
