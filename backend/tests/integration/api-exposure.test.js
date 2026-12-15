// Exposición contra seguria_test: rol incorrecto en cada ruta, acceso cruzado, consentimiento y
// ausencia de campos sensibles en las respuestas. Proveedor de IA simulado.
process.env.RATE_LIMIT_MAX = '10000';
const request = require('supertest');
const app = require('../../src/app');
const security = require('../../src/config/security');
const models = require('../../src/database/models');
const { createHarness } = require('../../evals/lib/harness');
const { pagesOf } = require('../../evals/lib/fixtures');
const express = require('express');
const errorHandler = require('../../src/middlewares/error-handler');
const { releaseTestAdmins, setTestRole } = require('../support/test-admin');
const { MATRIX, concrete } = require('../support/endpoint-matrix');

jest.setTimeout(120_000);
const harness = createHarness('@exposicion.example.test');
const ORGANIZATION = 'Aseguradora Sintética de Exposición';
const ROLES = ['insured', 'insurer_manager', 'platform_admin'];
// Nombres de campo que nunca deben salir en una respuesta.
const SENSITIVE =
  /"(password|passwordHash|password_hash|tokenHash|token_hash|refreshToken|storageKey|storage_key|signatureHash|contentEncrypted|resultEncrypted|policyNumberEncrypted|policyNumberHash|secret|apiKey)"\s*:/i;
const accounts = {};
let policy;
let organizationId;

// Por nombre: retira también lo que dejara una ejecución interrumpida (base de pruebas).
const removeOrganizations = () =>
  models.sequelize.query('DELETE FROM organizations WHERE name = :name', { replacements: { name: ORGANIZATION } });

beforeAll(async () => {
  await releaseTestAdmins();
  await harness.setup();
  await removeOrganizations();
  accounts.insured = await harness.createAccount('asegurado');
  accounts.intruder = await harness.createAccount('intruso');
  policy = await harness.createPolicy(accounts.insured, pagesOf('base'));
  accounts.platform_admin = await harness.createAccount('administrador');
  setTestRole(accounts.platform_admin.id, 'platform_admin');
  // Gestor con organización activa: sin ella casi todas sus rutas responderían 403 y no se mirarían.
  const organization = await accounts.platform_admin.post('/api/admin/organizations', {
    name: ORGANIZATION,
    legalId: `SINT-EXPO-${Date.now() % 1_000_000}`,
  });
  organizationId = organization.body.organization.id;
  accounts.insurer_manager = await harness.createAccount('gestor');
  const access = await accounts.platform_admin.put(`/api/admin/users/${accounts.insurer_manager.id}/access`, {
    role: 'insurer_manager',
    organizationId,
  });
  expect(access.status).toBe(200);
  await accounts.insurer_manager.login();
});

afterAll(async () => {
  await releaseTestAdmins();
  await harness.cleanup();
  await removeOrganizations();
  await models.sequelize.close();
});

const send = (account, route) => {
  const [method, path] = route.split(' ');
  const probe = account[method.toLowerCase()](concrete(path), method === 'GET' ? undefined : {});
  return probe.set('Origin', security.CORS_ALLOWED_ORIGINS[0]);
};

test('cada ruta restringida rechaza con 403 a los roles no autorizados', async () => {
  const wrong = [];
  let checked = 0;
  for (const [route, { access }] of Object.entries(MATRIX)) {
    if (!Array.isArray(access)) continue;
    for (const role of ROLES.filter((item) => !access.includes(item))) {
      const response = await send(accounts[role], route);
      checked += 1;
      if (response.status !== 403 || !['FORBIDDEN', 'ORGANIZATION_REQUIRED'].includes(response.body.error))
        wrong.push(`${role} ${route} → ${response.status} ${response.body.error}`);
    }
  }
  expect(wrong).toEqual([]);
  expect(checked).toBeGreaterThan(150);
});

test('cada router institucional rechaza otros roles por sí mismo, sin depender del montaje', async () => {
  const routers = [
    require('../../src/modules/organizations/organization.routes').organizationsRouter,
    require('../../src/modules/knowledge/knowledge.routes').organizationKnowledgeRouter,
    require('../../src/modules/insurance-policies/product.routes').organizationRouter,
    require('../../src/modules/assistance/assistance.routes').managerRouter,
  ];
  const token = accounts.intruder.bearer();
  for (const router of routers) {
    const isolated = express().use(express.json()).use(router).use(errorHandler);
    for (const layer of router.stack.filter((item) => item.route)) {
      const [method] = Object.keys(layer.route.methods);
      const response = await request(isolated)[method](concrete(layer.route.path)).set('Authorization', token);
      expect([layer.route.path, response.status, response.body.error]).toEqual([layer.route.path, 403, 'FORBIDDEN']);
    }
  }
});

test('sin consentimiento, ninguna ruta que invoca al modelo funciona; el titular conserva sus derechos', async () => {
  const owner = accounts.insured;
  const target = { policyId: policy.policyId, versionId: policy.versionId };
  const base = `/api/ai/policies/${target.policyId}/versions/${target.versionId}`;
  const conversation = (await owner.post('/api/ai/conversations', target)).body.conversation.id;
  const claim = (
    await owner.post('/api/claims', {
      policyId: target.policyId,
      claimType: 'reimbursement',
      title: 'Reembolso sintético',
      eventDate: '2026-12-01',
      amountRequested: '10.00',
      currency: 'CRC',
    })
  ).body.claim.id;
  await owner.put('/api/privacy/consents/ai_processing', { decision: 'revoked' });
  const runs = await models.AgentRun.count({ where: { userId: owner.id } });
  const attempts = [
    owner.post(`/api/policies/${target.policyId}/versions/${target.versionId}/insights/refresh`, {}),
    owner.post(`/api/policies/${target.policyId}/cost-estimate`, { amount: '10', currency: 'CRC' }),
    owner.post(`/api/claims/${claim}/insights/refresh`, {}),
    owner.post('/api/finance/insights', {}),
    // El consentimiento se comprueba antes de buscar el cálculo: vale cualquier identificador.
    owner.post(`/api/policies/${target.policyId}/cost-calculations/${target.policyId}/explanation`, {}),
    owner.post(`${base}/analysis`, { reprocess: true }),
    owner.post(`${base}/analysis/explanation`, {}),
    owner.post(`${base}/coverage`, { question: '¿Cubre hospitalización?' }),
    owner.post(`${base}/exclusions`, { question: '¿Qué no cubre?' }),
    owner.post(`/api/ai/conversations/${conversation}/messages`, { message: '¿Cubre hospitalización?' }),
  ];
  const responses = await Promise.all(attempts);
  for (const response of responses) expect(response.body.error).toBe('AI_CONSENT_REQUIRED');
  // Exactamente las rutas marcadas como «invoca IA», no solo la misma cantidad.
  const probed = responses.map(({ req }) => `${req.method} ${req.path.split('?')[0]}`);
  const expected = Object.keys(MATRIX).filter((route) => MATRIX[route].model);
  const pattern = (route) => new RegExp(`^${route.replace(/:\w+/g, '[^/]+')}$`);
  expect(expected.filter((route) => !probed.some((item) => pattern(route).test(item)))).toEqual([]);
  expect(probed).toHaveLength(expected.length);
  expect(await models.AgentRun.count({ where: { userId: owner.id } })).toBe(runs);
  // Acceso y supresión de lo propio no dependen del consentimiento.
  expect((await owner.get('/api/ai/memory')).status).toBe(200);
  expect((await owner.delete('/api/ai/memory')).status).toBe(204);
  expect((await owner.delete(`/api/ai/conversations/${conversation}`)).status).toBe(204);
  await owner.put('/api/privacy/consents/ai_processing', { decision: 'granted' });
});

test('otro asegurado recibe 404 en agentes, memoria, páginas y archivos ajenos', async () => {
  const owner = accounts.insured;
  const target = { policyId: policy.policyId, versionId: policy.versionId };
  const base = `/api/ai/policies/${target.policyId}/versions/${target.versionId}`;
  const conversation = (await owner.post('/api/ai/conversations', target)).body.conversation.id;
  await owner.post('/api/ai/coverage', { ...target, question: '¿Qué cobertura tengo por hospitalización?' });
  const [memory] = (await owner.get('/api/ai/memory')).body.memories;
  const { documentId } = await models.PolicyVersion.findByPk(target.versionId);
  const other = accounts.intruder;
  const attempts = [
    other.get(`${base}/analysis`),
    other.post(`${base}/analysis`, {}),
    other.post(`${base}/analysis/confirm`, {}),
    other.get(`${base}/pages/1`),
    other.post('/api/ai/coverage', { ...target, question: '¿Cubre hospitalización?' }),
    other.post('/api/ai/conversations', target),
    other.get(`/api/ai/conversations/${conversation}`),
    other.post(`/api/ai/conversations/${conversation}/messages`, { message: '¿Cubre hospitalización?' }),
    other.delete(`/api/ai/conversations/${conversation}`),
    other.delete(`/api/ai/memory/${memory.id}`),
    other.get(`/api/documents/${documentId}/content`),
    other.get(`/api/policies/${target.policyId}`),
    other.get(`/api/policies/${target.policyId}/versions/${target.versionId}/insights`),
    other.post(`/api/policies/${target.policyId}/versions/${target.versionId}/insights/refresh`, {}),
    other.post(`/api/policies/${target.policyId}/cost-estimate`, { amount: '10', currency: 'CRC' }),
    other.get(`/api/policies/${target.policyId}/cost-estimates`),
    other.get(`/api/finance/insights?policyId=${target.policyId}`),
    other.get(`/api/policies/${target.policyId}/versions/${target.versionId}/content`),
  ];
  for (const response of await Promise.all(attempts)) expect(response.status).toBe(404);
  expect((await other.get('/api/ai/memory')).body.memories).toEqual([]);
  // El gestor y el administrador tampoco acceden al archivo privado.
  expect((await accounts.insurer_manager.get(`/api/documents/${documentId}/content`)).status).toBe(404);
  expect((await accounts.platform_admin.get(`/api/documents/${documentId}/content`)).status).toBe(403);
});

test('ninguna lectura devuelve contraseñas, hashes, claves de almacenamiento ni secretos', async () => {
  const owner = accounts.insured;
  const target = { policyId: policy.policyId, versionId: policy.versionId };
  const conversation = (await owner.post('/api/ai/conversations', target)).body.conversation.id;
  await owner.post(`/api/ai/conversations/${conversation}/messages`, { message: '¿Cubre hospitalización?' });
  const [claim] = (await owner.get('/api/claims')).body.claims;
  const failures = [];
  const leaks = [];
  const inspect = async (role, url) => {
    const response = await accounts[role].get(url);
    // Una lectura rechazada no demuestra nada: se exige que cada una responda.
    if (response.status !== 200) failures.push(`${role} ${url} → ${response.status}`);
    const text = JSON.stringify(response.body);
    if (SENSITIVE.test(text) || /\$2[aby]\$\d{2}\$/.test(text)) leaks.push(`${role} ${url}`);
  };
  // Parámetros obligatorios de algunas consultas.
  const query = {
    '/api/admin/users': `?email=${encodeURIComponent(owner.email)}`,
    '/api/assistance': '?policyType=medical',
    '/api/providers': '?policyType=medical',
  };
  for (const role of ROLES)
    for (const [route, { access }] of Object.entries(MATRIX)) {
      const [method, path] = route.split(' ');
      if (method !== 'GET' || path.includes(':')) continue;
      if (access === 'any' || (Array.isArray(access) && access.includes(role)))
        await inspect(role, `${path}${query[path] ?? ''}`);
    }
  const base = `/api/ai/policies/${target.policyId}/versions/${target.versionId}`;
  for (const url of [
    `/api/policies/${target.policyId}`,
    `/api/claims/${claim.id}`,
    `/api/ai/conversations/${conversation}`,
    `${base}/analysis`,
    `${base}/pages/1`,
    `/api/finance/policies/${target.policyId}/summary`,
  ])
    await inspect('insured', url);
  for (const role of ['insurer_manager', 'platform_admin']) await inspect(role, `/api/organizations/${organizationId}`);
  expect(failures).toEqual([]);
  expect(leaks).toEqual([]);
});

test('recuperación, reenvío e inicio de sesión responden igual exista o no la cuenta', async () => {
  const origin = security.CORS_ALLOWED_ORIGINS[0];
  const pending = await models.User.create({
    fullName: 'Persona Sintética pendiente',
    email: 'pendiente@exposicion.example.test',
    passwordHash: (await models.User.findByPk(accounts.insured.id)).passwordHash,
    role: 'insured',
    status: 'pending_email_verification',
  });
  for (const [path, email] of [
    ['/api/auth/forgot-password', accounts.insured.email],
    ['/api/auth/resend-verification', pending.email],
  ]) {
    const ask = (value) => request(app).post(path).set('Origin', origin).send({ email: value });
    const [existing, missing] = [await ask(email), await ask('nadie@exposicion.example.test')];
    expect([existing.status, missing.status]).toEqual([202, 202]);
    expect(existing.body).toEqual(missing.body);
  }
  const login = (email) =>
    request(app).post('/api/auth/login').set('Origin', origin).send({ email, password: 'Incorrecta sintética 2026' });
  const [existing, missing] = [await login(accounts.insured.email), await login('nadie@exposicion.example.test')];
  expect([existing.status, missing.status]).toEqual([401, 401]);
  expect(existing.body).toEqual(missing.body);
  await models.sequelize.query('DELETE FROM email_verification_tokens WHERE user_id = :id', {
    replacements: { id: pending.id },
  });
  await models.User.destroy({ where: { id: pending.id } });
});
