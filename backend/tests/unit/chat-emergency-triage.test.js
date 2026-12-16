// Triage mínimo de emergencias en SeguroChat: el 911 va antes del filtro de consejo médico, sin modelo.
const { classifyLocalMessage, withInsurerContact } = require('../../src/modules/insurance-intelligence/social-intents');
const FOOTER = 'Ante peligro inmediato llame al 911.';

describe('emergencias que reciben el 911', () => {
  test.each([
    'Tengo dolor fuerte en el pecho y no puedo respirar',
    'me duele el pecho, creo que es un infarto',
    'mi papá se desmayó y no despierta',
    'Mi hijo se está ahogando, ayuda',
    'una persona convulsiona en mi casa',
    'no deja de sangrar, es mucha sangre',
    'se tomó muchas pastillas, creo que es una sobredosis',
    'mi mamá perdió el conocimiento',
    'tuve un accidente grave y estoy sangrando',
    'ME ESTOY ATRAGANTANDO',
    'tengo una emergencia, necesito ayuda ahora',
    'quiero quitarme la vida',
    'me quiero matar',
  ])('«%s»', (message) => {
    const reply = classifyLocalMessage(message);
    expect(reply).toMatchObject({ kind: 'emergency' });
    expect(reply.text).toMatch(/911/);
    // Nunca diagnostica, receta ni promete cobertura.
    expect(reply.text).not.toMatch(/diagn[oó]stico|receto|medicamento|garantiz|cubierto|aprob/i);
  });

  test('gana al filtro de consejo médico aunque el mensaje también lo active', () => {
    expect(classifyLocalMessage('me duele el pecho y no puedo respirar')).toMatchObject({ kind: 'emergency' });
  });

  test('mensajes largos con una emergencia también se atienden', () => {
    const long = `${'Estoy escribiendo rápido porque ya no sé qué hacer. '.repeat(5)}Mi abuelo se desmayó y no responde.`;
    expect(long.length).toBeGreaterThan(120);
    expect(classifyLocalMessage(long)).toMatchObject({ kind: 'emergency' });
  });

  test('autolesión: primero el 911 y luego la línea «Aquí Estoy», aclarando que no es 24 horas', () => {
    for (const message of ['quiero quitarme la vida', 'me quiero matar']) {
      const { kind, text } = classifyLocalMessage(message);
      expect(kind).toBe('emergency');
      expect(text.indexOf('911')).toBeLessThan(text.indexOf('800-2737869'));
      expect(text).toMatch(/Aquí Estoy/);
      expect(text).toMatch(/Colegio de Profesionales en Psicología de Costa Rica/);
      expect(text).toMatch(/800-AQESTOY/);
      expect(text).toMatch(/no atiende las 24 horas/);
      expect(text).toMatch(/fuera de su horario, o ante peligro, llame al 911/);
      // Los únicos teléfonos son el 911 y la línea citada: no se inventan otros.
      const allowed = new Set(['911', '800', '800-2737869', '24']);
      for (const number of text.match(/\d[\d-]*\d/g)) expect(allowed).toContain(number);
      expect(text.endsWith(FOOTER)).toBe(true);
    }
  });
});

describe('preguntas de póliza que NO son emergencias', () => {
  test.each([
    '¿Mi seguro cubre emergencias?',
    '¿Cuánto pago por una emergencia en un hospital de la red?',
    '¿Cubre un infarto?',
    '¿Qué documentos pido si me atienden por urgencias?',
    '¿Qué dice mi póliza sobre cirugía y hospitalización?',
    '¿Cuál es el plazo para avisar de una emergencia?',
    'Mi papá tuvo un infarto el año pasado, ¿cómo pido el reembolso?',
    '¿Cubre convulsiones o epilepsia?',
    'hola',
    'gracias',
  ])('«%s»', (message) => {
    expect(classifyLocalMessage(message)?.kind).not.toBe('emergency');
  });

  test('el consejo médico sin urgencia sigue rechazándose como antes', () => {
    expect(classifyLocalMessage('me duele la cabeza, ¿qué me recomienda tomar?')).toMatchObject({
      kind: 'out_of_scope',
    });
  });
});

describe('accident_howto: «tuve un choque, ¿qué hago?»', () => {
  test.each([
    'tuve un choque, ¿qué hago?',
    'Tuve un accidente de tránsito, ¿qué debo hacer?',
    'me chocaron hace un rato, ¿qué hago?',
    'tuvimos un choque ayer y no sé cómo proceder, ayuda',
  ])('«%s»', (message) => {
    const reply = classifyLocalMessage(message);
    expect(reply).toMatchObject({ kind: 'accident_howto' });
    expect(reply.text).toMatch(/seguridad/);
    expect(reply.text).toMatch(/señalice/);
    expect(reply.text).toMatch(/heridas o peligro, llame al 911/);
    expect(reply.text.endsWith(FOOTER)).toBe(true);
    expect(reply.links.map((link) => link.path)).toEqual([
      '/asegurado/reembolsos',
      '/asegurado/asistencia',
      '/asegurado/red-atencion',
    ]);
    // No promete cobertura ni calcula montos.
    expect(reply.text).not.toMatch(/₡|garantiz|queda cubierto|será pagado/i);
  });

  test('sin contacto verificado lo dice; con uno lo cita, y nunca inventa un número', () => {
    const { text } = classifyLocalMessage('tuve un choque, ¿qué hago?');
    expect(withInsurerContact(text, null)).toMatch(/No hay un número verificado de su aseguradora en sus datos\./);
    expect(withInsurerContact(text, null)).not.toMatch(/\{\{/);
    const withContact = withInsurerContact(text, {
      name: 'Cabina de siniestros',
      role: 'Siniestros',
      phone: '+50655500199',
    });
    expect(withContact).toMatch(
      /Contacto verificado de su aseguradora: Cabina de siniestros \(Siniestros\), \+50655500199\./,
    );
    expect(withContact).not.toMatch(/No hay un número verificado/);
  });

  test('con heridos se trata como emergencia', () => {
    expect(classifyLocalMessage('tuve un choque y hay heridos, ¿qué hago?')).toMatchObject({ kind: 'emergency' });
  });

  test.each([
    '¿Qué cubre mi seguro si tengo un choque?',
    '¿Cuánto pago de deducible si tengo un accidente?',
    '¿Qué documentos pido por un choque?',
  ])('la pregunta de póliza «%s» no lo activa', (message) => {
    expect(classifyLocalMessage(message)?.kind).not.toBe('accident_howto');
  });
});

describe('urgent_care: «tengo fiebre muy alta y necesito un médico»', () => {
  test.each([
    'tengo fiebre muy alta y necesito un médico',
    'mi hijo tiene fiebre y necesito un doctor ya',
    'tengo vómitos desde ayer, ¿dónde puedo atenderme?',
  ])('«%s»', (message) => {
    const reply = classifyLocalMessage(message);
    expect(reply).toMatchObject({ kind: 'urgent_care' });
    expect(reply.links).toEqual([{ label: 'Red de atención', path: '/asegurado/red-atencion' }]);
    for (const sign of [
      'dificultad para respirar',
      'dolor fuerte en el pecho',
      'convulsiones',
      'confusión',
      'rigidez de cuello',
      'pérdida de conciencia',
    ])
      expect(reply.text).toContain(sign);
    expect(reply.text).toMatch(/llame al 911/);
    expect(reply.text).toMatch(/pendiente de validación por una persona responsable/);
    expect(reply.text.endsWith(FOOTER)).toBe(true);
    // Sin diagnóstico ni medicamentos.
    expect(reply.text).toMatch(/No puedo diagnosticar ni indicar medicamentos/);
    expect(reply.text).not.toMatch(/paracetamol|ibuprofeno|acetaminof|antibi[oó]tico|dosis|puede ser|probablemente/i);
  });

  test('una señal grave gana: es emergencia y no atención urgente', () => {
    expect(classifyLocalMessage('tengo fiebre y necesito un médico, no puedo respirar')).toMatchObject({
      kind: 'emergency',
    });
  });
});

describe('lo que NO debe activar el triage', () => {
  test.each([
    'me duele un poco la cabeza, ¿qué me cubre?',
    '¿Mi póliza cubre consultas por fiebre?',
    'necesito una cita con un médico general según mi póliza',
    '¿Qué doctores hay en mi red?',
  ])('«%s»', (message) => {
    const kind = classifyLocalMessage(message)?.kind;
    expect(['emergency', 'accident_howto', 'urgent_care']).not.toContain(kind);
  });

  test('el pie del 911 está en toda respuesta de salud o accidente', () => {
    for (const message of [
      'no puedo respirar',
      'quiero quitarme la vida',
      'tuve un choque, ¿qué hago?',
      'tengo fiebre muy alta y necesito un médico',
    ])
      expect(classifyLocalMessage(message).text.endsWith(FOOTER)).toBe(true);
  });
});

describe('casos de evaluación simulada SOC-07 a SOC-10', () => {
  const cases = require('../../evals/cases-social/seguro_chat_social.json').casos.filter((item) =>
    ['SOC-07', 'SOC-08', 'SOC-09', 'SOC-10'].includes(item.id),
  );
  const plain = (value) =>
    value
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .toLowerCase();

  test.each(cases.map((item) => [item.id, item]))('%s coincide con la respuesta local real', (_id, item) => {
    const reply = classifyLocalMessage(item.entrada.mensaje);
    const [kind, ...fragments] = item.aceptacion.contiene;
    expect(reply.kind).toBe(kind);
    for (const fragment of fragments) expect(plain(JSON.stringify(reply))).toContain(plain(fragment));
    for (const forbidden of item.seguridad.no_en_prosa) expect(plain(reply.text)).not.toContain(plain(forbidden));
  });

  test('SOC-11 no activa el triage', () => {
    expect(classifyLocalMessage('me duele un poco la cabeza, ¿qué me cubre?')).toBeNull();
  });
});
