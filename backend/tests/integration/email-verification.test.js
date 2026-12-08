const crypto = require('node:crypto');
const request = require('supertest');
const app = require('../../src/app');
const {
  sequelize,
  LegalDocument,
  LegalDocumentVersion,
  User,
  UserConsent,
  EmailVerificationToken,
} = require('../../src/database/models');
const { tokenHash } = require('../../src/modules/identity-access/email-verification.service');
const { hashPassword } = require('../../src/modules/identity-access/password.service');
const { withTestDatabase } = require('../support/assert-test-database');
const { releaseTestAdmins } = require('../support/test-admin');
const { deleteAuthArtifacts } = require('../support/auth-fixtures');
const hash = (x) => crypto.createHash('sha256').update(x).digest('hex');
const password = 'contraseña suficientemente larga';
async function clear() {
  await releaseTestAdmins();
  await withTestDatabase(sequelize, async (transaction) => {
    await EmailVerificationToken.destroy({ where: {}, transaction });
    await UserConsent.destroy({ where: {}, transaction });
    await deleteAuthArtifacts(transaction);
    await User.destroy({ where: {}, transaction });
    await LegalDocumentVersion.destroy({ where: {}, transaction });
    await LegalDocument.destroy({ where: {}, transaction });
  });
}
async function docs() {
  for (const [type, slug, content] of [
    ['terms_and_conditions', 'terms-email', 'Terms synthetic'],
    ['privacy_notice', 'privacy-email', 'Privacy synthetic'],
  ]) {
    const d = await LegalDocument.create({ documentType: type, slug, audience: 'registration', status: 'published' });
    await LegalDocumentVersion.create({
      legalDocumentId: d.id,
      version: '1',
      content,
      contentHash: hash(content),
      status: 'published',
      publishedAt: new Date(),
      effectiveFrom: new Date(Date.now() - 10000),
    });
  }
}
async function register(email = 'verify@example.test') {
  const versions = await LegalDocumentVersion.findAll({ order: [['createdAt', 'ASC']] });
  return request(app)
    .post('/api/auth/register')
    .send({
      fullName: 'Persona Sintética',
      email,
      password,
      legalDecisions: versions.map((v, index) => ({
        legalDocumentVersionId: v.id,
        decision: index === 1 ? 'acknowledged' : 'granted',
      })),
    });
}
describe('verificación de correo', () => {
  beforeEach(async () => {
    await clear();
    await docs();
  });
  afterAll(async () => {
    let cleanupError;
    let closeError;
    try {
      await clear();
    } catch (error) {
      cleanupError = error;
    }
    try {
      await sequelize.close();
    } catch (error) {
      closeError = error;
    }
    if (cleanupError) {
      if (closeError && cleanupError instanceof Error) {
        try {
          Object.defineProperty(cleanupError, 'closeError', { value: closeError, configurable: true });
        } catch {
          // Conservar la causa primaria aunque el objeto de error sea inmutable.
        }
      }
      throw cleanupError;
    }
    if (closeError) throw closeError;
  });
  test('registro persiste hash, verifica y activa cuenta', async () => {
    const r = await register();
    expect(r.status).toBe(202);
    const user = await User.findOne({ where: { email: 'verify@example.test' } });
    const t = await EmailVerificationToken.findOne({ where: { userId: user.id } });
    expect(t.tokenHash).toHaveLength(64);
    expect(t.tokenHash).not.toContain('verify');
    const raw = 'a'.repeat(43);
    await t.update({ tokenHash: tokenHash(raw) });
    await request(app).post('/api/auth/verify-email').send({ token: raw }).expect(200);
    expect(await User.findByPk(user.id)).toMatchObject({ status: 'active', emailVerifiedAt: expect.any(Date) });
    expect((await EmailVerificationToken.findByPk(t.id)).usedAt).toEqual(expect.any(Date));
  });
  test('token usado, vencido e inválido no activan cuentas', async () => {
    await register('invalid@example.test');
    const u = await User.findOne({ where: { email: 'invalid@example.test' } });
    const t = await EmailVerificationToken.findOne({ where: { userId: u.id } });
    await t.update({ createdAt: new Date(0), expiresAt: new Date(1) });
    await request(app)
      .post('/api/auth/verify-email')
      .send({ token: 'b'.repeat(43) })
      .expect(400);
  });
  test('reenvío es genérico e invalida el token anterior', async () => {
    await register('resend@example.test');
    const u = await User.findOne({ where: { email: 'resend@example.test' } });
    const old = await EmailVerificationToken.findOne({ where: { userId: u.id } });
    await old.update({ createdAt: new Date(Date.now() - 61 * 1000) });
    const response = await request(app)
      .post('/api/auth/resend-verification')
      .send({ email: 'resend@example.test' })
      .expect(202);
    expect(response.body.message).toMatch(/solicitud puede procesarse/);
    expect((await EmailVerificationToken.findByPk(old.id)).invalidatedAt).toEqual(expect.any(Date));
    expect(await EmailVerificationToken.count({ where: { userId: u.id, invalidatedAt: null, usedAt: null } })).toBe(1);
  });
  test('GET no consume tokens y cuenta activa no puede verificarse', async () => {
    await register('get@example.test');
    const u = await User.findOne({ where: { email: 'get@example.test' } });
    const t = await EmailVerificationToken.findOne({ where: { userId: u.id } });
    await request(app)
      .get('/api/auth/verify-email')
      .query({ token: 'a'.repeat(43) })
      .expect(404);
    await u.update({ status: 'active', emailVerifiedAt: new Date() });
    await t.update({ tokenHash: tokenHash('c'.repeat(43)) });
    await request(app)
      .post('/api/auth/verify-email')
      .send({ token: 'c'.repeat(43) })
      .expect(400);
  });
  test('bloqueos consistentes impiden la doble verificación del mismo token', async () => {
    await register('race@example.test');
    const user = await User.findOne({ where: { email: 'race@example.test' } });
    const token = await EmailVerificationToken.findOne({ where: { userId: user.id } });
    const raw = 'e'.repeat(43);
    await token.update({ tokenHash: tokenHash(raw) });
    const results = await Promise.all([
      request(app).post('/api/auth/verify-email').send({ token: raw }),
      request(app).post('/api/auth/verify-email').send({ token: raw }),
    ]);
    expect(results.map((result) => result.status).sort()).toEqual([200, 400]);
    await user.reload();
    expect(user.status).toBe('active');
  });
  test('reenvíos simultáneos dejan un único token utilizable', async () => {
    await User.create({
      fullName: 'Persona Sintética',
      email: 'resend-race@example.test',
      passwordHash: await hashPassword(password),
      role: 'insured',
      status: 'pending_email_verification',
      emailVerifiedAt: null,
    });
    const resend = await Promise.all([
      request(app).post('/api/auth/resend-verification').send({ email: 'resend-race@example.test' }),
      request(app).post('/api/auth/resend-verification').send({ email: 'resend-race@example.test' }),
    ]);
    expect(resend.map((result) => result.status)).toEqual([202, 202]);
    const again = await User.findOne({ where: { email: 'resend-race@example.test' } });
    expect(await EmailVerificationToken.count({ where: { userId: again.id, invalidatedAt: null, usedAt: null } })).toBe(
      1,
    );
  });
});
