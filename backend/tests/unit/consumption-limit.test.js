// El límite por minuto no frena una emergencia en el chat, pero sigue aplicando a todo lo demás.
jest.mock('../../src/config/env', () => ({ AI_RATE_LIMIT_PER_MINUTE: 2 }));

const express = require('express');
const request = require('supertest');
const { consumption, consumptionChat } = require('../../src/modules/insurance-intelligence/consumption-limit');

function app() {
  const server = express();
  server.use(express.json());
  server.use((req, _res, next) => {
    req.auth = { userId: 'usuario-sintetico' };
    next();
  });
  server.post('/chat', consumptionChat, (req, res) => res.json({ ok: true }));
  server.post('/otro', consumption, (req, res) => res.json({ ok: true }));
  return server;
}
const send = (server, path, message) => request(server).post(path).send({ message });

test('en el chat, una emergencia no cuenta ni se bloquea aunque el límite esté agotado', async () => {
  const server = app();
  for (let i = 0; i < 2; i += 1) expect((await send(server, '/chat', 'hola, ¿qué cubre mi seguro?')).status).toBe(200);
  expect((await send(server, '/chat', 'una pregunta más sobre mi póliza')).status).toBe(429);
  for (const message of ['no puedo respirar', 'quiero quitarme la vida', 'tuve un choque, ¿qué hago?'])
    expect((await send(server, '/chat', message)).status).toBe(200);
});

test('en otras rutas con límite, un mensaje de emergencia no esquiva la cuota', async () => {
  const server = app();
  for (let i = 0; i < 2; i += 1) expect((await send(server, '/otro', 'no puedo respirar')).status).toBe(200);
  expect((await send(server, '/otro', 'no puedo respirar')).status).toBe(429);
});
