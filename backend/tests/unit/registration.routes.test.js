jest.mock('../../src/modules/identity-access/registration.controller', () => ({
  listRegistrationDocuments: (req, res) => res.status(200).json({ documents: [] }),
  register: (req, res) => res.status(202).json({ message: 'generic' }),
}));
jest.mock('../../src/modules/identity-access/email-verification.controller', () => ({
  verify: (req, res) => res.status(200).json({ message: 'verified' }),
  resend: (req, res) => res.status(202).json({ message: 'accepted' }),
}));

const express = require('express');
const request = require('supertest');
const { authRouter, legalDocumentsRouter } = require('../../src/modules/identity-access/registration.routes');

describe('rutas de registro', () => {
  test('montan documentos y registro con contratos públicos', async () => {
    const app = express();
    app.use(express.json());
    app.use('/api/legal-documents', legalDocumentsRouter);
    app.use('/api/auth', authRouter);
    await request(app).get('/api/legal-documents/registration').expect(200, { documents: [] });
    await request(app).post('/api/auth/register').send({}).expect(202, { message: 'generic' });
  });

  test('limita el sexto intento sin usar el correo como clave', async () => {
    const app = express();
    app.use(express.json());
    app.use('/api/auth', authRouter);
    for (let index = 0; index < 4; index += 1) await request(app).post('/api/auth/register').send({}).expect(202);
    await request(app).post('/api/auth/register').send({}).expect(429, {
      error: 'REGISTRATION_RATE_LIMITED',
      message: 'Demasiadas solicitudes de registro',
    });
  });

  test.each([
    ['/api/auth/verify-email', 200, 10, 'VERIFICATION_RATE_LIMITED'],
    ['/api/auth/resend-verification', 202, 3, 'RESEND_RATE_LIMITED'],
  ])('%s aplica su propio límite y responde 429 genérico', async (path, ok, limit, code) => {
    const app = express();
    app.use(express.json());
    app.use('/api/auth', authRouter);
    for (let index = 0; index < limit; index += 1) await request(app).post(path).send({}).expect(ok);
    const limited = await request(app).post(path).send({}).expect(429);
    expect(limited.body.error).toBe(code);
    expect(JSON.stringify(limited.body)).not.toMatch(/@|token/i);
  });
});
