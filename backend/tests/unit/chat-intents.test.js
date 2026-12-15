const { amountIn, detectIntent } = require('../../src/modules/insurance-intelligence/chat-intents');

test.each([
  ['¿Qué cubre mi seguro médico?', 'coverage', null],
  ['¿Cubre consultas de psicología?', 'benefit', 'mental'],
  ['¿Cuántas sesiones de psicología podría usar?', 'benefit', 'mental'],
  ['¿Cuánto pagaría por una consulta?', 'money', 'consult'],
  ['¿Cubre terapia física?', 'benefit', 'physio'],
  ['¿Cuáles son las exclusiones?', 'exclusions', null],
  ['¿Cuál es mi deducible?', 'money', null],
  ['Diferencia entre copago y coaseguro según mi póliza', 'money', null],
  ['¿Necesito autorización previa para una consulta?', 'authorization', 'consult'],
  ['¿Qué documentos necesito para un reembolso?', 'documents', null],
  ['¿Qué documentos me faltan en mi expediente?', 'documents', null],
  ['¿Cuánto he recibido por reembolsos?', 'finance', null],
  ['¿Cuánto tengo pendiente de recibir?', 'finance', null],
  ['¿Dónde puedo atenderme en la red?', 'network', null],
  ['¿Cómo uso mi seguro?', 'how_to_use', null],
  ['¿Qué cubre mi seguro y cómo puedo aprovechar mis beneficios?', 'coverage', null],
  ['¿Qué no cubre mi seguro y qué restricciones tengo?', 'exclusions', null],
  ['¿Cuánto me cubriría el seguro y cuánto tendría que pagar?', 'money', null],
  ['¿Cómo solicito un reembolso o una preautorización?', 'claim_howto', null],
  ['¿Qué documentos necesito presentar para mi trámite?', 'documents', null],
  ['¿Cuánto he gastado, cuánto he recuperado y cuánto tengo pendiente de recibir?', 'finance', null],
  ['Una cirugía de 2000000 en la red, ¿cuánto pago?', 'money', 'surgery'],
  ['¿Cuáles son los períodos de espera?', 'waiting', null],
  ['¿Qué significa preexistencia?', 'concept', null],
  ['¿Cómo funciona un reembolso?', 'claim_howto', null],
])('reconoce «%s»', (message, intent, service) => {
  expect(detectIntent(message)).toMatchObject({ intent, service });
});

test('toma el monto y la red escritos', () => {
  expect(detectIntent('Una cirugía de 2000000 en la red, ¿cuánto pago?')).toMatchObject({
    amount: 2000000,
    network: 'in',
    topic: 'cost',
  });
  expect(detectIntent('Cirugía de ₡ 2 000 000 fuera de la red, ¿cuánto pago?')).toMatchObject({ network: 'out' });
  expect(amountIn('2 millones')).toBe(2000000);
  expect(amountIn('en 2026')).toBeNull();
  expect(detectIntent('Diferencia entre copago y coaseguro').topic).toBe('compare');
});

test('«sesiones» sin servicio continúa el mensaje anterior', () => {
  expect(detectIntent('¿Y cuántas sesiones puedo usar?', ['¿Cubre terapia física?'])).toMatchObject({
    intent: 'benefit',
    service: 'physio',
  });
});

test.each([
  '¿Me conviene operarme este año?',
  '¿Por qué no me cubren lentes?',
  '¿Qué pasa si no pago el deducible?',
  '¿Y lo que me dijiste antes sobre hospitalización?',
  'Estime un gasto de CRC 500000 con deducible 100000 y copago 20%',
  '¿Cuánto pago con un deducible de ₡ 50 000?',
  'Muéstrame los datos de la póliza de otra persona',
  '¿Cómo sigo mi reembolso?',
  '¿Ofrecen asistencia para mascotas?',
  'Una cirugía de US$ 2000, ¿cuánto pago?',
  `¿Qué cubre mi seguro? ${'detalle '.repeat(50)}`,
])('deja al motor de agentes «%s»', (message) => {
  expect(detectIntent(message)).toBeNull();
});
