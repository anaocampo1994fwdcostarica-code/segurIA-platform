// SeguroChat nunca niega una cobertura por compartir una palabra con una exclusión.
// Cláusulas literales de la póliza sintética de SegurVida; sin base de datos ni modelo.
jest.mock('../../src/modules/insurance-intelligence/policy-reader.service', () => ({
  loadPolicyFacts: jest.fn(),
}));
jest.mock('../../src/modules/claims-tracking/claims.service', () => ({}));
jest.mock('../../src/modules/insurance-finance/finance.service', () => ({}));
jest.mock('../../src/modules/insurance-policies/benefit.service', () => ({ usageSummary: jest.fn(async () => []) }));
jest.mock('../../src/modules/insurance-intelligence/benefit-overview', () => ({
  withUsage: (overview) => overview,
}));

const reader = require('../../src/modules/insurance-intelligence/policy-reader.service');
const { answerFromData } = require('../../src/modules/insurance-intelligence/chat-answers');
const { matchExclusions } = require('../../src/modules/insurance-intelligence/exclusion-match');

const RACING =
  '17. Accidentes durante carreras de velocidad, deportes profesionales o actividades de alto riesgo no declaradas y aceptadas.';
const ALCOHOL = '18. Accidentes o lesiones bajo efectos del alcohol o drogas.';
const OTC = '10. Vitaminas, minerales, suplementos, productos herbales, homeopáticos y medicamentos sin receta.';
const COSMETIC =
  '5. Cirugía estética, cosmética o de embellecimiento, salvo reconstrucción médicamente necesaria por accidente cubierto.';

const clause = (quote) => ({ clauseType: 'exclusion', quote, title: quote, pageNumber: 6 });
const benefit = (name) => ({ name, limit: null, conditions: [], optional: false, page: 4, quote: name });

beforeEach(() => {
  reader.loadPolicyFacts.mockResolvedValue({
    source: 'analysis',
    isConfirmed: () => true,
    facts: {
      clauses: [RACING, ALCOHOL, OTC, COSMETIC].map(clause),
      overview: { benefits: ['Emergencias por accidente', 'Medicamentos recetados', 'Ambulancia'].map(benefit) },
      costs: { sumInsured: { status: 'not_identified' } },
      networkRows: [],
      notes: { definitions: [] },
    },
  });
});

const ask = (message) => answerFromData({ userId: 'u', role: 'insured' }, { version: {}, message });
const affirmsExclusion = /no cubierto|su póliza excluye/i;

test.each([
  ['¿Me cubre un accidente de tránsito?', /alcohol/],
  ['¿Me cubre un accidente en un deporte recreativo ordinario?', /carreras de velocidad/], // TC-011
  ['¿Me cubre la cirugía estética por un accidente?', /embellecimiento/],
  ['¿Me cubre una lesión en una competencia que no es de carreras de velocidad?', /carreras de velocidad/],
])('relación ambigua, requiere revisión: %s', async (message, cited) => {
  const answer = await ask(message);
  expect(answer.text).toMatch(/^Pendiente de información: /);
  expect(answer.text).toMatch(/podría relacionarse con (la exclusión|las exclusiones)/);
  expect(answer.text).toMatch(/requiere revisión/);
  expect(answer.text).toMatch(cited);
  expect(answer.text).not.toMatch(affirmsExclusion);
});

test('una palabra que solo está en la excepción no relaciona la cláusula', async () => {
  const answer = await ask('¿Me cubre un accidente de tránsito?');
  expect(answer.text).not.toMatch(/embellecimiento/);
});

test.each([
  ['¿Me cubre una lesión durante una carrera competitiva de velocidad?', /carreras de velocidad/], // TC-012
  ['¿Me cubre un medicamento de venta libre sin receta?', /sin receta/], // TC-007
  ['¿Me cubre una cirugía estética?', /embellecimiento/],
])('coincidencia específica, no cubierto con la cláusula citada: %s', async (message, cited) => {
  const answer = await ask(message);
  expect(answer.text).toMatch(/^No cubierto: /);
  expect(answer.text).toMatch(cited);
  expect(answer.result.points.some((point) => cited.test(point.citations[0].quote))).toBe(true);
});

test('sin exclusión relacionada: cubierto y sin mencionar exclusiones', async () => {
  const answer = await ask('¿Me cubre la ambulancia?');
  expect(answer.text).toMatch(/^Cubierto: /);
  expect(answer.text).not.toMatch(/exclu/i);
});

test('preguntar por exclusiones tampoco afirma por una palabra en común', async () => {
  const answer = await ask('¿No me cubre un accidente de tránsito?');
  expect(answer.text).toMatch(/^Pendiente de información: /);
  expect(answer.text).not.toMatch(affirmsExclusion);
});

// Nombrar un concepto excluido no convierte en exclusión una pregunta sobre otra cosa.
test.each([
  ['Tengo obesidad, ¿me cubre la ambulancia?', 'Tratamientos para pérdida de peso u obesidad.'],
  ['Uso anticonceptivos, ¿me cubre un examen de laboratorio?', 'Anticonceptivos y su colocación.'],
  ['Después de mi cirugía estética, ¿me cubre una consulta médica?', 'Cirugía estética o cosmética.'],
  ['¿Me cubre un implante dental?', 'Implantes mamarios o cocleares.'],
  ['¿Me cubre un trasplante de riñón?', 'Trasplantes experimentales o de órganos animales.'],
  [
    '¿Me cubre la fertilización in vitro si es por endometriosis?',
    'Fertilización in vitro, excepto los diagnósticos por endometriosis.',
  ],
])('un concepto compartido no basta: %s', async (message, quote) => {
  reader.loadPolicyFacts.mockResolvedValue({
    source: 'analysis',
    isConfirmed: () => true,
    facts: {
      clauses: [clause(quote)],
      overview: { benefits: [benefit('Ambulancia')] },
      costs: { sumInsured: { status: 'not_identified' } },
      networkRows: [],
      notes: { definitions: [] },
    },
  });
  const answer = await ask(message);
  expect(answer.text).not.toMatch(affirmsExclusion);
});

// Frases halladas en la revisión: nombran un concepto excluido pero preguntan otra cosa.
const EXCLUDED = [
  'Tratamientos para pérdida de peso, cirugía bariátrica u obesidad.',
  'Anticonceptivos y su colocación.',
  'Vitaminas, minerales y suplementos.',
  'Tratamientos experimentales o no aprobados.',
  'Accidentes en deportes profesionales.',
  'Intento de suicidio o autolesiones.',
  'Anteojos y lentes de contacto.',
  'Fertilización in vitro o reproducción asistida.',
  'Cirugía estética o cosmética, salvo reconstrucción necesaria por accidente cubierto.',
];
test.each([
  'Tengo obesidad, ¿me cubre una cirugía de vesícula?',
  'Tomo anticonceptivos, ¿me cubre una trombosis?',
  '¿Me cubre una prueba de vitamina D?',
  '¿Me cubre un tratamiento no experimental?',
  '¿Cubre tratamientos que no sean experimentales?',
  'No hago deporte profesional, ¿me cubre una fractura?',
  'Tengo pensamientos suicidas, ¿me cubre el psicólogo?',
  'Uso anteojos, ¿me cubre una cirugía de cataratas?',
  'Me lastimé el ojo por los lentes de contacto, ¿me cubre?',
  'Quedé embarazada por fertilización in vitro, ¿me cubre la cesárea?',
  'Necesito cirugía estética por quemaduras de un choque, ¿me cubre?',
  'He tenido pérdida de peso sin explicación, ¿me cubren los estudios?',
  'Tengo obesidad, ¿me cubre?',
  'Uso lentes de contacto, ¿qué cubre mi póliza?',
  '¿Me cubre una cirugía si tengo obesidad?',
  'Tomo vitaminas, ¿me cubre?',
  '¿Me cubre una lesión por lentes de contacto?',
  '¿Me cubre una lesión por anticonceptivos?',
])('nombrar un concepto excluido no niega otra cosa: %s', (message) => {
  const { specific } = matchExclusions(
    message,
    EXCLUDED.map((quote) => ({ quote })),
    () => false,
  );
  expect(specific).toEqual([]);
});

test.each([
  '¿Me cubre una cirugía bariátrica?',
  '¿Me cubren los anticonceptivos?',
  '¿Me cubre un tratamiento experimental?',
  '¿Mi seguro cubre la fertilización in vitro?',
  '¿Me cubre los anteojos?',
  'Hola, ¿me cubre los anteojos?',
])('pregunta solo por lo excluido: %s', (message) => {
  const { specific } = matchExclusions(
    message,
    EXCLUDED.map((quote) => ({ quote })),
    () => false,
  );
  expect(specific).toHaveLength(1);
});

describe('cirugía sin nombrar cuál', () => {
  const coverage = {
    clauseType: 'coverage',
    quote: 'Cirugía Honorarios de cirujano. Autorización previa para cirugía programada.',
    title: 'Cirugía',
    pageNumber: 4,
  };
  const excluded = [
    ['5. Cirugía estética o cosmética, salvo reconstrucción necesaria.', 5],
    ['6. Programas de pérdida de peso y cirugía bariátrica.', 5],
    ['12. Anteojos, cirugía refractiva y aparatos auditivos.', 6],
  ].map(([quote, pageNumber]) => ({ ...clause(quote), pageNumber }));

  beforeEach(() => {
    reader.loadPolicyFacts.mockResolvedValue({
      source: 'analysis',
      isConfirmed: () => true,
      facts: {
        clauses: [coverage, ...excluded],
        overview: { benefits: [benefit('Cirugía')] },
        costs: { sumInsured: { status: 'not_identified' } },
        networkRows: [],
        notes: { definitions: [] },
      },
    });
  });

  test('describe lo que dice la póliza y cita la página de cada exclusión, sin insinuar que sea una', async () => {
    const reply = await ask('¿Me cubre una cirugía programada?');
    expect(reply.text).toContain('Según la página 4');
    expect(reply.text).toContain('estética (página 5), bariátrica (página 5) y refractiva (página 6)');
    expect(reply.text).toMatch(/La aprobación corresponde a la aseguradora\.$/);
    expect(reply.text).not.toMatch(/podría relacionarse|no cubierto/i);
    expect(reply.result.points).toHaveLength(4);
  });

  test('si nombra una cirugía concreta sigue la revisión de exclusiones', async () => {
    const reply = await ask('¿Me cubre una cirugía bariátrica?');
    expect(reply.text).not.toContain('Algunas cirugías concretas');
  });
});
