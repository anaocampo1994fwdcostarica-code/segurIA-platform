// Arnés sintético sobre la aplicación REAL (HTTP con supertest) y seguria_test. Lo comparten el
// ejecutor de evaluaciones y las pruebas de concurrencia. El entorno debe estar cargado ANTES de
// requerir este módulo.
// ADR 0034: las evaluaciones miden cada agente por separado; el vaciado automático en segundo plano
// mezclaría sus llamadas al proveedor con las del caso en curso.
process.env.AGENT_JOBS_ENABLED = 'false';
const request = require('supertest');
const { Op } = require('sequelize');
const app = require('../../src/app');
const security = require('../../src/config/security');
const models = require('../../src/database/models');
const { hashPassword } = require('../../src/modules/identity-access/password.service');
const storage = require('../../src/modules/document-management/document-storage.service');
const seeder = require('../../src/database/seeders/20261209000001-synthetic-ai-content');
const { createPolicyPdf } = require('../../scripts/synthetic-policy-pdf');
const { uniquePdf } = require('../../scripts/unique-pdf');
const { isLegacyAgentRoute, legacyAgentCall } = require('../../tests/support/legacy-agent-calls');
const { withTestDatabase } = require('../../tests/support/assert-test-database');
const { deleteAuthArtifacts } = require('../../tests/support/auth-fixtures');

const PASSWORD = 'Frase sintética de evaluación 2026';
const ORIGIN = security.CORS_ALLOWED_ORIGINS[0];

function check(response, expected, what) {
  if (response.status !== expected)
    throw new Error(`Preparación «${what}» falló: ${response.status} ${response.body?.error ?? ''}`);
  return response.body;
}

function createHarness(domain) {
  if (!/^@[a-z0-9-]+\.example\.test$/.test(domain)) throw new Error('El dominio debe ser sintético (example.test)');
  const { sequelize, User } = models;
  let passwordHash;
  let policies = 0;
  // Una cuenta dada de baja pierde su correo: se limpia también por identificador.
  const created = new Set();

  async function cleanup() {
    await withTestDatabase(sequelize, async (transaction) => {
      const found = await User.findAll({
        where: { email: { [Op.endsWith]: domain } },
        attributes: ['id'],
        transaction,
      });
      const userIds = [...new Set([...created, ...found.map((row) => row.id)])];
      if (!userIds.length) return;
      const where = { userId: userIds };
      await models.AgentMemory.destroy({ where, transaction });
      await models.AgentRun.destroy({ where, transaction });
      const claims = await models.ClaimTracking.findAll({ where, attributes: ['id'], transaction });
      const claimIds = claims.map((row) => row.id);
      for (const model of [models.ClaimRequirement, models.ClaimTrackingStep])
        await model.destroy({ where: { claimTrackingId: claimIds }, transaction });
      await models.ClaimTracking.destroy({ where: { id: claimIds }, transaction });
      await models.ChatConversation.destroy({ where, transaction });
      await models.AiInteraction.destroy({ where, transaction });
      await models.PersonalExpense.destroy({ where, transaction });
      const owned = await models.Policy.findAll({ where: { ownerUserId: userIds }, transaction });
      await models.PolicyVersion.destroy({ where: { policyId: owned.map((p) => p.id) }, transaction });
      await models.Policy.destroy({ where: { ownerUserId: userIds }, transaction });
      const docs = await models.Document.findAll({ where: { uploadedByUserId: userIds }, transaction });
      for (const doc of docs) await storage.remove(doc.storageKey).catch(() => {});
      await models.DocumentProcessingJob.destroy({ where: { documentId: docs.map((d) => d.id) }, transaction });
      await models.Document.destroy({ where: { id: docs.map((d) => d.id) }, transaction });
      await models.UserConsent.destroy({ where, transaction });
      await deleteAuthArtifacts(transaction, userIds);
      await User.destroy({ where: { id: userIds }, transaction });
    });
  }

  async function setup() {
    await cleanup();
    passwordHash = await hashPassword(PASSWORD);
    await sequelize.transaction((transaction) => seeder.apply(sequelize, transaction));
  }

  /** Cuenta asegurada sintética con consentimiento de IA. */
  async function createAccount(name) {
    const email = `${name}${domain}`;
    const user = await User.create({
      fullName: `Persona Sintética ${name}`,
      email,
      passwordHash,
      role: 'insured',
      status: 'active',
      emailVerifiedAt: new Date(),
    });
    created.add(user.id);
    let token;
    const auth = (call) => call.set('Authorization', `Bearer ${token}`);
    const ctx = Object.freeze({ userId: user.id, role: 'insured', organizationId: null });
    const account = {
      id: user.id,
      email,
      ctx,
      // ADR 0034: las rutas HTTP por agente se retiraron; esas llamadas invocan el servicio del agente.
      get: (url) => (isLegacyAgentRoute('get', url) ? legacyAgentCall(ctx, 'get', url) : auth(request(app).get(url))),
      post: (url, body) =>
        isLegacyAgentRoute('post', url)
          ? legacyAgentCall(ctx, 'post', url, body)
          : auth(request(app).post(url)).send(body),
      put: (url, body) => auth(request(app).put(url)).send(body),
      patch: (url, body) => auth(request(app).patch(url)).send(body),
      delete: (url) => auth(request(app).delete(url)),
      upload: (url) => auth(request(app).post(url)),
      bearer: () => `Bearer ${token}`,
      async login() {
        const response = await request(app)
          .post('/api/auth/login')
          .set('Origin', ORIGIN)
          .send({ email, password: PASSWORD });
        token = check(response, 200, 'inicio de sesión').accessToken;
      },
      /** Baja de cuenta con el flujo real (sesión, CSRF y confirmación). */
      async closeAccount() {
        const browser = request.agent(app);
        const session = await browser.post('/api/auth/login').set('Origin', ORIGIN).send({ email, password: PASSWORD });
        return browser
          .post('/api/auth/account/delete')
          .set('Authorization', `Bearer ${session.body.accessToken}`)
          .set('Origin', ORIGIN)
          .set('x-csrf-token', session.body.csrfToken)
          .send({ password: PASSWORD, confirmation: 'ELIMINAR MI CUENTA' });
      },
    };
    await account.login();
    check(await account.put('/api/privacy/consents/ai_processing', { decision: 'granted' }), 200, 'consentimiento');
    return account;
  }

  /** Póliza ficticia propia; con `analyze` queda leída y confirmada. */
  async function createPolicy(account, pages, { analyze = true } = {}) {
    policies += 1;
    const created = await account
      .upload('/api/policies')
      .field('policyType', 'medical')
      .field('policyNumber', `SINT-EV-${Date.now() % 1_000_000}-${policies}`)
      .field('startDate', '2026-01-01')
      .attach('file', uniquePdf(createPolicyPdf(pages)), { filename: 'sintetica.pdf', contentType: 'application/pdf' });
    const { policy } = check(created, 201, 'crear póliza');
    const target = { policyId: policy.id, versionId: policy.versionId };
    const base = `/api/ai/policies/${target.policyId}/versions/${target.versionId}`;
    if (!analyze) return { ...target, base };
    check(await account.post(`${base}/analysis`, {}), 200, 'analizar póliza');
    const analysis = await account.get(`${base}/analysis`);
    if (analysis.body.status === 'needs_review') {
      check(await account.post(`${base}/analysis/confirm`, {}), 200, 'confirmar cláusulas');
      const version = `/api/policies/${target.policyId}/versions/${target.versionId}/confirm`;
      check(await account.post(version, {}), 200, 'confirmar versión');
    }
    return { ...target, base, clauses: analysis.body.clauses };
  }

  return { app, models, cleanup, createAccount, createPolicy, setup };
}

module.exports = { check, createHarness };
