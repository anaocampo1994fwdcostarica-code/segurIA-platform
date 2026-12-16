// Triage mínimo de emergencias en SeguroChat: el 911 va antes del filtro de consejo médico, sin modelo.
const { classifyLocalMessage } = require('../../src/modules/insurance-intelligence/social-intents');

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

  test('el mensaje de autolesión no ofrece teléfonos que no sean el 911', () => {
    const { text } = classifyLocalMessage('quiero quitarme la vida');
    expect(text.match(/\d[\d\s-]*\d/g)).toEqual(['911']);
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
