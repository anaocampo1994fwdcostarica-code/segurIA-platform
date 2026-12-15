const { calculate } = require('../../src/modules/insurance-intelligence/cost-engine');

const line = (result, key) => result.lines.find((item) => item.key === key)?.amount;

describe('motor de cálculo de Estimar costos', () => {
  test('caso sintético Altura: tarifa reconocida, coaseguro 20 % y reembolso', () => {
    const result = calculate({
      currency: 'CRC',
      amount: '100000',
      modality: 'out',
      recognizedTariff: '70000',
      deductiblePending: '0',
      patientPercent: 20,
    });
    expect(result.advance).toBe('100000.00');
    expect(line(result, 'excess')).toBe('30000.00');
    expect(line(result, 'coinsurance')).toBe('14000.00');
    expect(result.insurerPays).toBe('56000.00');
    expect(result.patientPays).toBe('44000.00');
    expect(line(result, 'deductible')).toBeUndefined();
    expect(line(result, 'copay')).toBeUndefined();
  });

  test('póliza demo Vida Plena: cirugía de ₡ 2 000 000 en la red (deducible y luego 10 %)', () => {
    const result = calculate({
      currency: 'CRC',
      amount: '2000000',
      modality: 'in',
      recognizedTariff: null,
      deductiblePending: '150000',
      patientPercent: 10,
      coinsuranceCap: '1500000',
    });
    expect(line(result, 'deductible')).toBe('150000.00');
    expect(line(result, 'coinsurance')).toBe('185000.00');
    expect(result.patientPays).toBe('335000.00');
    expect(result.insurerPays).toBe('1665000.00');
    expect(result.advance).toBeNull();
  });

  test('fuera de la red: deducible y coaseguro distintos, con adelanto', () => {
    const result = calculate({
      currency: 'CRC',
      amount: '2000000',
      modality: 'out',
      deductiblePending: '250000',
      patientPercent: 30,
    });
    expect(result.patientPays).toBe('775000.00');
    expect(result.insurerPays).toBe('1225000.00');
    expect(result.advance).toBe('2000000.00');
  });

  test('el deducible no excede el gasto y el copago no se suma dos veces', () => {
    const small = calculate({
      currency: 'CRC',
      amount: '100000',
      modality: 'in',
      deductiblePending: '150000',
      patientPercent: 10,
    });
    expect(small.patientPays).toBe('100000.00');
    expect(small.insurerPays).toBe('0.00');
    const copay = calculate({
      currency: 'CRC',
      amount: '50000',
      modality: 'in',
      deductiblePending: '0',
      patientPercent: 0,
      copay: '8000',
    });
    expect(copay.patientPays).toBe('8000.00');
    expect(copay.insurerPays).toBe('42000.00');
  });

  test('copago fijo con coaseguro: el total siempre suma el costo', () => {
    const result = calculate({
      currency: 'CRC',
      amount: '60000',
      modality: 'in',
      deductiblePending: '10000',
      patientPercent: 10,
      copay: '5000',
    });
    const parts = result.lines.reduce((sum, item) => sum + Number(item.amount), 0);
    expect(parts.toFixed(2)).toBe(result.patientPays);
    expect(Number(result.patientPays) + Number(result.insurerPays)).toBe(60000);
  });

  test('tope del coaseguro por evento, límite del servicio y suma máxima', () => {
    const capped = calculate({
      currency: 'CRC',
      amount: '20000000',
      modality: 'in',
      deductiblePending: '0',
      patientPercent: 10,
      coinsuranceCap: '1500000',
    });
    expect(line(capped, 'coinsurance')).toBe('1500000.00');
    const limited = calculate({
      currency: 'CRC',
      amount: '1000000',
      modality: 'in',
      deductiblePending: '0',
      patientPercent: 0,
      serviceLimit: '600000',
    });
    expect(line(limited, 'over_limit')).toBe('400000.00');
    expect(limited.insurerPays).toBe('600000.00');
    const insured = calculate({
      currency: 'CRC',
      amount: '1000000',
      modality: 'in',
      deductiblePending: '0',
      patientPercent: 0,
      insuredLimit: '300000',
    });
    expect(insured.insurerPays).toBe('300000.00');
  });

  test('el orden de aplicación de la póliza cambia el resultado y se respeta', () => {
    const base = {
      currency: 'CRC',
      amount: '1000000',
      modality: 'in',
      deductiblePending: '100000',
      patientPercent: 20,
    };
    expect(calculate(base).patientPays).toBe('280000.00');
    expect(calculate({ ...base, order: 'coinsurance_first' }).patientPays).toBe('300000.00');
    expect(() => calculate({ ...base, order: 'otro' })).toThrow();
  });

  test('USD y CRC no se mezclan: la moneda se conserva', () => {
    expect(
      calculate({ currency: 'USD', amount: '500.50', modality: 'in', deductiblePending: '0', patientPercent: 10 })
        .currency,
    ).toBe('USD');
  });
});
