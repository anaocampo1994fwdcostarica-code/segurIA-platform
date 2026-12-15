const { readClauses } = require('../../src/modules/insurance-intelligence/deterministic-reader');
const { quoteMatches } = require('../../src/modules/insurance-intelligence/text-safety');

const primary = Array.from(
  { length: 13 },
  (_, index) => `Beneficio principal ${index + 1}\tHasta ₡ 100 000\t₡ 5 000\t20 %\t₡ 2 000`,
);
const additional = Array.from({ length: 5 }, (_, index) => `Beneficio adicional ${index + 1}\tHasta ₡ 50 000`);
const exclusions = Array.from(
  { length: 13 },
  (_, index) => `8.${index + 1} Exclusión de ejemplo ${index + 1}, con su condición completa.`,
);
const pages = [
  { pageNumber: 1, text: '1. Carátula\n\nPóliza ficticia Salud Vida Plena.' },
  {
    pageNumber: 2,
    text: [
      '2. Definiciones y glosario',
      'Deducible: definición de ejemplo que no corresponde a los datos de esta póliza: ₡ 900 000 000.',
      'Suma máxima asegurada anual: ₡ 900 000 000.',
      '8.1 Definición de exclusión, solo glosario.',
    ].join('\n'),
  },
  {
    pageNumber: 3,
    text: [
      '4. Condiciones económicas',
      'Concepto\tValor',
      'Suma máxima asegurada anual\t₡ 40 000 000',
      'Deducible general\t₡ 50 000',
      'Coaseguro (porcentaje a cargo del',
      'asegurado)\t20 %',
      'Copago\tNo aplica (se reembolsa con',
      'la presentación de factura)',
    ].join('\n'),
  },
  {
    pageNumber: 4,
    text: ['5. Beneficios principales', 'Beneficio\tLímite anual\tDeducible\tCoaseguro\tCopago', ...primary].join('\n'),
  },
  {
    pageNumber: 5,
    text: ['6. Beneficios adicionales', 'Beneficio\tLímite anual', ...additional].join('\n'),
  },
  {
    pageNumber: 6,
    text: [
      '7. Períodos de espera',
      '7.1 Espera para atención A: 30 días.',
      '7.2 Espera para atención B: 60 días.',
      '7.3 Espera para atención C: 90 días.',
      '7.4 Espera para atención D: 120 días.',
      '8. Exclusiones',
      ...exclusions,
    ].join('\n'),
  },
  {
    pageNumber: 7,
    text: [
      '9. Requisitos y obligaciones',
      '9.1 El titular debe conservar las facturas y órdenes médicas.',
      '9.2 Los procedimientos programados requieren autorización previa de la aseguradora.',
      '10. Procedimiento de reclamo',
      '10.1 El asegurado debe presentar el reclamo dentro de 90 días desde el evento.',
      '10.2 La aseguradora responderá dentro de 3 días hábiles tras recibir los documentos.',
    ].join('\n'),
  },
];

const clauses = readClauses(pages, { rows: true });

test('extrae todas las secciones y filas sin usar las definiciones del glosario', () => {
  expect(clauses.filter((item) => item.clauseType === 'coverage')).toHaveLength(18);
  expect(clauses.filter((item) => item.clauseType === 'exclusion')).toHaveLength(13);
  expect(clauses.filter((item) => item.clauseType === 'waiting_period')).toHaveLength(4);
  expect(clauses.some((item) => item.quote.includes('900 000 000'))).toBe(false);

  const maximum = clauses.find((item) => item.clauseType === 'limit' && /suma máxima/i.test(item.title));
  expect(maximum).toMatchObject({ amount: 40000000, currency: 'CRC', pageNumber: 3 });
  expect(maximum.quote).toContain('₡ 40 000 000');

  const benefitRow = clauses.find(
    (item) => item.clauseType === 'coverage' && item.title.startsWith('Beneficio principal 1'),
  );
  expect(benefitRow.pageNumber).toBe(4);
  expect(benefitRow.row.values.map((value) => value.label)).toEqual([
    'Límite anual',
    'Deducible',
    'Coaseguro',
    'Copago',
  ]);
  expect(
    clauses.some((item) => item.clauseType === 'deductible' && item.pageNumber === 3 && item.amount === 50000),
  ).toBe(true);
  const coinsurance = clauses.find((item) => item.clauseType === 'copay' && item.quote.includes('Coaseguro'));
  expect(coinsurance.quote).toContain('Coaseguro (porcentaje a cargo del asegurado)');
  expect(coinsurance.pageNumber).toBe(3);
  expect(
    clauses.some(
      (item) =>
        item.clauseType === 'copay' && item.quote.includes('No aplica (se reembolsa con la presentación de factura)'),
    ),
  ).toBe(true);

  const deadlines = clauses.filter(
    (item) => item.clauseType === 'requirement' && /90 días|3 días hábiles/.test(item.quote),
  );
  expect(deadlines).toHaveLength(2);
  expect(deadlines.map((item) => item.pageNumber)).toEqual([7, 7]);
  expect(clauses.some((item) => item.clauseType === 'requirement' && /autorización previa/i.test(item.quote))).toBe(
    true,
  );
  for (const clause of clauses) expect(quoteMatches(pages[clause.pageNumber - 1].text, clause.quote)).toBe(true);
});

test('no trunca una cita larga para hacerla pasar por verificada', () => {
  const long = `Beneficio: ${'texto contractual completo '.repeat(100)}`;
  const result = readClauses([{ pageNumber: 1, text: `5. Beneficios\n\n${long}` }]);
  expect(result).toEqual([]);
});

test('recompone filas de tabla cortadas en celdas y renglones de PDF', () => {
  const extracted = readClauses(
    [
      {
        pageNumber: 1,
        text: [
          '2. Resumen de condiciones económicas',
          'Concepto\tRed Preferente\tFuera de la red',
          '(reembolso)',
          '',
          'Copago por emergencia\t₡ 25 000 (se exonera si hay',
          'hospitalización)\tCoaseguro del 30 %',
          '',
          '5. Beneficios y coberturas',
          '',
          'Beneficio\tLímite anual por',
          'persona\tCondiciones',
          '',
          'Hospitalización (habitación semiprivada)\tHasta ₡ 40 000 000',
          '(suma máxima)\tIncluye honorarios, sala de operaciones, medicamentos y exámenes.',
          '',
          'Chequeo médico preventivo anual\t1 por año\tSin deducible ni coaseguro en la Red',
          'Preferente.',
        ].join('\n'),
      },
    ],
    { rows: true },
  );
  const emergency = extracted.find((item) => item.clauseType === 'copay' && /emergencia/i.test(item.title));
  expect(emergency.quote).toContain('se exonera si hay hospitalización');
  expect(emergency.quote).toContain('Coaseguro del 30 %');

  const coverage = extracted.filter((item) => item.clauseType === 'coverage');
  expect(coverage).toHaveLength(2);
  expect(coverage.map((item) => item.row.name)).toEqual([
    'Hospitalización (habitación semiprivada)',
    'Chequeo médico preventivo anual',
  ]);
  expect(coverage[0].row.values).toEqual([
    { label: 'Límite anual por persona', value: 'Hasta ₡ 40 000 000 (suma máxima)' },
    { label: 'Condiciones', value: 'Incluye honorarios, sala de operaciones, medicamentos y exámenes.' },
  ]);
  expect(coverage[1].quote).toContain('Sin deducible ni coaseguro en la Red Preferente.');
  expect(extracted.some((item) => item.clauseType === 'limit' && /suma máxima/i.test(item.title))).toBe(false);
});

test('una continuación en minúscula («coaseguro)», «deducible.») no parte la fila', () => {
  const extracted = readClauses([
    {
      pageNumber: 1,
      text: [
        '2. Resumen de condiciones económicas',
        '',
        'Concepto\tRed Preferente\tFuera de la red',
        '',
        'Copago por consulta de especialista\t₡ 15 000\tNo aplica (se reembolsa con',
        'coaseguro)',
        '',
        '5. Beneficios y coberturas',
        '',
        'Maternidad\tHasta ₡ 3 500 000 por parto\tPeríodo de espera de 10 meses; no aplica',
        'deducible.',
      ].join('\n'),
    },
  ]);
  expect(extracted.map((item) => item.quote)).toEqual([
    'Copago por consulta de especialista ₡ 15 000 No aplica (se reembolsa con coaseguro)',
    'Maternidad Hasta ₡ 3 500 000 por parto Período de espera de 10 meses; no aplica deducible.',
  ]);
});
