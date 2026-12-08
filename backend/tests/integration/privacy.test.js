// Tarea 1.7: Centro de Privacidad y AccessContext contra seguria_test. Solo datos sintéticos.
const crypto = require('node:crypto');
const { Op } = require('sequelize');
const request = require('supertest');
const app = require('../../src/app');
const security = require('../../src/config/security');
const {
  sequelize,
  LegalDocument,
  LegalDocumentVersion,
  Organization,
  OrganizationMembership,
  PrivacyRequest,
  User,
  UserConsent,
} = require('../../src/database/models');
const { resetAuthRateLimits } = require('../../src/modules/identity-access/auth.routes');
const { hashPassword } = require('../../src/modules/identity-access/password.service');
const { withTestDatabase } = require('../support/assert-test-database');
const { deleteAuthArtifacts } = require('../support/auth-fixtures');
const { createTestUser, releaseTestAdmins } = require('../support/test-admin');

jest.setTimeout(60_000);

const DOMAIN = '@privacy.example.test';
const SLUG = 'sint-privacy-';
const LEGAL_PREFIX = 'SINT-PRIV-';
const ORIGIN = security.CORS_ALLOWED_ORIGINS[0];
const PASSWORD = 'frase sintética de privacidad 2026';
const hash = (content) => crypto.createHash('sha256').update(content, 'utf8').digest('hex');
let passwordHash;

async function clear() {
  await releaseTestAdmins();
  await withTestDatabase(sequelize, async (transaction) => {
    const users = await User.findAll({ where: { email: { [Op.endsWith]: DOMAIN } }, transaction });
    const ids = users.map((row) => row.id);
    await UserConsent.destroy({ where: { userId: ids }, transaction });
    await deleteAuthArtifacts(transaction, ids);
    await User.destroy({ where: { id: ids }, transaction });
    const docs = await LegalDocument.findAll({ where: { slug: { [Op.startsWith]: SLUG } }, transaction });
    await LegalDocumentVersion.destroy({ where: { legalDocumentId: docs.map((d) => d.id) }, transaction });
    await LegalDocument.destroy({ where: { id: docs.map((d) => d.id) }, transaction });
    const orgs = await Organization.findAll({ where: { legalId: { [Op.startsWith]: LEGAL_PREFIX } }, transaction });
    await Organization.destroy({ where: { id: orgs.map((o) => o.id) }, transaction });
  });
}

async function legal(documentType) {
  const content = `Documento sintético ${documentType}`;
  const document = await LegalDocument.create({
    documentType,
    slug: `${SLUG}${documentType}`,
    audience: 'registration',
    status: 'published',
  });
  return LegalDocumentVersion.create({
    legalDocumentId: document.id,
    version: 'synthetic-1.7',
    content,
    contentHash: hash(content),
    status: 'published',
    publishedAt: new Date(),
    effectiveFrom: new Date(Date.now() - 60_000),
  });
}

async function createUser(local, role = 'insured', organizationId = null) {
  const user = await createTestUser(User, {
    fullName: `Persona Sintética ${local}`,
    email: `${local}${DOMAIN}`,
    passwordHash,
    role,
    status: 'active',
    emailVerifiedAt: new Date(),
  });
  if (organizationId) await OrganizationMembership.create({ userId: user.id, organizationId });
  return user;
}

const tokens = {};
async function token(local) {
  if (!tokens[local]) {
    const res = await request(app)
      .post('/api/auth/login')
      .set('Origin', ORIGIN)
      .send({ email: `${local}${DOMAIN}`, password: PASSWORD });
    expect(res.status).toBe(200);
    tokens[local] = res.body.accessToken;
  }
  return tokens[local];
}
const call = async (method, path, local, body) => {
  const req = request(app)
    [method](path)
    .set('Authorization', `Bearer ${await token(local)}`);
  return body === undefined ? req : req.send(body);
};

let users;
let versions;
beforeAll(async () => {
  passwordHash = await hashPassword(PASSWORD);
  await clear();
  await resetAuthRateLimits();
  const org = await Organization.create({ name: 'Aseguradora Sintética Privacidad', legalId: `${LEGAL_PREFIX}A` });
  versions = {
    terms: await legal('terms_and_conditions'),
    notice: await legal('privacy_notice'),
    specific: await legal('specific_consent'),
  };
  users = {
    ana: await createUser('ana'),
    beto: await createUser('beto'),
    manager: await createUser('gestor', 'insurer_manager', org.id),
    admin: await createUser('admin', 'platform_admin'),
  };
  await UserConsent.bulkCreate([
    {
      userId: users.ana.id,
      legalDocumentVersionId: versions.terms.id,
      purpose: 'terms_and_conditions',
      decision: 'granted',
    },
    {
      userId: users.ana.id,
      legalDocumentVersionId: versions.notice.id,
      purpose: 'privacy_notice',
      decision: 'presented',
    },
  ]);
});
afterAll(async () => {
  await clear();
  await sequelize.close();
});

describe('acceso a datos propios', () => {
  test('el asegurado consulta solo sus datos, con respuesta minimizada', async () => {
    const res = await call('get', '/api/privacy/me', 'ana');
    expect(res.status).toBe(200);
    expect(res.headers['cache-control']).toBe('no-store');
    expect(res.body.account).toEqual({
      id: users.ana.id,
      fullName: 'Persona Sintética ana',
      email: `ana${DOMAIN}`,
      role: 'insured',
      status: 'active',
      emailVerifiedAt: expect.any(String),
      createdAt: expect.any(String),
    });
    expect(JSON.stringify(res.body)).not.toMatch(/passwordHash|password_hash|\$2[aby]\$/);
    expect(res.body.consents.current.map((c) => c.purpose).sort()).toEqual(['privacy_notice', 'terms_and_conditions']);
    expect(JSON.stringify(res.body)).not.toContain(users.beto.id);
  });

  test('los parámetros enviados por el cliente no cambian el titular', async () => {
    const res = await call('get', `/api/privacy/me?userId=${users.beto.id}`, 'ana');
    expect(res.body.account.id).toBe(users.ana.id);
  });

  test('exportación descargable en JSON', async () => {
    const res = await call('get', '/api/privacy/export', 'ana');
    expect(res.status).toBe(200);
    expect(res.headers['content-disposition']).toContain('attachment');
    expect(res.body).toMatchObject({ format: 'seguria.personal-data.v2', account: { id: users.ana.id } });
  });

  test('rectificación del nombre con esquema estricto', async () => {
    const ok = await call('patch', '/api/privacy/me', 'ana', { fullName: '  Ana Sintética Corregida ' });
    expect(ok.status).toBe(200);
    expect(ok.body.account.fullName).toBe('Ana Sintética Corregida');
    for (const body of [{ fullName: 'Ana', role: 'platform_admin' }, { email: `x${DOMAIN}` }, { fullName: 'a' }, {}]) {
      expect((await call('patch', '/api/privacy/me', 'ana', body)).status).toBe(400);
    }
    expect((await User.findByPk(users.ana.id)).role).toBe('insured');
  });
});

describe('restricciones por rol', () => {
  test.each(['manager', 'admin'])('%s no accede al Centro de Privacidad de asegurados', async (who) => {
    const local = who === 'manager' ? 'gestor' : 'admin';
    for (const path of ['/api/privacy/me', '/api/privacy/export', '/api/privacy/requests', '/api/privacy/consents']) {
      expect((await call('get', path, local)).status).toBe(403);
    }
  });

  test('sin autenticación: 401', async () => {
    expect((await request(app).get('/api/privacy/me')).status).toBe(401);
    expect((await request(app).get('/api/admin/privacy-requests')).status).toBe(401);
  });
});

describe('consentimiento específico (append-only)', () => {
  test('otorgar, repetir (idempotente) y revocar sin borrar la evidencia', async () => {
    expect((await call('put', '/api/privacy/consents/specific_consent', 'beto', { decision: 'revoked' })).status).toBe(
      409,
    );
    const granted = await call('put', '/api/privacy/consents/specific_consent', 'beto', { decision: 'granted' });
    expect(granted.status).toBe(200);
    expect(granted.body.consent).toMatchObject({
      purpose: 'specific_consent',
      decision: 'granted',
      documentVersion: 'synthetic-1.7',
    });
    await call('put', '/api/privacy/consents/specific_consent', 'beto', { decision: 'granted' });
    const revoked = await call('put', '/api/privacy/consents/specific_consent', 'beto', { decision: 'revoked' });
    expect(revoked.body.consent.decision).toBe('revoked');
    const list = await call('get', '/api/privacy/consents', 'beto');
    expect(list.body.history.map((c) => c.decision)).toEqual(['granted', 'revoked']);
    expect(list.body.current).toEqual([expect.objectContaining({ purpose: 'specific_consent', decision: 'revoked' })]);
  });

  test('no se aceptan versiones ni finalidades del cliente', async () => {
    const body = { decision: 'granted', legalDocumentVersionId: versions.terms.id };
    expect((await call('put', '/api/privacy/consents/specific_consent', 'beto', body)).status).toBe(400);
    expect(
      (await call('put', '/api/privacy/consents/terms_and_conditions', 'beto', { decision: 'revoked' })).status,
    ).toBe(404);
  });
});

describe('solicitudes de derechos', () => {
  test('crear, impedir duplicados abiertos y cancelar la propia', async () => {
    const created = await call('post', '/api/privacy/requests', 'ana', { requestType: 'deletion' });
    expect(created.status).toBe(201);
    expect(created.body.request).toMatchObject({ requestType: 'deletion', status: 'received' });
    expect(created.body.request.userId).toBeUndefined();
    expect((await call('post', '/api/privacy/requests', 'ana', { requestType: 'deletion' })).status).toBe(409);
    for (const body of [
      { requestType: 'consent_revocation' },
      { requestType: 'deletion', userId: users.beto.id },
      {},
    ]) {
      expect((await call('post', '/api/privacy/requests', 'ana', body)).status).toBe(400);
    }
    const cancelled = await call('post', `/api/privacy/requests/${created.body.request.id}/cancel`, 'ana');
    expect(cancelled.body.request.status).toBe('cancelled');
    expect((await call('post', `/api/privacy/requests/${created.body.request.id}/cancel`, 'ana')).status).toBe(409);
    // Una solicitud de eliminación nunca borra la cuenta.
    expect(await User.findByPk(users.ana.id)).not.toBeNull();
  });

  test('IDOR: la solicitud de otro asegurado responde 404', async () => {
    const { body } = await call('post', '/api/privacy/requests', 'beto', { requestType: 'access' });
    expect((await call('post', `/api/privacy/requests/${body.request.id}/cancel`, 'ana')).status).toBe(404);
    expect((await call('post', '/api/privacy/requests/no-uuid/cancel', 'ana')).status).toBe(404);
    const mine = await call('get', '/api/privacy/requests', 'ana');
    expect(mine.body.requests.map((r) => r.id)).not.toContain(body.request.id);
  });

  test('administración: solo metadatos y transiciones válidas; el gestor no accede', async () => {
    const { body } = await call('post', '/api/privacy/requests', 'ana', { requestType: 'export' });
    const id = body.request.id;
    expect((await call('get', '/api/admin/privacy-requests', 'gestor')).status).toBe(403);
    expect((await call('get', '/api/admin/privacy-requests', 'ana')).status).toBe(403);
    const list = await call('get', '/api/admin/privacy-requests?status=received', 'admin');
    expect(list.status).toBe(200);
    const item = list.body.requests.find((r) => r.id === id);
    expect(Object.keys(item).sort()).toEqual([
      'createdAt',
      'id',
      'requestType',
      'resolvedAt',
      'status',
      'updatedAt',
      'userId',
    ]);
    expect(JSON.stringify(list.body)).not.toContain(DOMAIN);
    expect((await call('get', '/api/admin/privacy-requests?status=x', 'admin')).status).toBe(400);
    expect((await call('patch', `/api/admin/privacy-requests/${id}`, 'admin', { status: 'completed' })).status).toBe(
      409,
    );
    expect(
      (await call('patch', `/api/admin/privacy-requests/${id}`, 'admin', { status: 'in_review' })).body.request.status,
    ).toBe('in_review');
    const done = await call('patch', `/api/admin/privacy-requests/${id}`, 'admin', { status: 'completed' });
    expect(done.body.request).toMatchObject({ status: 'completed', resolvedAt: expect.any(String) });
    expect((await PrivacyRequest.findByPk(id)).handledByUserId).toBe(users.admin.id);
    expect(
      (await call('patch', `/api/admin/privacy-requests/${crypto.randomUUID()}`, 'admin', { status: 'in_review' }))
        .status,
    ).toBe(404);
  });
});
