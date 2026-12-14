// Encabezados de la carátula que el resumen necesita: sumas aseguradas, participación y vigencia.
const { readClauses } = require('../../src/modules/insurance-intelligence/deterministic-reader');
const { policyData } = require('../../src/modules/insurance-intelligence/document-facts');

const pages = [
  {
    pageNumber: 1,
    text: [
      '1. Identificación de la póliza maestra',
      'Inicio\t01/01/2027 a las 00:00 horas',
      'Finalización\t31/12/2027 a las 23:59 horas',
      '3. Plan y sumas aseguradas',
      'Concepto\tLímite / regla',
      'Máximo anual por asegurado\t₡50.000.000 por año póliza',
      '4. Participación del asegurado',
      'Mecanismo\tRegla de este plan',
      'Deducible anual local\t₡75.000 por asegurado y año póliza',
      'Coaseguro hospitalario en red\t10% a cargo del asegurado',
      'Consulta general en red\tCopago fijo de ₡5.000',
    ].join('\n\n'),
  },
];

test('lee suma máxima, deducible, coaseguro y copago bajo esos encabezados', () => {
  const found = readClauses(pages).map((clause) => `${clause.clauseType}: ${clause.title}`);
  expect(found).toEqual([
    'limit: Máximo anual por asegurado: ₡50.000.000 por año póliza',
    'deductible: Deducible anual local: ₡75.000 por asegurado y año póliza',
    'copay: Coaseguro hospitalario en red: 10% a cargo del asegurado',
    'copay: Consulta general en red: Copago fijo de ₡5.000',
  ]);
});

test('sin línea de vigencia, la forman las fechas de inicio y finalización', () => {
  expect(policyData(pages).validity).toEqual({ value: 'Del 01/01/2027 al 31/12/2027', pageNumber: 1 });
});
