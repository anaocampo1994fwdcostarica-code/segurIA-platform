// Portada y columnas leídas del documento para mostrarlas (texto sintético, sin modelo).
const { policyData, tableRows } = require('../../src/modules/insurance-intelligence/document-facts');
const { readClauses } = require('../../src/modules/insurance-intelligence/deterministic-reader');

const pages = [
  [
    'DOCUMENTO SINTÉTICO\tPágina 1 de 1',
    'ASEGURADORA EJEMPLO DEMO, S. A.',
    '1. Condiciones particulares',
    'Número de póliza\tSINT-0001',
    'Producto: Plan Sintético',
    'Vigencia\tDesde el 1 de enero hasta el 31\nde diciembre',
    'Prima anual\t₡ 480 000',
    '2. Beneficios y coberturas',
    'Beneficio\tLímite anual\tCondiciones',
    'Cirugía ambulatoria\tHasta ₡ 8 000 000\tMenos de 24 horas.',
  ],
].map((blocks, index) => ({ pageNumber: index + 1, text: blocks.join('\n\n') }));

test('lee aseguradora, producto, número y vigencia con su página', () => {
  expect(policyData(pages)).toEqual({
    insurer: { value: 'ASEGURADORA EJEMPLO DEMO, S. A.', pageNumber: 1 },
    product: { value: 'Plan Sintético', pageNumber: 1 },
    policyNumber: { value: '••••0001', pageNumber: 1 },
    validity: { value: 'Desde el 1 de enero hasta el 31 de diciembre', pageNumber: 1 },
    premium: { value: '₡ 480 000', pageNumber: 1 },
  });
});

test('lo que el documento no dice queda vacío, sin inferirlo', () => {
  expect(Object.values(policyData([{ pageNumber: 1, text: 'Texto sin portada' }]))).toEqual([
    null,
    null,
    null,
    null,
    null,
  ]);
});

test('no mezcla líneas seguidas ni toma definiciones o encabezados como dato', () => {
  const cover = [
    'SEGUROS EJEMPLO, S. A.',
    'Producto ⇥ Prima'.replace(' ⇥ ', '\t'),
    'Producto: Plan Seguido\nVigencia: Un año desde la emisión,\nrenovable.\nNúmero de póliza: 123456\nAsegurado: Persona Sintética',
  ].join('\n\n');
  const data = policyData([
    { pageNumber: 1, text: cover },
    { pageNumber: 2, text: 'Aseguradora: Es la persona jurídica que asume el riesgo.' },
  ]);
  expect(
    Object.entries(data)
      .filter(([key]) => key !== 'premium')
      .map(([, item]) => item?.value ?? null),
  ).toEqual(['SEGUROS EJEMPLO, S. A.', 'Plan Seguido', '••••3456', 'Un año desde la emisión, renovable.']);
});

test('una segunda tabla no hereda los rótulos de la anterior', () => {
  const text = [
    '2. Beneficios y coberturas',
    'Beneficio\tLímite anual\tCondiciones',
    'Cirugía ambulatoria\tHasta ₡ 8 000 000\tMenos de 24 horas.',
    'Consulta\tDentro de red\tFuera de red',
    'Medicina general\t₡ 8 000\t₡ 20 000',
  ].join('\n\n');
  const rowOf = tableRows([{ pageNumber: 1, text }]);
  const clause = readClauses([{ pageNumber: 1, text }]).find((item) => item.title.startsWith('Medicina'));
  expect(rowOf(clause).values.map((item) => item.label)).toEqual([null, null]);
});

test('entrega las columnas de cada fila sin cambiar las cláusulas que se guardan', () => {
  const [clause] = readClauses(pages);
  expect(clause).not.toHaveProperty('row');
  expect(tableRows(pages)(clause)).toEqual({
    name: 'Cirugía ambulatoria',
    values: [
      { label: 'Límite anual', value: 'Hasta ₡ 8 000 000' },
      { label: 'Condiciones', value: 'Menos de 24 horas.' },
    ],
  });
});

describe('writtenValidity: fechas completas de la vigencia', () => {
  const { writtenValidity } = require('../../src/modules/insurance-intelligence/document-facts');
  const front = (...lines) => [{ pageNumber: 1, text: lines.join('\n\n') }];

  test('toma inicio y fin numéricos de la carátula', () => {
    expect(writtenValidity(front('Inicio de vigencia\t01/02/2026', 'Finalización de vigencia\t31/01/2027'))).toEqual({
      startDate: '2026-02-01',
      endDate: '2027-01-31',
    });
  });

  test('toma «Del … al …» de la línea de vigencia, con números o meses', () => {
    expect(writtenValidity(front('Vigencia\tDel 01/01/2026 al 31/12/2026'))).toEqual({
      startDate: '2026-01-01',
      endDate: '2026-12-31',
    });
    expect(writtenValidity(front('Vigencia\tDel 1 de enero de 2026 al 31 de diciembre de 2026'))).toEqual({
      startDate: '2026-01-01',
      endDate: '2026-12-31',
    });
  });

  test('sin año o con fechas imposibles u orden invertido no devuelve nada', () => {
    expect(writtenValidity(pages)).toBeNull();
    expect(writtenValidity(front('Vigencia\tDel 31/02/2026 al 31/12/2026'))).toBeNull();
    expect(writtenValidity(front('Vigencia\tDel 31/12/2026 al 01/01/2026'))).toBeNull();
  });
});
