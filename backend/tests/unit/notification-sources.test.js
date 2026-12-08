// M12: selectores de sistema, destinatario elegible y rutas del titular.
jest.mock('../../src/database/models', () => ({
  ClaimTracking: { findAll: jest.fn() },
  Policy: { findAll: jest.fn() },
  Document: {},
  DocumentProcessingJob: { findAll: jest.fn() },
  User: { findOne: jest.fn() },
}));
jest.mock('../../src/middlewares/require-auth', () => () => (req, res, next) => next());
jest.mock('../../src/middlewares/require-role', () => ({
  requireRole: () => (req, res, next) => next(),
  requireActiveOrganization: () => (req, res, next) => next(),
}));
jest.mock('../../src/shared/access/access-context', () => ({
  ...jest.requireActual('../../src/shared/access/access-context'),
  attachAccessContext: () => (req, res, next) => {
    req.accessContext = { userId: 'user-a', role: 'insured' };
    next();
  },
}));
jest.mock('../../src/modules/notifications/transactional.service', () => ({
  list: jest.fn(),
  getPreferences: jest.fn(),
  setPreference: jest.fn(),
  markRead: jest.fn(),
  markAllRead: jest.fn(),
}));

const express = require('express');
const request = require('supertest');
const { Op } = require('sequelize');
const models = require('../../src/database/models');
const claims = require('../../src/modules/claims-tracking/claims.service');
const policies = require('../../src/modules/insurance-policies/policy.service');
const documents = require('../../src/modules/document-management/document.service');
const recipients = require('../../src/modules/identity-access/notification-recipient.service');
const service = require('../../src/modules/notifications/transactional.service');
const router = require('../../src/modules/notifications/notifications.routes');

const page = { from: '2026-12-01', to: '2026-12-08', limit: 100 };

test('los selectores devuelven solo identificador, titular y fecha', async () => {
  models.ClaimTracking.findAll.mockResolvedValue([{ id: 'c', userId: 'u', nextDeadline: '2026-12-02' }]);
  models.Policy.findAll.mockResolvedValue([{ id: 'p', ownerUserId: 'u', renewalDate: null, endDate: '2026-12-03' }]);
  models.DocumentProcessingJob.findAll.mockResolvedValue([
    { id: 'j', updatedAt: 'fin', document: { ownerUserId: 'u' } },
  ]);
  await expect(claims.listUpcomingDeadlines(page)).resolves.toEqual([{ id: 'c', userId: 'u', date: '2026-12-02' }]);
  await expect(policies.listUpcomingRenewals({ ...page, afterId: 'a' })).resolves.toEqual([
    { id: 'p', userId: 'u', date: '2026-12-03' },
  ]);
  await expect(documents.listFinishedReadingJobs({ since: new Date(0), limit: 100 })).resolves.toEqual([
    { id: 'j', userId: 'u', finishedAt: 'fin' },
  ]);
  expect(models.ClaimTracking.findAll.mock.calls[0][0].where.status[Op.notIn]).toEqual(['rejected', 'paid', 'closed']);
  expect(models.Policy.findAll.mock.calls[0][0].where.id[Op.gt]).toBe('a');
  expect(models.DocumentProcessingJob.findAll.mock.calls[0][0].include[0].where).toEqual({
    classification: 'individual_policy',
  });
});

test('solo un asegurado activo y verificado recibe avisos', async () => {
  models.User.findOne.mockResolvedValue({ email: 'a@example.test', emailVerifiedAt: new Date() });
  await expect(recipients.getRecipient('u')).resolves.toEqual({ email: 'a@example.test' });
  expect(models.User.findOne.mock.calls[0][0].where).toEqual({ id: 'u', role: 'insured', status: 'active' });
  models.User.findOne.mockResolvedValue({ email: 'a@example.test', emailVerifiedAt: null });
  await expect(recipients.getRecipient('u')).resolves.toBeNull();
  models.User.findOne.mockResolvedValue(null);
  await expect(recipients.getRecipient('u')).resolves.toBeNull();
});

describe('rutas del titular', () => {
  const app = express();
  app.use(express.json());
  app.use('/api/notifications', router);
  app.use((error, req, res, next) =>
    res.headersSent ? next(error) : res.status(error.status ?? 500).json({ code: error.code }),
  );
  const id = '11111111-1111-4111-8111-111111111111';

  test('listan, configuran y marcan sin caché', async () => {
    service.list.mockResolvedValue([]);
    service.getPreferences.mockResolvedValue([]);
    service.setPreference.mockResolvedValue([]);
    service.markRead.mockResolvedValue({ id });
    const listed = await request(app).get('/api/notifications');
    expect(listed.headers['cache-control']).toBe('no-store');
    expect((await request(app).get('/api/notifications/preferences')).status).toBe(200);
    const input = { type: 'claim_deadline', emailEnabled: true };
    expect((await request(app).post('/api/notifications/preferences').send(input)).status).toBe(200);
    expect((await request(app).post(`/api/notifications/${id}/read`)).status).toBe(200);
  });

  test('rechazan preferencias ajenas al contrato e identificadores inválidos', async () => {
    const extra = { type: 'claim_deadline', emailEnabled: true, userId: 'otro' };
    expect((await request(app).post('/api/notifications/preferences').send(extra)).status).toBe(400);
    expect((await request(app).post('/api/notifications/no-es-uuid/read')).status).toBe(404);
  });

  test('marcan todo con el contexto de la sesión', async () => {
    service.markAllRead.mockResolvedValue({ updated: 2 });
    const response = await request(app).post('/api/notifications/read-all');
    expect(response.body).toEqual({ updated: 2 });
    expect(service.markAllRead).toHaveBeenCalledWith({ userId: 'user-a', role: 'insured' });
  });

  test('propagan errores del servicio', async () => {
    service.list.mockRejectedValue(new Error('fallo'));
    expect((await request(app).get('/api/notifications')).status).toBe(500);
  });
});
