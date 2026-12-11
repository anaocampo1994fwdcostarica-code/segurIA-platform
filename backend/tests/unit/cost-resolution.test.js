const {
  readCostParameters,
  parseMoney,
  parseValidity,
} = require('../../src/modules/insurance-intelligence/cost-parameters');
const { resolveCost } = require('../../src/modules/insurance-intelligence/cost-resolution');

// Póliza sintética con la misma disposición que la de demostración (tabulador entre celdas).
const pages = [
  {
    pageNumber: 1,
    text: [
      'DOCUMENTO FICTICIO DE DEMOSTRACIÓN - SIN VALIDEZ LEGAL',
      '',
      'Vigencia\tDesde el 1 de enero de 2026 hasta el 31 de diciembre de 2026',
      '',
      'Suma máxima asegurada anual\npor persona\t₡ 40 000 000',
      '',
      'Red de proveedores\tRed Preferente Ejemplo y reembolso fuera de la red',
      '',
      '2. Resumen de condiciones económicas',
      '',
      'Concepto\tRed Preferente\tFuera de la red\n(reembolso)',
      '',
      'Deducible anual por persona\t₡ 150 000\t₡ 250 000',
      '',
      'Coaseguro (porcentaje a cargo del\nasegurado)\t10 %\t30 %',
      '',
      'Tope de coaseguro por evento\t₡ 1 500 000\t₡ 3 000 000',
      '',
      'Copago por consulta de medicina general ₡ 8 000\tNo aplica (se reembolsa con\ncoaseguro)',
    ].join('\n'),
  },
  {
    pageNumber: 2,
    text: 'Coaseguro: porcentaje del gasto cubierto que el asegurado asume después de aplicar el\ndeducible.\n\nUna cirugía genera una factura de ₡ 2 000 000 y el asegurado paga primero el deducible de ₡ 150 000.',
  },
  {
    pageNumber: 3,
    text: [
      '5. Beneficios y coberturas',
      '',
      'Beneficio\tLímite anual por',
      'persona\tCondiciones',
      '',
      'Cirugía ambulatoria\tHasta ₡ 8 000 000\tProcedimientos con menos de 24 horas.',
      '',
      'Consultas de medicina\ngeneral\t12 consultas por año\tCopago de ₡ 8 000 en la Red Preferente.',
      '',
      'Maternidad\tHasta ₡ 3 500 000 por parto\tNo aplica deducible.',
      '',
      'Atención dental\tHasta ₡ 600 000\tSolo por accidente.',
    ].join('\n'),
  },
];

const params = readCostParameters(pages);
const key = (text) => params.services.find((item) => item.name.startsWith(text)).key;
const surgery = { serviceKey: key('Cirugía'), serviceDate: '2026-06-01', modality: 'in', amount: '2000000' };

describe('parámetros de costo leídos de la póliza', () => {
  test('cada condición trae su valor y su página', () => {
    expect(params.demo).toBe(true);
    expect(params.deductible.in).toMatchObject({ status: 'identified', value: 15_000_000, page: 1 });
    expect(params.deductible.out).toMatchObject({ value: 25_000_000 });
    expect(params.coinsurance.in).toMatchObject({ value: 10, page: 1 });
    expect(params.coinsuranceCap.in.value).toBe(150_000_000);
    expect(params.sumInsured.value).toBe(4_000_000_000);
    expect(params.order).toMatchObject({ status: 'identified', value: 'deductible_first', page: 2 });
    expect(params.validity).toEqual({ from: '2026-01-01', to: '2026-12-31' });
  });

  test('la tarifa reconocida no consta y no se supone igual a la factura', () => {
    expect(params.recognizedTariff.status).toBe('not_found');
    expect(params.invoiceBasis).toMatchObject({ status: 'identified', page: 2 });
  });

  test('copago: valor dentro de la red y «no aplica» fuera; sin copago listado para el servicio', () => {
    const general = params.services.find((item) => item.name.startsWith('Consultas'));
    expect(general.copay.in).toMatchObject({ status: 'identified', value: 800_000 });
    expect(general.copay.out.status).toBe('not_applicable');
    expect(params.copayListed).toBe(true);
  });

  test('parseMoney y parseValidity', () => {
    expect(parseMoney('₡ 1 500 000')).toEqual({ currency: 'CRC', cents: 150_000_000 });
    expect(parseMoney('US$ 25 000')).toEqual({ currency: 'USD', cents: 2_500_000 });
    expect(parseMoney('sin monto')).toBeNull();
    expect(parseValidity('Desde el 1 de enero de 2026')).toEqual({ from: '2026-01-01', to: null });
  });
});

describe('resolución y cálculo', () => {
  test('cirugía de ₡ 2 000 000 en la red: ₡ 335 000 a su cargo y ₡ 1 665 000 de la aseguradora', () => {
    const result = resolveCost(params, surgery);
    expect(result.ready).toBe(true);
    expect(result.calculation).toMatchObject({ patientPays: '335000.00', insurerPays: '1665000.00', advance: null });
    expect(result.warnings.join(' ')).toMatch(/monto facturado/);
  });

  test('fuera de la red: adelanto y deducible y coaseguro propios de esa modalidad', () => {
    const result = resolveCost(params, { ...surgery, modality: 'out' });
    expect(result.calculation).toMatchObject({
      advance: '2000000.00',
      patientPays: '775000.00',
      insurerPays: '1225000.00',
    });
  });

  test('deducible pendiente ingresado por la persona; el contractual no se confunde con el pendiente', () => {
    const result = resolveCost(params, { ...surgery, deductiblePending: '0' });
    const deductible = result.conditions.find((item) => item.key === 'deductible');
    expect(deductible).toMatchObject({ userEntered: true, value: 0, contractual: 15_000_000 });
    expect(result.calculation.patientPays).toBe('200000.00');
  });

  test('deducible que no aplica según el servicio', () => {
    const result = resolveCost(params, { ...surgery, serviceKey: key('Maternidad'), amount: '1000000' });
    expect(result.conditions.find((item) => item.key === 'deductible').status).toBe('not_applicable');
    expect(result.calculation.patientPays).toBe('100000.00');
  });

  test('copago fijo del servicio dentro de la red y sin copago fuera de ella', () => {
    const request = { ...surgery, serviceKey: key('Consultas'), amount: '50000' };
    expect(resolveCost(params, request).conditions.find((item) => item.key === 'copay').value).toBe(800_000);
    expect(
      resolveCost(params, { ...request, modality: 'out' }).conditions.find((item) => item.key === 'copay').status,
    ).toBe('not_applicable');
  });

  test('parámetro desconocido: dice qué falta y no calcula; no es cero', () => {
    const empty = readCostParameters([{ pageNumber: 1, text: 'Seguro sin tablas.' }]);
    expect(empty.services).toHaveLength(0);
    const incomplete = {
      ...params,
      deductible: { in: { status: 'not_found', value: null }, out: { status: 'not_found', value: null } },
    };
    const result = resolveCost(incomplete, surgery);
    expect(result.ready).toBe(false);
    expect(result.calculation).toBeNull();
    expect(result.missing.map((item) => item.key)).toContain('deductible');
  });

  test('sin tarifa ni ejemplo en factura exige la tarifa o que la persona acepte usar el costo', () => {
    const noExample = { ...params, invoiceBasis: { status: 'not_found', value: null } };
    const blocked = resolveCost(noExample, surgery);
    expect(blocked.ready).toBe(false);
    expect(blocked.missing[0]).toMatchObject({ key: 'tariff', userCanEnter: { field: 'recognizedTariff' } });
    const withTariff = resolveCost(noExample, { ...surgery, recognizedTariff: '1500000' });
    expect(withTariff.calculation.lines.find((line) => line.key === 'excess').amount).toBe('500000.00');
    const assumed = resolveCost(noExample, { ...surgery, assumeBilledAsRecognized: true });
    expect(assumed.ready).toBe(true);
  });

  test('límite del servicio y fecha fuera de la vigencia generan avisos', () => {
    const result = resolveCost(params, {
      ...surgery,
      serviceKey: key('Atención dental'),
      amount: '1000000',
      serviceDate: '2027-02-01',
    });
    expect(result.calculation.lines.find((line) => line.key === 'over_limit').amount).toBeDefined();
    expect(result.warnings.join(' ')).toMatch(/fuera de la vigencia/);
  });

  test('servicio inexistente', () => {
    expect(resolveCost(params, { ...surgery, serviceKey: 'no-existe' })).toEqual({ error: 'SERVICE_NOT_FOUND' });
  });
});
