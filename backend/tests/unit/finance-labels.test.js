// FinancialInsights: sin nombres internos hacia el modelo ni desde él.
const {
  CANONICAL_SOURCE,
  cleanStoredInsight,
  forModel,
  hasUnknownTechnicalName,
  sanitize,
  displayAmounts,
  formatAmount,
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
      'gastos registrados': '₡100,00',
      primas: '₡40,00',
      deducibles: '₡0,00',
      copagos: '₡10,00',
      'gastos directos': '₡50,00',
      'otros gastos': '₡0,00',
      'reembolsos recibidos': '₡30,00',
      'salida total de dinero': '₡100,00',
    });
    expect(shown.por_mes[0]).toEqual({
      mes: '2026-12',
      moneda: 'CRC',
      'gastos registrados': '₡100,00',
      'reembolsos recibidos': '₡30,00',
      'por categoría': { primas: '₡40,00', 'gastos directos': '₡50,00', copagos: '₡10,00' },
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
    ['Pagó premiums y outOfPocket este mes.', 'Pagó primas y gastos directos este mes.'],
    ['Los reimbursementsReceived suman 30.', 'Los reembolsos recibidos suman 30.'],
    ['El gasto out_of_pocket fue 50.', 'El gasto gastos directos fue 50.'],
    ['OUTOFPOCKET: 50', 'gastos directos: 50'],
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
    expect(clean.summary).toBe('El salida total de dinero fue 100 y el gastos directos 50.');
    expect(clean.observations[0]).toEqual({ statement: 'primas 40', source: 'currencies' });
    expect(clean.metrics).toBe(stored.metrics);
    expect(cleanStoredInsight(null)).toBeNull();
  });
});

describe('montos con el formato de pantalla', () => {
  const NB = '\u00a0';
  const metrics = {
    currencies: [
      { currency: 'CRC', expenses: '110000.00', outOfPocket: '40000.00' },
      { currency: 'USD', expenses: '1500.00' },
    ],
    monthly: [
      { month: '2026-12', currency: 'CRC', expenses: '110000.00', reimbursementsReceived: '0.00', categories: {} },
    ],
  };

  test('formatAmount: ₡ para colones, $ para dólares, miles con espacio y coma decimal', () => {
    expect(formatAmount('110000.00', 'CRC')).toBe(`₡110${NB}000,00`);
    expect(formatAmount('1500000.5', 'CRC')).toBe(`₡1${NB}500${NB}000,50`);
    expect(formatAmount('1500.00', 'USD')).toBe(`$1${NB}500,00`);
    expect(formatAmount('0.00', 'CRC')).toBe('₡0,00');
    expect(formatAmount('abc', 'CRC')).toBe('abc');
  });

  test('«110000.00» se muestra como «₡110 000,00» y la misma cifra en dólares como «$»', () => {
    expect(displayAmounts('Gastó 110000.00 en total.', metrics)).toBe(`Gastó ₡110${NB}000,00 en total.`);
    expect(displayAmounts('Hubo 1500.00 en dólares.', metrics)).toBe(`Hubo $1${NB}500,00 en dólares.`);
    // Ya escrito con formato de pantalla o con símbolo, queda igual de bien.
    expect(displayAmounts(`Gastó ₡110${NB}000,00.`, metrics)).toBe(`Gastó ₡110${NB}000,00.`);
    expect(displayAmounts('Gastó ₡110 000.', metrics)).toBe(`Gastó ₡110${NB}000,00.`);
  });

  test('no toca lo que no es un monto de los indicadores: años, conteos, porcentajes, cifras ajenas', () => {
    const text = 'En 2026 hubo 6 meses, un 40 % más y 999999.00 de otro lado; 110000 sin decimales.';
    expect(displayAmounts(text, metrics)).toBe(text);
  });

  test('si el símbolo no corresponde a la moneda del indicador, no reescribe', () => {
    expect(displayAmounts('Gastó $110000.00.', metrics)).toBe('Gastó $110000.00.');
  });

  test('si la misma cifra existe en dos monedas, no adivina', () => {
    const both = {
      currencies: [
        { currency: 'CRC', expenses: '500.00' },
        { currency: 'USD', expenses: '500.00' },
      ],
      monthly: [],
    };
    expect(displayAmounts('Gastó 500.00.', both)).toBe('Gastó 500.00.');
  });

  test('sin indicadores no cambia nada', () => {
    expect(displayAmounts('Gastó 110000.00.', { currencies: [], monthly: [] })).toBe('Gastó 110000.00.');
    expect(displayAmounts('Gastó 110000.00.', undefined)).toBe('Gastó 110000.00.');
  });

  test('«gasto de bolsillo» pasa a llamarse como la tabla: «gastos directos»', () => {
    expect(
      cleanStoredInsight({ summary: 'El gasto de bolsillo y los gastos de bolsillo.', observations: [] }).summary,
    ).toBe('El gasto directo y los gastos directos.');
  });

  test('un resultado ya guardado se muestra con el formato, sin cambiar su valor', () => {
    const stored = {
      summary: 'Gastó 110000.00.',
      observations: [{ statement: 'Hubo 1500.00.', source: 'currencies' }],
      metrics,
    };
    const clean = cleanStoredInsight(stored);
    expect(clean.summary).toBe(`Gastó ₡110${NB}000,00.`);
    expect(clean.observations[0].statement).toBe(`Hubo $1${NB}500,00.`);
    expect(clean.metrics).toBe(metrics);
  });
});
