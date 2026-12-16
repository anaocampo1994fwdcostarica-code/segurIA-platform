// FinancialInsights: sin nombres internos hacia el modelo ni desde él.
const {
  CANONICAL_SOURCE,
  cleanStoredInsight,
  forModel,
  hasUnknownTechnicalName,
  sanitize,
} = require('../../src/modules/insurance-intelligence/finance-labels');

const summary = {
  currencies: [
    {
      currency: 'CRC',
      expenses: '100.00',
      premiums: '40.00',
      deductible: '0.00',
      copay: '10.00',
      outOfPocket: '50.00',
      other: '0.00',
      reimbursementsReceived: '30.00',
      totalOutflow: '100.00',
    },
  ],
  monthly: [
    {
      month: '2026-12',
      currency: 'CRC',
      expenses: '100.00',
      reimbursementsReceived: '30.00',
      categories: { premium: '40.00', out_of_pocket: '50.00', copay: '10.00' },
    },
  ],
};
const INTERNAL =
  /totalOutflow|premiums|outOfPocket|reimbursementsReceived|out_of_pocket|"expenses"|"premium"|"copay"|"deductible"|"other"|"currency"|"month"|categories|currencies|monthly/;

describe('lo que recibe el modelo', () => {
  const shown = forModel(summary);
  const text = JSON.stringify(shown);

  test('ninguna clave ni categoría interna viaja al modelo', () => {
    expect(text).not.toMatch(INTERNAL);
    expect(Object.keys(shown)).toEqual(['por_moneda', 'por_mes']);
  });

  test('las cifras son las mismas, con rótulos en español', () => {
    expect(shown.por_moneda[0]).toEqual({
      moneda: 'CRC',
      'gastos registrados': '100.00',
      primas: '40.00',
      deducible: '0.00',
      copagos: '10.00',
      'gasto de bolsillo': '50.00',
      'otros gastos': '0.00',
      'reembolsos recibidos': '30.00',
      'salida total de dinero': '100.00',
    });
    expect(shown.por_mes[0]).toEqual({
      mes: '2026-12',
      moneda: 'CRC',
      'gastos registrados': '100.00',
      'reembolsos recibidos': '30.00',
      'por categoría': { primas: '40.00', 'gasto de bolsillo': '50.00', copagos: '10.00' },
    });
  });

  test('la fuente de una observación se normaliza al valor que guarda y muestra la interfaz', () => {
    expect(CANONICAL_SOURCE.por_moneda).toBe('currencies');
    expect(CANONICAL_SOURCE.por_mes).toBe('monthly');
    expect(CANONICAL_SOURCE.currencies).toBe('currencies');
  });
});

describe('lo que devuelve el modelo', () => {
  test.each([
    ['Su totalOutflow fue de ₡100.', 'Su salida total de dinero fue de ₡100.'],
    ['Pagó premiums y outOfPocket este mes.', 'Pagó primas y gasto de bolsillo este mes.'],
    ['Los reimbursementsReceived suman 30.', 'Los reembolsos recibidos suman 30.'],
    ['El gasto out_of_pocket fue 50.', 'El gasto gasto de bolsillo fue 50.'],
    ['OUTOFPOCKET: 50', 'gasto de bolsillo: 50'],
  ])('«%s» se corrige a «%s»', (input, expected) => {
    expect(sanitize(input)).toBe(expected);
  });

  test('no toca palabras comunes ni cifras', () => {
    const text = 'Sus gastos otros fueron ₡1.500,00 y otro mes ₡20 000; el deducible no cambió.';
    expect(sanitize(text)).toBe(text);
    expect(hasUnknownTechnicalName(text)).toBe(false);
  });

  test('un identificador técnico que no se sabe traducir se detecta', () => {
    expect(hasUnknownTechnicalName('Revise el campo claimTrackingId.')).toBe(true);
    expect(hasUnknownTechnicalName('Vea expense_type en el detalle.')).toBe(true);
    // Los conocidos ya se sanean: no cuentan como desconocidos.
    expect(hasUnknownTechnicalName('Su totalOutflow y out_of_pocket subieron.')).toBe(false);
  });

  test('un resultado guardado antes se muestra con los rótulos y sin tocar las cifras', () => {
    const stored = {
      summary: 'El totalOutflow fue 100 y el outOfPocket 50.',
      observations: [{ statement: 'premiums 40', source: 'currencies' }],
      metrics: { currencies: summary.currencies },
    };
    const clean = cleanStoredInsight(stored);
    expect(clean.summary).toBe('El salida total de dinero fue 100 y el gasto de bolsillo 50.');
    expect(clean.observations[0]).toEqual({ statement: 'primas 40', source: 'currencies' });
    expect(clean.metrics).toBe(stored.metrics);
    expect(cleanStoredInsight(null)).toBeNull();
  });
});
