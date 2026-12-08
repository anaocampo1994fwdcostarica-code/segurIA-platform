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
const { registerInsured } = require('../../src/modules/identity-access/registration.service');
const { withTestDatabase } = require('../support/assert-test-database');
const { releaseTestAdmins } = require('../support/test-admin');
const { deleteAuthArtifacts } = require('../support/auth-fixtures');

const password = 'contraseña suficientemente larga';
const hash = (content) => crypto.createHash('sha256').update(content, 'utf8').digest('hex');

async function createLegalDocument(documentType, slug, content) {
  const document = await LegalDocument.create({ documentType, slug, audience: 'registration', status: 'published' });
  return LegalDocumentVersion.create({
    legalDocumentId: document.id,
    version: 'synthetic-1.0',
    content,
    contentHash: hash(content),
    status: 'published',
    publishedAt: new Date(),
    effectiveFrom: new Date(Date.now() - 60_000),
  });
}

async function legalFixtures() {
  const terms = await createLegalDocument(
    'terms_and_conditions',
    'synthetic-terms',
    'Términos sintéticos para pruebas',
  );
  const privacy = await createLegalDocument('privacy_notice', 'synthetic-privacy', 'Aviso sintético para pruebas');
  return { terms, privacy };
}

async function clearIdentityFixtures() {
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

describe('registro público de asegurados', () => {
  beforeEach(clearIdentityFixtures);
  afterAll(async () => {
    let cleanupError;
    let closeError;
    try {
      await clearIdentityFixtures();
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

  test('publica únicamente documentos sintéticos vigentes aplicables al registro', async () => {
    await legalFixtures();
    const response = await request(app).get('/api/legal-documents/registration').expect(200);
    expect(response.body.documents).toHaveLength(2);
    expect(response.body.documents.map((document) => document.documentType).sort()).toEqual([
      'privacy_notice',
      'terms_and_conditions',
    ]);
    expect(response.body.documents.every((document) => document.required)).toBe(true);
  });

  test('crea asegurado y evidencias legales dentro de una transacción', async () => {
    const { terms, privacy } = await legalFixtures();
    const response = await request(app)
      .post('/api/auth/register')
      .send({
        fullName: 'Persona Sintética',
        email: 'PERSONA@EXAMPLE.TEST',
        password,
        legalDecisions: [
          { legalDocumentVersionId: terms.id, decision: 'granted' },
          { legalDocumentVersionId: privacy.id, decision: 'acknowledged' },
        ],
      })
      .expect(202);
    expect(response.body).toEqual({
      message: 'Si la solicitud puede procesarse, se continuará con el registro de la cuenta.',
    });
    expect(JSON.stringify(response.body)).not.toMatch(/password|hash|token|session/i);
    const user = await User.findOne({ where: { email: 'persona@example.test' } });
    expect(user).toMatchObject({ role: 'insured', status: 'pending_email_verification', emailVerifiedAt: null });
    expect(user.passwordHash).not.toBe(password);
    expect(await UserConsent.count({ where: { userId: user.id } })).toBe(2);
  });

  test('no revela duplicados ni modifica la cuenta existente', async () => {
    const { terms, privacy } = await legalFixtures();
    const payload = {
      fullName: 'Persona Sintética',
      email: 'persona@example.test',
      password,
      legalDecisions: [
        { legalDocumentVersionId: terms.id, decision: 'granted' },
        { legalDocumentVersionId: privacy.id, decision: 'acknowledged' },
      ],
    };
    const first = await request(app).post('/api/auth/register').send(payload).expect(202);
    const user = await User.findOne({ where: { email: payload.email } });
    const originalHash = user.passwordHash;
    const duplicate = await request(app)
      .post('/api/auth/register')
      .send({ ...payload, password: 'otra contraseña suficientemente larga' })
      .expect(202);
    expect(duplicate.body).toEqual(first.body);
    expect(await User.count({ where: { email: payload.email } })).toBe(1);
    expect((await User.findByPk(user.id)).passwordHash).toBe(originalHash);
    expect(await UserConsent.count({ where: { userId: user.id } })).toBe(2);
  });

  test('rechaza asignación masiva, decisiones obligatorias ausentes y documentos no vigentes sin crear cuenta', async () => {
    const { terms } = await legalFixtures();
    const invalid = await request(app)
      .post('/api/auth/register')
      .send({
        fullName: 'Persona Sintética',
        email: 'persona@example.test',
        password,
        role: 'platform_admin',
        legalDecisions: [{ legalDocumentVersionId: terms.id, decision: 'granted' }],
      })
      .expect(400);
    expect(invalid.body.error).toBe('VALIDATION_ERROR');
    const missing = await request(app)
      .post('/api/auth/register')
      .send({
        fullName: 'Persona Sintética',
        email: 'persona@example.test',
        password,
        legalDecisions: [{ legalDocumentVersionId: terms.id, decision: 'granted' }],
      })
      .expect(400);
    expect(missing.body.error).toBe('REQUIRED_LEGAL_DECISION_MISSING');
    expect(await User.count()).toBe(0);
  });

  test('mantiene una sola cuenta ante duplicados concurrentes', async () => {
    const { terms, privacy } = await legalFixtures();
    const payload = {
      fullName: 'Persona Sintética',
      email: 'concurrente@example.test',
      password,
      legalDecisions: [
        { legalDocumentVersionId: terms.id, decision: 'granted' },
        { legalDocumentVersionId: privacy.id, decision: 'acknowledged' },
      ],
    };
    const responses = await Promise.all([registerInsured(payload), registerInsured(payload)]);
    expect(responses[0]).toEqual(responses[1]);
    expect(await User.count({ where: { email: payload.email } })).toBe(1);
  });

  test('falla de forma controlada cuando faltan documentos legales aplicables', async () => {
    await request(app).get('/api/legal-documents/registration').expect(503, {
      error: 'LEGAL_DOCUMENTS_UNAVAILABLE',
      message: 'Los documentos legales de registro no están disponibles',
    });
  });

  test('aplica un límite específico antes de procesar más registros', async () => {
    for (let index = 0; index < 5; index += 1) await request(app).post('/api/auth/register').send({});
    const response = await request(app).post('/api/auth/register').send({});
    expect(response.status).toBe(429);
    expect(response.body).toEqual({
      error: 'REGISTRATION_RATE_LIMITED',
      message: 'Demasiadas solicitudes de registro',
    });
  });
});
