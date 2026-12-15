// RF-17 / HU-17 contra seguria_test: baja completa, rechazos, concurrencia y fallos parciales.
// Datos y PDF sintéticos; correo e IA simulados o deshabilitados.
const fs = require('node:fs/promises');
const path = require('node:path');
const { Op, QueryTypes } = require('sequelize');
const request = require('supertest');
const app = require('../../src/app');
const security = require('../../src/config/security');
const models = require('../../src/database/models');
const aiSeeder = require('../../src/database/seeders/20261209000001-synthetic-ai-content');
const { hashPassword } = require('../../src/modules/identity-access/password.service');
const { resetAuthRateLimits } = require('../../src/modules/identity-access/auth.routes');
const deletion = require('../../src/modules/identity-access/account-deletion.service');
const storage = require('../../src/modules/document-management/document-storage.service');
const { withTestDatabase } = require('../support/assert-test-database');
const { deleteAuthArtifacts } = require('../support/auth-fixtures');
const { createSyntheticPdf } = require('../support/synthetic-pdf');
const { createTestUser, setTestRole, releaseTestAdmins } = require('../support/test-admin');

jest.setTimeout(60_000);
const DOMAIN = '@baja.example.test';
const PASSWORD = 'Frase sintética para la baja 2026';
const CONFIRMATION = 'ELIMINAR MI CUENTA';
const ORIGIN = security.CORS_ALLOWED_ORIGINS[0];
// Tablas que conservan la referencia a la cuenta anonimizada, con motivo documentado (ADR 0027).
const RETAINED = ['audit_logs', 'privacy_requests', 'user_consents', 'user_roles'];
const created = [];
let passwordHash;

async function createUser(local, role = 'insured') {
  const user = await createTestUser(models.User, {
    fullName: `Persona Sintética ${local}`,
    email: `${local}${DOMAIN}`,
    passwordHash,
    role,
    status: 'active',
    emailVerifiedAt: new Date(),
  });
  created.push(user.id);
  return user;
}

async function session(local) {
  const agent = request.agent(app);
  const response = await agent
    .post('/api/auth/login')
    .set('Origin', ORIGIN)
    .send({ email: `${local}${DOMAIN}`, password: PASSWORD });
  expect(response.status).toBe(200);
  const { accessToken, csrfToken } = response.body;
  const bearer = (call) => call.set('Authorization', `Bearer ${accessToken}`);
  return {
    agent,
    accessToken,
    csrfToken,
    post: (url, body) => bearer(agent.post(url)).send(body),
    put: (url, body) => bearer(agent.put(url)).send(body),
    upload: (url) => bearer(agent.post(url)),
    remove: ({ password = PASSWORD, confirmation = CONFIRMATION, origin = ORIGIN, csrf = csrfToken, extra } = {}) => {
      const call = bearer(agent.post('/api/auth/account/delete')).set('Origin', origin);
      if (csrf) call.set('x-csrf-token', csrf);
      return call.send({ password, confirmation, ...extra });
    },
  };
}

/** Filas que aún apuntan al usuario en cualquier columna de referencia a personas. */
async function remainingReferences(userId) {
  const columns = await models.sequelize.query(
    `SELECT table_name AS "table", column_name AS "column" FROM information_schema.columns
      WHERE table_schema = current_schema() AND column_name ~ '(^|_)user_id$|^verified_by$'`,
    { type: QueryTypes.SELECT },
  );
  const found = [];
  for (const { table, column } of columns) {
    const [row] = await models.sequelize.query(
      `SELECT count(*)::int AS n FROM "${table}" WHERE "${column}" = :userId`,
      {
        replacements: { userId },
        type: QueryTypes.SELECT,
      },
    );
    if (row.n > 0) found.push(table);
  }
  return [...new Set(found)].sort();
}

const countActions = (userId, action) => models.AuditLog.count({ where: { actorUserId: userId, action } });
const exists = (key) =>
  fs.access(path.join(storage.STORAGE_ROOT, key)).then(
    () => true,
    () => false,
  );

async function clear() {
  await releaseTestAdmins();
  const people = await models.User.findAll({
    where: { email: { [Op.endsWith]: DOMAIN } },
    attributes: ['id'],
  });
  const userIds = [...new Set([...created, ...people.map((row) => row.id)])];
  // Cuentas que una prueba fallida dejó sin borrar: la propia baja limpia sus datos.
  await models.User.update({ status: 'pending_deletion' }, { where: { id: userIds, status: 'active' } });
  await deletion.resumePendingDeletions();
  await withTestDatabase(models.sequelize, async (transaction) => {
    await models.UserConsent.destroy({ where: { userId: userIds }, transaction });
    await deleteAuthArtifacts(transaction, userIds);
    await models.User.destroy({ where: { id: userIds }, transaction });
  });
}

beforeAll(async () => {
  passwordHash = await hashPassword(PASSWORD);
  await clear();
  await models.sequelize.transaction((transaction) => aiSeeder.apply(models.sequelize, transaction));
});
beforeEach(async () => {
  await resetAuthRateLimits();
});
afterAll(async () => {
  await clear();
  await models.sequelize.close();
});

test('rechaza sin sesión, origen ajeno, CSRF ausente, contraseña o confirmación erróneas', async () => {
  const user = await createUser('rechazos');
  const other = await createUser('ajeno');
  const own = await session('rechazos');

  expect((await request(app).post('/api/auth/account/delete').set('Origin', ORIGIN).send({})).status).toBe(401);
  expect((await own.remove({ origin: 'https://ajeno.example.test' })).status).toBe(403);
  expect((await own.remove({ csrf: null })).body.error).toBe('CSRF_INVALID');
  const wrong = await own.remove({ password: 'otra contraseña incorrecta' });
  expect(wrong.status).toBe(403);
  expect(wrong.body.error).toBe('REAUTHENTICATION_FAILED');
  expect((await own.remove({ confirmation: 'sí' })).status).toBe(400);
  // El cuerpo no admite identificadores: no hay forma de apuntar a otra cuenta.
  expect((await own.remove({ extra: { userId: other.id } })).status).toBe(400);

  await user.reload();
  await other.reload();
  expect([user.status, other.status]).toEqual(['active', 'active']);
  expect(await countActions(user.id, 'account.deletion.reauth_denied')).toBe(1);
});

test('baja completa: borra datos y archivos, revoca accesos y anonimiza sin tocar a terceros', async () => {
  const fetchSpy = jest.spyOn(global, 'fetch');
  const user = await createUser('completa');
  const other = await createUser('testigo');
  const own = await session('completa');
  const witness = await session('testigo');

  await own.put('/api/privacy/consents/ai_processing', { decision: 'granted' }).expect(200);
  const upload = (client, policyNumber) =>
    client
      .upload('/api/policies')
      .field('policyType', 'medical')
      .field('policyNumber', policyNumber)
      .field('currency', 'CRC')
      .attach('file', createSyntheticPdf('Poliza sintetica para la baja.'), {
        filename: 'poliza.pdf',
        contentType: 'application/pdf',
      })
      .expect(201);
  const policy = (await upload(own, 'SINT-BAJA-001')).body.policy;
  const witnessPolicy = (await upload(witness, 'SINT-BAJA-002')).body.policy;
  const { id: policyId, versionId } = policy;
  await own.post(`/api/policies/${policyId}/versions/${versionId}/confirm`, {}).expect(200);
  await models.ExtractedClause.create({
    policyVersionId: versionId,
    clauseType: 'requirement',
    title: 'Factura original',
    sectionRef: 'Sintético 1',
    pageNumber: 1,
    extractedValue: 'Requisito sintético: factura original.',
    confirmedAt: new Date(),
  });
  // ADR 0033: el histórico (cláusula sustituida y su cita) también es del titular y se borra con la baja.
  const superseded = await models.ExtractedClause.create({
    policyVersionId: versionId,
    clauseType: 'coverage',
    title: 'Cobertura anterior',
    pageNumber: 1,
    extractedValue: 'Cobertura sintética anterior.',
    confirmedAt: new Date(),
    supersededAt: new Date(),
  });
  const interaction = await models.AiInteraction.create({
    userId: user.id,
    agent: 'coverage_ai',
    policyId,
    policyVersionId: versionId,
    promptVersion: 'sintetica-1',
    status: 'answered',
    isSimulated: true,
  });
  await models.AiCitation.create({
    aiInteractionId: interaction.id,
    extractedClauseId: superseded.id,
    quotedFragment: 'Cobertura sintética anterior.',
  });
  const witnessClause = await models.ExtractedClause.create({
    policyVersionId: witnessPolicy.versionId,
    clauseType: 'coverage',
    title: 'Cobertura del testigo',
    pageNumber: 1,
    extractedValue: 'Cobertura sintética del testigo.',
    confirmedAt: new Date(),
    supersededAt: new Date(),
  });
  const claim = await own.post('/api/claims', {
    policyId,
    claimType: 'reimbursement',
    title: 'Reembolso sintético',
    eventDate: '2026-12-01',
    amountRequested: '120.00',
    currency: 'CRC',
  });
  expect(claim.status).toBe(201);
  const document = await own
    .upload('/api/documents')
    .field('category', 'personal_private')
    .attach('file', createSyntheticPdf('Respaldo privado sintetico.'), {
      filename: 'respaldo.pdf',
      contentType: 'application/pdf',
    })
    .expect(201);
  expect(document.body.document.id).toBeDefined();
  const attached = await own.post(`/api/claims/${claim.body.claim.id}/documents`, {
    documentId: document.body.document.id,
  });
  expect(attached.status).toBeLessThan(300);
  await own.post('/api/ai/conversations', { policyId, versionId }).expect(201);
  await models.NotificationPreference.create({ userId: user.id, type: 'policy_renewal', emailEnabled: false });
  await own.post('/api/privacy/requests', { requestType: 'access' }).expect(201);

  const keys = await models.Document.findAll({ where: { ownerUserId: user.id }, attributes: ['storageKey'] });
  expect(keys.length).toBeGreaterThanOrEqual(2);
  expect(await remainingReferences(user.id)).toEqual(
    expect.arrayContaining([
      'claim_trackings',
      'claim_tracking_documents',
      'documents',
      'policies',
      'chat_conversations',
      'auth_sessions',
    ]),
  );

  const response = await own.remove();
  expect(response.status).toBe(200);
  expect(response.body).toEqual({ status: 'completed', notice: 'disabled' });
  expect(response.headers['set-cookie'].join(';')).toContain('Expires=Thu, 01 Jan 1970');

  expect(await remainingReferences(user.id)).toEqual(RETAINED);
  expect(await models.ExtractedClause.count({ where: { policyVersionId: versionId } })).toBe(0);
  expect(await models.AiCitation.count({ where: { extractedClauseId: superseded.id } })).toBe(0);
  expect(await models.ExtractedClause.count({ where: { id: witnessClause.id } })).toBe(1);
  for (const { storageKey } of keys) expect(await exists(storageKey)).toBe(false);
  await user.reload();
  expect(user).toMatchObject({ status: 'deleted', fullName: 'Cuenta eliminada', passwordHash: '!' });
  expect(user.email).toMatch(/^deleted-[0-9a-f-]{36}@invalid\.invalid$/);
  const requests = await models.PrivacyRequest.findAll({ where: { userId: user.id }, order: [['requestType', 'ASC']] });
  expect(requests.map((r) => [r.requestType, r.status])).toEqual([
    ['access', 'cancelled'],
    ['deletion', 'completed'],
  ]);

  // Acceso revocado: access token, refresh y credenciales anteriores.
  await request(app).get('/api/auth/me').set('Authorization', `Bearer ${own.accessToken}`).expect(401);
  await own.agent.post('/api/auth/refresh').set('Origin', ORIGIN).set('x-csrf-token', own.csrfToken).expect(401);
  await request(app)
    .post('/api/auth/login')
    .set('Origin', ORIGIN)
    .send({ email: `completa${DOMAIN}`, password: PASSWORD })
    .expect(401);

  // El testigo queda intacto.
  expect(await models.Policy.count({ where: { ownerUserId: other.id } })).toBe(1);
  await request(app).get('/api/auth/me').set('Authorization', `Bearer ${witness.accessToken}`).expect(200);

  expect(await countActions(user.id, 'account.deletion.completed')).toBe(1);
  expect(await countActions(user.id, 'account.deletion.notice')).toBe(1);
  const trail = JSON.stringify(await models.AuditLog.findAll({ where: { actorUserId: user.id }, raw: true }));
  expect(trail).not.toContain('completa@');
  expect(trail).not.toContain(PASSWORD);
  expect(trail).not.toContain('SINT-BAJA-001');
  expect(fetchSpy).not.toHaveBeenCalled();
});

test('dos solicitudes simultáneas producen un solo efecto y un solo aviso', async () => {
  const user = await createUser('doble');
  const own = await session('doble');
  const results = await Promise.all([own.remove(), own.remove()]);
  expect(results.map((r) => r.status).sort()).toEqual([200, 401]);
  expect(await countActions(user.id, 'account.deletion.completed')).toBe(1);
  expect(await countActions(user.id, 'account.deletion.notice')).toBe(1);
});

test('si fallan los archivos queda pendiente, sin acceso ni escrituras, y se reanuda', async () => {
  const user = await createUser('parcial');
  const own = await session('parcial');
  await own
    .upload('/api/documents')
    .field('category', 'personal_private')
    .attach('file', createSyntheticPdf('Archivo que falla al borrar.'), {
      filename: 'falla.pdf',
      contentType: 'application/pdf',
    })
    .expect(201);
  jest.spyOn(storage, 'remove').mockRejectedValueOnce(Object.assign(new Error('EPERM'), { code: 'EPERM' }));

  const response = await own.remove();
  expect(response.status).toBe(202);
  expect(response.body).toEqual({ status: 'pending' });
  await user.reload();
  expect(user.status).toBe('pending_deletion');
  expect(await models.Document.count({ where: { ownerUserId: user.id } })).toBe(1);
  await request(app).get('/api/auth/me').set('Authorization', `Bearer ${own.accessToken}`).expect(401);
  await expect(
    models.NotificationPreference.create({ userId: user.id, type: 'policy_renewal', emailEnabled: true }),
  ).rejects.toMatchObject({ original: { code: 'SG001' } });
  expect(await countActions(user.id, 'account.deletion.failed')).toBe(1);

  expect(await deletion.resumePendingDeletions()).toEqual([{ status: 'completed', notice: 'disabled' }]);
  expect(await deletion.completeDeletion(user.id)).toEqual({ status: 'completed', notice: 'not_sent' });
  expect(await models.Document.count({ where: { ownerUserId: user.id } })).toBe(0);
  await user.reload();
  expect(user.status).toBe('deleted');
});

test('gestor puede darse de baja; la única cuenta administradora no', async () => {
  const manager = await createUser('gestora', 'insurer_manager');
  expect((await (await session('gestora')).remove()).status).toBe(200);
  await manager.reload();
  expect(manager.status).toBe('deleted');

  const admin = await createUser('unica-admin', 'platform_admin');
  expect(await models.User.count({ where: { role: 'platform_admin', status: 'active' } })).toBe(1);
  const response = await (await session('unica-admin')).remove();
  expect(response.status).toBe(409);
  expect(response.body.error).toBe('LAST_PLATFORM_ADMIN');
  await admin.reload();
  expect(admin.status).toBe('active');
  setTestRole(admin.id, 'insured');
});
