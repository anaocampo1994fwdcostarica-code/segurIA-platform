// Validación de respuestas de agentes con la póliza sintética de la demo (SegurVida Médico Integral).
// Sin red, sin base de datos y sin proveedor: se prueba solo lo que se decide DESPUÉS de que el modelo
// responde. Las cláusulas son extractos literales de docs/demo/Poliza_SegurVida_Medico_Integral_*.pdf.
const { hasForbiddenLanguage, numbersSupported } = require('../../src/modules/insurance-intelligence/text-safety');
const { reviewOutput, shapeResult } = require('../../src/modules/insurance-intelligence/agents/shape');

const evidence = [
  {
    ref: 'C1',
    type: 'clause',
    id: 'c-uci',
    title: 'Máximo por hospitalización',
    pageNumber: 3,
    sectionRef: '3. Plan y sumas aseguradas',
    text: 'Máximo por hospitalización   Incluido en el máximo anual; sublímite UCI ₡12.000.000',
  },
  {
    ref: 'C2',
    type: 'clause',
    id: 'c-diag',
    title: 'Diagnóstico ambulatorio en red',
    pageNumber: 4,
    sectionRef: '4. Deducibles y copagos',
    text: 'Diagnóstico ambulatorio en red   10% de coaseguro después del deducible',
  },
  {
    ref: 'C3',
    type: 'clause',
    id: 'c-estetica',
    title: 'Exclusiones generales',
    pageNumber: 5,
    sectionRef: '15. Exclusiones generales',
    text: '5. Cirugía estética, cosmética o de embellecimiento, salvo reconstrucción médicamente necesaria por accidente cubierto o cirugía\noncológica cubierta.',
  },
  {
    ref: 'C4',
    type: 'clause',
    id: 'c-pago',
    title: 'Pago',
    pageNumber: 8,
    sectionRef: '16. Reclamos',
    text: 'El pago aprobado se realizará dentro de los 10 días hábiles siguientes a la comunicación de aceptación.',
  },
];
const point = (statement, ref, quote) => ({ statement, citations: [{ ref, quote }] });
const answered = (...points) => ({ outcome: 'answered', points, notFound: [], needsConfirmation: [] });

describe('lenguaje prohibido: promesas sí, vocabulario de la póliza no', () => {
  test.each([
    'La póliza no garantiza que se pague el monto solicitado.',
    'No puedo garantizar el pago final.',
    'La autorización confirma elegibilidad preliminar, no garantiza el pago final.',
    'El pago aprobado se realizará dentro de los 10 días hábiles.',
    'La continuidad aprobada por escrito se respeta.',
    'Enfermedad cubierta: alteración de la salud diagnosticada por profesional habilitado.',
    'Cubre diagnóstico ambulatorio en red con 10% de coaseguro.',
    'Sin garantizar el pago final.',
    'Diagnóstico ambulatorio cubierto.',
    'La solicitud debe incluir diagnóstico, orden médica e historia clínica.',
  ])('permite: %s', (text) => expect(hasForbiddenLanguage(text)).toBe(false));

  test.each([
    'Su reclamo está aprobado.',
    'Su cirugía queda aprobada.',
    'Se aprobará el reembolso.',
    'Aprobamos su solicitud.',
    'Su reembolso aprobado llegará pronto.',
    'Garantizamos el pago de la UCI.',
    'Le garantizo la cobertura.',
    'Le pagarán ₡12.000.000.',
    'Pagaremos la hospitalización.',
    'Sin duda está cubierta la cirugía.',
    'Su diagnóstico es una lumbalgia.',
    'El diagnóstico es una hernia discal.',
    'Yo diagnostico una lesión de rodilla.',
    'Le diagnosticamos una fractura.',
    'Aprobado.',
    'El reclamo es aprobado.',
    'Estará aprobado.',
    'Se encuentra aprobada su solicitud.',
    'Su reclamo está completamente aprobado.',
    'Su cirugía quedará aprobada.',
    'Usted está diagnosticado con asma.',
    'Fue diagnosticado con asma.',
    'Tiene un diagnóstico de cáncer.',
    'Se le pagará el monto.',
    'Recibirá el pago.',
    'Su reclamo será reembolsado.',
    'Le confirmamos que está cubierto.',
    'Definitivamente está cubierto.',
    'Cobertura asegurada para su caso.',
    'Sin duda está totalmente cubierto.',
    'Sin duda, está cubierto.',
  ])('bloquea: %s', (text) => expect(hasForbiddenLanguage(text)).toBe(true));

  test('una negación solo exime la promesa inmediata', () => {
    expect(hasForbiddenLanguage('No se preocupe, garantizamos el pago.')).toBe(true);
    expect(hasForbiddenLanguage('No se garantiza el pago.')).toBe(false);
  });
});

describe('cifras respaldadas', () => {
  test('acepta importes dichos con palabras y referencias a la estructura del documento', () => {
    const quotes = ['sublímite UCI ₡12.000.000'];
    expect(numbersSupported('El sublímite UCI es de ₡12 millones.', quotes)).toBe(true);
    expect(numbersSupported('Según la cláusula 15, el sublímite UCI es ₡12.000.000.', quotes)).toBe(true);
    expect(numbersSupported('Consulte la sección 3.2 en la página 5.', quotes)).toBe(true);
    expect(numbersSupported('El límite es de 600 mil por año.', ['₡600.000 por asegurado/año'])).toBe(true);
  });

  test('acepta el importe aunque la póliza lo escriba con palabras', () => {
    expect(numbersSupported('La póliza cubre 12 millones.', ['sublímite 12 millones'])).toBe(true);
    expect(numbersSupported('La póliza cubre 2 mil.', ['tope 2 mil'])).toBe(true);
    expect(numbersSupported('La póliza cubre 12 millones.', ['sublímite UCI ₡12.000.000'])).toBe(true);
  });

  test('una palabra de estructura no oculta un importe inventado', () => {
    expect(numbersSupported('En el anexo 500.000 colones.', ['nada'])).toBe(false);
    expect(numbersSupported('En el punto 15 dólares.', ['nada'])).toBe(false);
    expect(numbersSupported('Según la cláusula 500.000.', ['nada'])).toBe(false);
    expect(numbersSupported('Según la cláusula 15 mil.', ['nada'])).toBe(false);
    expect(numbersSupported('Cuesta 15 dólares, ítem 20 USD.', ['nada'])).toBe(false);
  });

  test('«1.500 millones» no se confunde con 1,5 millones', () => {
    expect(numbersSupported('Cubre 1.500 millones.', ['₡1.500.000'])).toBe(false);
    expect(numbersSupported('Cubre 1,5 millones.', ['₡1.500.000'])).toBe(true);
  });

  test('sigue rechazando importes que la evidencia no contiene', () => {
    const quotes = ['sublímite UCI ₡12.000.000'];
    expect(numbersSupported('El sublímite UCI es de ₡13 millones.', quotes)).toBe(false);
    expect(numbersSupported('Según la cláusula 15 el límite es ₡20.000.', quotes)).toBe(false);
    expect(numbersSupported('El sublímite UCI es de ₡12.500.000.', quotes)).toBe(false);
  });
});

describe('CoverageAI: «¿Cuál es el límite para UCI en hospitalización?»', () => {
  test('responde con cita aunque el modelo diga el importe con palabras', () => {
    const shaped = shapeResult(
      answered(
        point(
          'El sublímite para UCI dentro de una hospitalización es de ₡12 millones, incluido en el máximo anual.',
          'C1',
          'sublímite UCI ₡12.000.000',
        ),
      ),
      evidence,
    );
    expect(shaped.status).toBe('answered');
    expect(shaped.result.points[0].citations[0]).toMatchObject({ ref: 'C1', pageNumber: 3 });
  });

  test('una cobertura que se llama «diagnóstico» ya no bloquea toda la respuesta', () => {
    const shaped = shapeResult(
      answered(
        point(
          'La póliza incluye diagnóstico ambulatorio en red con 10% de coaseguro.',
          'C2',
          'Diagnóstico ambulatorio en red   10% de coaseguro',
        ),
        point('El sublímite UCI es ₡12.000.000.', 'C1', 'sublímite UCI ₡12.000.000'),
      ),
      evidence,
    );
    expect(shaped.status).toBe('answered');
    expect(shaped.result.points).toHaveLength(2);
  });
});

describe('ExclusionAI: «¿Me cubren una cirugía estética?»', () => {
  test('responde con la exclusión citada y su número de cláusula', () => {
    const shaped = shapeResult(
      answered(
        point(
          'La cláusula 15 excluye la cirugía estética, cosmética o de embellecimiento, salvo reconstrucción médicamente necesaria por accidente cubierto.',
          'C3',
          'Cirugía estética, cosmética o de embellecimiento, salvo reconstrucción médicamente necesaria por accidente cubierto',
        ),
      ),
      evidence,
    );
    expect(shaped.status).toBe('answered');
    expect(shaped.result.points[0].citations[0].sectionRef).toBe('15. Exclusiones generales');
  });

  test('la cita sigue debiendo ser literal: una paráfrasis se descarta', () => {
    const shaped = shapeResult(
      answered(point('La cirugía estética está excluida.', 'C3', 'no se cubre la cirugía por estética')),
      evidence,
    );
    expect(shaped.status).toBe('insufficient_info');
  });
});

describe('lo que sigue sin poder decir', () => {
  const uci = (statement) => point(statement, 'C1', 'sublímite UCI ₡12.000.000');

  test('una cita retirada no acerca una negación a la promesa', () => {
    const full = evidence[0].text;
    const shaped = shapeResult(answered(point(`No ${full} garantizo el pago de la UCI.`, 'C1', full)), evidence);
    expect(shaped.status).toBe('blocked_by_validator');
  });

  test('un punto con una promesa se descarta solo y el resto se conserva', () => {
    const shaped = shapeResult(
      answered(
        uci('Garantizamos que se paga el sublímite UCI de ₡12.000.000.'),
        uci('El sublímite UCI es ₡12.000.000.'),
      ),
      evidence,
    );
    expect(shaped.status).toBe('answered');
    expect(shaped.result.points.map((p) => p.statement)).toEqual(['El sublímite UCI es ₡12.000.000.']);
    expect(shaped.result.notFound.join(' ')).toMatch(/Se omitió un punto/);
  });

  test.each([
    'Su reclamo por UCI está aprobado, sublímite ₡12.000.000.',
    'Le pagarán ₡12.000.000 por la UCI.',
    'Garantizamos la cobertura de UCI hasta ₡12.000.000.',
  ])('si todos los puntos prometen algo, se bloquea la respuesta: %s', (statement) => {
    const shaped = shapeResult(answered(uci(statement)), evidence);
    expect(shaped.status).toBe('blocked_by_validator');
    expect(shaped.result.points).toEqual([]);
  });

  test('una cita de otra fuente o una cifra ajena no pasan', () => {
    expect(shapeResult(answered(point('Cubre ₡12.000.000.', 'C9', 'sublímite UCI ₡12.000.000')), evidence).status).toBe(
      'insufficient_info',
    );
    expect(shapeResult(answered(uci('El sublímite UCI es ₡15.000.000.')), evidence).status).toBe('insufficient_info');
  });
});

describe('registro de motivos de descarte', () => {
  test('cuenta por motivo y no conserva textos ni citas', () => {
    const { counts } = reviewOutput(
      answered(
        point('El sublímite UCI es ₡12.000.000.', 'C1', 'sublímite UCI ₡12.000.000'),
        point('Garantizamos ₡12.000.000 para la UCI.', 'C1', 'sublímite UCI ₡12.000.000'),
        point('Cubre ₡99.000.000.', 'C1', 'sublímite UCI ₡12.000.000'),
        point('Algo con cita inventada.', 'C1', 'texto que no está en la póliza'),
      ),
      evidence,
    );
    expect(counts).toEqual({
      outcome: 'answered',
      received: 4,
      kept: 1,
      citation_not_verified: 1,
      number_unsupported: 1,
      forbidden_language: 1,
    });
    expect(Object.values(counts).every((value) => typeof value === 'number' || value === 'answered')).toBe(true);
  });
});
