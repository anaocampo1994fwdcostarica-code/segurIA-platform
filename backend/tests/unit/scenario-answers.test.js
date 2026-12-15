// TC-001, 002, 004, 009 y 015: lo que dice el documento, con sección y página; nunca una aprobación.
const { answerScenario } = require('../../src/modules/insurance-intelligence/scenario-answers');

const pages = [
  {
    pageNumber: 5,
    text: [
      '11. Cobertura de maternidad',
      'La maternidad se cubre únicamente cuando la asegurada ha completado diez meses continuos de cobertura',
      'individual antes de la fecha estimada de concepción. Un embarazo iniciado antes de cumplir el período de espera no',
      'queda cubierto por esta sección.',
      '12. Recién nacidos',
      'Texto.',
      '13. Urgencias y atención fuera de red',
      'En una urgencia real, el asegurado podrá acudir al centro adecuado más cercano sin autorización previa.',
      'Si no existe proveedor de red disponible, se reconocerán gastos elegibles fuera de red hasta los límites del plan.',
    ].join('\n'),
  },
  {
    pageNumber: 6,
    text: [
      '14. Otra sección',
      '1. Un ítem de lista que no es un título.',
      '15. Períodos de espera',
      'Accidentes Sin período de espera, desde la fecha efectiva individual',
      'Enfermedades comunes 30 días naturales',
      '16. Terminación',
      'No se cubrirán eventos ocurridos después de la fecha efectiva de terminación.',
    ].join('\n'),
  },
];

const CASES = [
  ['TC-001', 'Tuve un accidente y me atendieron en urgencias, ¿me cubre?', 'sección 15, página 6'],
  ['TC-002', 'Me diagnosticaron una enfermedad común a los 12 días de la inclusión', 'no se ha cumplido'],
  ['TC-004', '¿Cubre un parto si la concepción fue antes de cumplir 10 meses?', 'sección 11, página 5'],
  ['TC-009', '¿Cubren un gasto ocurrido después de la terminación?', 'sección 16, página 6'],
  ['TC-015', 'Fue una urgencia fuera de la red porque no había red disponible', 'sección 13, página 5'],
];

test.each(CASES)('%s: describe el documento y cita la frase', (id, question, expected) => {
  const reply = answerScenario(question, pages);
  expect(reply).toMatchObject({ id, status: 'answered' });
  expect(reply.text).toContain(expected);
  expect(reply.text).toMatch(/La (aprobación corresponde a la aseguradora|aseguradora determina)/);
  expect(reply.text).not.toMatch(/aprobad|garantiz|está cubierto|queda cubierto\./i);
  for (const source of reply.sources) {
    const page = pages.find((item) => item.pageNumber === source.page);
    expect(page.text.replace(/\s+/g, ' ')).toContain(source.quote);
  }
});

test.each(CASES)('%s: sin la frase en el documento se abstiene', (id, question) => {
  expect(answerScenario(question, [{ pageNumber: 1, text: 'Otra póliza sin esas reglas.' }])).toEqual({
    id,
    status: 'insufficient_info',
    text: 'No consta en el documento.',
    sources: [],
  });
});

test('TC-015 no afirma lo de la autorización previa si no está escrito', () => {
  const only = [{ pageNumber: 2, text: 'Si no existe proveedor de red disponible, se reconocerán gastos.' }];
  const reply = answerScenario(CASES[4][1], only);
  expect(reply.status).toBe('answered');
  expect(reply.text).not.toContain('autorización previa');
});

test.each([
  '¿Me cubre la cirugía estética por un accidente?',
  '¿Qué cubre mi seguro?',
  '¿Cuál es mi deducible?',
  '¿Me cubre una urgencia?',
])('«%s» no es uno de los casos', (question) => {
  expect(answerScenario(question, pages)).toBeNull();
});
