// Biblioteca «Mis documentos» por HTTP contra seguria_test. Datos 100 % sintéticos.
process.env.AGENT_JOBS_ENABLED = 'false';
process.env.RATE_LIMIT_MAX = '10000';

const { createHash, randomUUID } = require('node:crypto');
const { existsSync } = require('node:fs');
const fs = require('node:fs/promises');
const { Op } = require('sequelize');
const request = require('supertest');
const { PDFDocument } = require('pdf-lib');

const app = require('../../src/app');
const security = require('../../src/config/security');
const models = require('../../src/database/models');
const { hashPassword } = require('../../src/modules/identity-access/password.service');
const storage = require('../../src/modules/document-management/document-storage.service');
const { withTestDatabase } = require('../support/assert-test-database');
const { deleteAuthArtifacts } = require('../support/auth-fixtures');
const { createSyntheticPdf } = require('../support/synthetic-pdf');
const { uniquePdf } = require('../../scripts/unique-pdf');
const { createSyntheticJpeg, createSyntheticPng } = require('../support/synthetic-image');
const { createTestUser, releaseTestAdmins } = require('../support/test-admin');
const { resetAuthRateLimits } = require('../../src/modules/identity-access/auth.routes');
const libraryRouter = require('../../src/modules/document-library/library.routes');

jest.setTimeout(90_000);

const DOMAIN = '@biblioteca.example.test';
const ORG_PREFIX = 'SINT-BIBLIO-';
const PASSWORD = 'Frase completamente sintética 2026';
const ORIGIN = security.CORS_ALLOWED_ORIGINS[0];
const PDF = 'application/pdf';
const LIB = '/api/document-library';

const originals = {
  pdf: createSyntheticPdf('Factura sintetica', 2),
  png: createSyntheticPng(40, 20),
  jpg: createSyntheticJpeg(),
};
const sha = (buffer) => createHash('sha256').update(buffer).digest('hex');

let tokens;
let users;
let claimId;
let foreignClaimId;
let invoiceType;
let ids; // [pdf, png, jpg] del titular

const binary = (response, callback) => {
  const chunks = [];
  response.on('data', (chunk) => chunks.push(chunk));
  response.on('end', () => callback(null, Buffer.concat(chunks)));
};
const bearer = (who, call) => (who ? call.set('Authorization', `Bearer ${tokens[who]}`) : call);
const get = (who, url) => bearer(who, request(app).get(url));
const post = (who, url, body) => bearer(who, request(app).post(url)).send(body);
const patch = (who, url, body) => bearer(who, request(app).patch(url)).send(body);
const del = (who, url) => bearer(who, request(app).delete(url));
const download = (who, id) => get(who, `/api/documents/${id}/content`).buffer(true).parse(binary);
const upload = (who, buffer, filename, contentType, fields = {}) => {
  const call = bearer(who, request(app).post(LIB));
  for (const [key, value] of Object.entries(fields)) call.field(key, value);
  return call.attach('file', buffer, { filename, contentType });
};
const storedFiles = async () =>
  existsSync(storage.STORAGE_ROOT) ? (await fs.readdir(storage.STORAGE_ROOT)).sort() : [];

const single = (documentId, position, rotation = 0, included = true) => ({
  documentId,
  position,
  pages: [{ sourcePage: 1, position: 0, included, rotation }],
});
const pdfEntry = (documentId, position) => ({
  documentId,
  position,
  pages: [
    { sourcePage: 2, position: 0, included: true, rotation: 90 },
    { sourcePage: 1, position: 1, included: false, rotation: 0 },
  ],
});
const manifest = () => ({
  schemaVersion: 1,
  documents: [single(ids[1], 0, 90), pdfEntry(ids[0], 1), single(ids[2], 2)],
});

async function clear() {
  await releaseTestAdmins();
  await withTestDatabase(models.sequelize, async (transaction) => {
    const people = await models.User.findAll({
      where: { [Op.or]: [{ email: { [Op.endsWith]: DOMAIN } }, { id: Object.values(users ?? {}) }] },
      attributes: ['id'],
      transaction,
    });
    const userIds = people.map((row) => row.id);
    const claims = await models.ClaimTracking.findAll({ where: { userId: userIds }, attributes: ['id'], transaction });
    const claimIds = claims.map((row) => row.id);
    await models.DocumentConsolidation.destroy({ where: { userId: userIds }, transaction });
    await models.ClaimExpedientVersion.destroy({ where: { claimTrackingId: claimIds }, transaction });
    await models.ClaimRequirementEvidence.destroy({ where: { claimTrackingId: claimIds }, transaction });
    await models.ClaimTrackingDocument.destroy({ where: { claimTrackingId: claimIds }, transaction });
    await models.ClaimRequirement.destroy({ where: { claimTrackingId: claimIds }, transaction });
    await models.ClaimTrackingStep.destroy({ where: { claimTrackingId: claimIds }, transaction });
    await models.ClaimTracking.destroy({ where: { id: claimIds }, transaction });
    const policies = await models.Policy.findAll({ where: { ownerUserId: userIds }, attributes: ['id'], transaction });
    const policyIds = policies.map((row) => row.id);
    await models.PolicyVersion.destroy({ where: { policyId: policyIds }, transaction });
    await models.Policy.destroy({ where: { id: policyIds }, transaction });
    const docs = await models.Document.findAll({
      where: { uploadedByUserId: userIds },
      attributes: ['id', 'storageKey'],
      transaction,
    });
    const docIdList = docs.map((row) => row.id);
    for (const row of docs) await storage.remove(row.storageKey).catch(() => {});
    await models.DocumentProcessingJob.destroy({ where: { documentId: docIdList }, transaction });
    await models.Document.destroy({ where: { id: docIdList }, transaction });
    await models.UserConsent.destroy({ where: { userId: userIds }, transaction });
    await deleteAuthArtifacts(transaction, userIds);
    await models.User.destroy({ where: { id: userIds, status: { [Op.ne]: 'deleted' } }, transaction });
    const orgs = await models.Organization.findAll({
      where: { legalId: { [Op.startsWith]: ORG_PREFIX } },
      attributes: ['id'],
      transaction,
    });
    const orgIds = orgs.map((row) => row.id);
    await models.OrganizationMembership.destroy({ where: { organizationId: orgIds }, transaction });
    await models.Organization.destroy({ where: { id: orgIds }, transaction });
  });
}

async function createClaim(who, number) {
  const policy = await bearer(who, request(app).post('/api/policies'))
    .field('policyType', 'medical')
    .field('policyNumber', number)
    .field('currency', 'CRC')
    .field('premiumAmount', '100.00')
    .attach('file', uniquePdf(createSyntheticPdf('Poliza sintetica')), { filename: 'poliza.pdf', contentType: PDF });
  expect(policy.status).toBe(201);
  const claim = await post(who, '/api/claims', {
    policyId: policy.body.policy.id,
    claimType: 'reimbursement',
    title: `Reembolso sintético ${number}`,
    eventDate: '2026-12-01',
    amountRequested: '50.00',
    currency: 'CRC',
    externalReference: `REF-${number}`,
  });
  expect(claim.status).toBe(201);
  return claim.body.claim.id;
}

// Documento propio nuevo con contenido único (no repite el sha256 de otros).
async function fresh(who, label, fields = {}) {
  const response = await upload(who, createSyntheticPdf(`${label} ${randomUUID()}`), 'x.pdf', PDF, fields);
  expect(response.status).toBe(201);
  return response.body.document;
}

beforeAll(async () => {
  await clear();
  resetAuthRateLimits?.();
  const passwordHash = await hashPassword(PASSWORD);
  const organization = await models.Organization.create({
    name: 'Aseguradora sintética biblioteca',
    legalId: `${ORG_PREFIX}A`,
  });
  users = {};
  tokens = {};
  for (const [key, role, organizationId] of [
    ['owner', 'insured'],
    ['other', 'insured'],
    ['solo', 'insured'],
    ['leaving', 'insured'],
    ['manager', 'insurer_manager', organization.id],
    ['admin', 'platform_admin'],
  ]) {
    const user = await createTestUser(models.User, {
      fullName: `Persona Sintética ${key}`,
      email: `${key}${DOMAIN}`,
      passwordHash,
      role,
      status: 'active',
      emailVerifiedAt: new Date(),
    });
    users[key] = user.id;
    if (organizationId) await models.OrganizationMembership.create({ userId: user.id, organizationId });
    const login = await request(app)
      .post('/api/auth/login')
      .set('Origin', ORIGIN)
      .send({ email: `${key}${DOMAIN}`, password: PASSWORD });
    expect(login.status).toBe(200);
    tokens[key] = login.body.accessToken;
  }
  invoiceType = (
    await models.CatalogItem.findOne({ where: { catalogCode: 'document_type', organizationId: null, code: 'invoice' } })
  ).id;
  claimId = await createClaim('owner', 'SINT-BIBLIO-001');
  foreignClaimId = await createClaim('other', 'SINT-BIBLIO-002');
});

afterAll(async () => {
  await clear();
  await models.sequelize.close();
});

describe('carga y validación', () => {
  test('sube PDF, PNG y JPEG con nombre y categoría opcionales, sin guardar el nombre del dispositivo', async () => {
    const pdf = await upload('owner', originals.pdf, 'diagnostico-confidencial.pdf', PDF, {
      displayName: 'Factura clínica',
      docCategory: 'factura',
    });
    const png = await upload('owner', originals.png, 'foto.png', 'image/png');
    const jpg = await upload('owner', originals.jpg, 'foto.jpg', 'image/jpeg', { docCategory: 'otro' });
    expect([pdf.status, png.status, jpg.status]).toEqual([201, 201, 201]);
    ids = [pdf.body.document.id, png.body.document.id, jpg.body.document.id];
    expect(pdf.body.duplicateOf).toBeNull();
    expect(pdf.body.document).toMatchObject({
      displayName: 'Factura clínica',
      docCategory: 'factura',
      mimeType: PDF,
      pageCount: 2,
      sha256: sha(originals.pdf),
      isConsolidated: false,
      claims: [],
    });
    expect(png.body.document).toMatchObject({ pageCount: 1, docCategory: null, mimeType: 'image/png' });
    expect(jpg.body.document).toMatchObject({ pageCount: 1, docCategory: 'otro' });
    // Sin nombre: etiqueta derivada de la fecha, nunca el nombre del dispositivo ni el interno.
    expect(png.body.document.displayName).toMatch(/^Documento \d{1,2} \S+/);
    expect(png.body.document.displayName).not.toMatch(/documento-[0-9a-f]{8}/);
    expect(JSON.stringify([pdf.body, png.body, jpg.body])).not.toMatch(/confidencial|foto\.(png|jpg)|storageKey/);
    for (const response of [pdf, png, jpg]) expect(response.headers['cache-control']).toBe('no-store');
    const rows = await models.Document.findAll({ where: { id: ids } });
    for (const row of rows) {
      expect(row).toMatchObject({ ownerUserId: users.owner, classification: 'personal_private' });
      expect(sha(await storage.read(row.storageKey))).toBe(row.sha256);
    }
  });

  test('un duplicado por contenido no se bloquea: se informa duplicateOf', async () => {
    const again = await upload('owner', originals.png, 'otra.png', 'image/png');
    expect(again.status).toBe(201);
    expect(again.body.duplicateOf).toBe(ids[1]);
    expect((await del('owner', `${LIB}/${again.body.document.id}`)).status).toBe(200);
  });

  test('rechaza GIF, PDF falso, PDF dañado, campos inválidos y más de 15 MB sin dejar rastro', async () => {
    const files = await storedFiles();
    const count = await models.Document.count({ where: { ownerUserId: users.owner } });
    const gif = await upload(
      'owner',
      Buffer.from('GIF89a\x01\x00\x01\x00\x00\x00\x00;', 'binary'),
      'a.gif',
      'image/gif',
    );
    expect([gif.status, gif.body.error]).toEqual([400, 'UNSUPPORTED_DOCUMENT_TYPE']);
    const fake = await upload('owner', Buffer.from('esto es solo texto, no un PDF real'), 'a.pdf', PDF);
    expect(fake.status).toBe(400);
    const broken = await upload('owner', Buffer.from('%PDF-1.4\nbasura sin estructura ni trailer'), 'b.pdf', PDF);
    expect([broken.status, broken.body.error]).toEqual([400, 'INVALID_PDF_CONTENT']);
    const fakePng = await upload('owner', Buffer.from('texto que dice ser imagen'), 'c.png', 'image/png');
    expect(fakePng.status).toBe(400);
    const badCategory = await upload('owner', originals.png, 'd.png', 'image/png', { docCategory: 'consolidado' });
    expect([badCategory.status, badCategory.body.error]).toEqual([400, 'INVALID_DOCUMENT_INPUT']);
    const badName = await upload('owner', originals.png, 'd.png', 'image/png', { displayName: '‮///' });
    expect([badName.status, badName.body.error]).toEqual([400, 'INVALID_DOCUMENT_INPUT']);
    const none = await bearer('owner', request(app).post(LIB)).field('displayName', 'x');
    expect(none.status).toBe(400);
    const big = await upload('owner', Buffer.alloc(15 * 1024 * 1024 + 16, 1), 'big.png', 'image/png');
    expect([big.status, big.body.error, big.body.message]).toEqual([
      413,
      'FILE_TOO_LARGE',
      'El archivo supera el límite de 15 MB',
    ]);
    expect(await storedFiles()).toEqual(files);
    expect(await models.Document.count({ where: { ownerUserId: users.owner } })).toBe(count);
  });

  test('la biblioteca llena responde 409 LIBRARY_FULL', async () => {
    expect(await models.Document.count({ where: { ownerUserId: users.leaving } })).toBe(0);
    await models.Document.bulkCreate(
      Array.from({ length: 200 }, () => ({
        classification: 'personal_private',
        ownerUserId: users.leaving,
        category: 'personal_private',
        storageKey: `${randomUUID()}.pdf`,
        originalFilename: 'documento-relleno.pdf',
        mimeType: PDF,
        sizeBytes: 10,
        sha256: sha(randomUUID()),
        uploadedByUserId: users.leaving,
      })),
    );
    const full = await upload('leaving', originals.png, 'x.png', 'image/png');
    expect([full.status, full.body.error]).toEqual([409, 'LIBRARY_FULL']);
    await models.Document.destroy({ where: { ownerUserId: users.leaving } });
  });
});

describe('lectura, filtros y aislamiento', () => {
  test('lista solo lo propio, con total, paginación y filtros validados', async () => {
    const list = await get('owner', LIB);
    expect(list.status).toBe(200);
    expect(list.headers['cache-control']).toBe('no-store');
    expect(list.body.total).toBe(list.body.documents.length);
    expect(list.body.documents.map((item) => item.id)).toEqual(expect.arrayContaining(ids));
    expect(JSON.stringify(list.body)).not.toMatch(/storageKey|storage_key|ownerUserId/);
    expect((await get('other', LIB)).body).toEqual({ documents: [], total: 0 });
    const page = await get('owner', `${LIB}?limit=1&offset=1`);
    expect([page.body.documents.length, page.body.total]).toEqual([1, list.body.total]);
    for (const query of [
      'limit=0',
      'limit=201',
      'offset=-1',
      'category=xx',
      'claimId=no',
      `q=${'a'.repeat(81)}`,
      'x=1',
    ]) {
      const bad = await get('owner', `${LIB}?${query}`);
      expect([query, bad.status, bad.body.error]).toEqual([query, 400, 'INVALID_FILTER']);
    }
  });

  test('otro asegurado recibe 404 en detalle, edición, borrado, asociación y consolidación', async () => {
    const target = `${LIB}/${ids[0]}`;
    const attempts = [
      get('other', target),
      patch('other', target, { displayName: 'Robado' }),
      del('other', target),
      post('other', `${target}/associate`, { claimId: foreignClaimId }),
      post('other', `${LIB}/consolidate`, { generationKey: randomUUID(), manifest: manifest() }),
      get('other', `${LIB}/no-es-uuid`),
      patch('owner', `${LIB}/no-es-uuid`, { displayName: 'x' }),
    ];
    for (const response of await Promise.all(attempts)) {
      expect(response.status).toBe(404);
      expect(response.body.error).toBe('NOT_FOUND');
    }
    expect((await get('owner', `${LIB}/${randomUUID()}`)).status).toBe(404);
    expect((await models.Document.findByPk(ids[0])).displayName).toBe('Factura clínica');
  });

  test('un documento de póliza (individual_policy) no aparece, y da 404 al consolidar o asociar', async () => {
    const policyDocument = await models.Document.findOne({
      where: { ownerUserId: users.owner, classification: 'individual_policy' },
    });
    expect(policyDocument).not.toBeNull();
    const list = await get('owner', LIB);
    expect(list.body.documents.map((item) => item.id)).not.toContain(policyDocument.id);
    expect((await get('owner', `${LIB}/${policyDocument.id}`)).status).toBe(404);
    expect((await patch('owner', `${LIB}/${policyDocument.id}`, { displayName: 'x' })).status).toBe(404);
    expect((await del('owner', `${LIB}/${policyDocument.id}`)).status).toBe(404);
    const consolidate = await post('owner', `${LIB}/consolidate`, {
      generationKey: randomUUID(),
      manifest: { schemaVersion: 1, documents: [single(policyDocument.id, 0)] },
    });
    expect(consolidate.status).toBe(404);
    const associate = await post('owner', `${LIB}/${policyDocument.id}/associate`, { claimId });
    expect(associate.status).toBe(404);
    expect(await models.Document.count({ where: { id: policyDocument.id } })).toBe(1);
  });

  test('filtros q (con % y _ literales), category y claimId', async () => {
    const percent = await fresh('owner', 'filtro', { displayName: 'Cobro 100%_real' });
    const plain = await fresh('owner', 'filtro', { displayName: 'Cobro 100xreal' });
    const names = async (query) => (await get('owner', `${LIB}?${query}`)).body.documents.map((item) => item.id);
    expect(await names(`q=${encodeURIComponent('100%_')}`)).toEqual([percent.id]);
    expect(await names(`q=${encodeURIComponent('COBRO 100')}`)).toEqual(expect.arrayContaining([percent.id, plain.id]));
    expect(await names(`q=${encodeURIComponent('%')}`)).toEqual([percent.id]);
    expect(await names(`q=${encodeURIComponent('_')}`)).toEqual([percent.id]);
    expect(await names(`q=${encodeURIComponent('\\')}`)).toEqual([]);
    expect(await names('category=factura')).toEqual(expect.arrayContaining([ids[0]]));
    expect(await names('category=factura')).not.toContain(ids[2]);
    expect(await names('category=otro')).toContain(ids[2]);
    expect((await post('owner', `${LIB}/${percent.id}/associate`, { claimId })).status).toBe(200);
    expect(await names(`claimId=${claimId}`)).toEqual([percent.id]);
    expect(await names(`claimId=${foreignClaimId}`)).toEqual([]);
    expect((await get('other', `${LIB}?claimId=${claimId}`)).body.total).toBe(0);
    await models.ClaimTrackingDocument.destroy({ where: { documentId: [percent.id] } });
    for (const doc of [percent, plain]) expect((await del('owner', `${LIB}/${doc.id}`)).status).toBe(200);
  });
});

describe('edición y nombres maliciosos', () => {
  test('PATCH valida el cuerpo, restablece con null y protege la categoría consolidado', async () => {
    const doc = await fresh('owner', 'edicion');
    const invalid = [
      {},
      { foo: 1 },
      { docCategory: 'consolidado' },
      { docCategory: 'x' },
      { displayName: '' },
      { displayName: 'y'.repeat(121) },
      { displayName: '‮///' },
    ];
    for (const body of invalid) {
      const response = await patch('owner', `${LIB}/${doc.id}`, body);
      expect([JSON.stringify(body), response.status, response.body.error]).toEqual([
        JSON.stringify(body),
        400,
        'INVALID_DOCUMENT_UPDATE',
      ]);
    }
    const named = await patch('owner', `${LIB}/${doc.id}`, { displayName: 'Receta mayo', docCategory: 'receta' });
    expect(named.body.document).toMatchObject({ displayName: 'Receta mayo', docCategory: 'receta' });
    const reset = await patch('owner', `${LIB}/${doc.id}`, { displayName: null, docCategory: null });
    expect(reset.body.document.displayName).toMatch(/^Documento \d/);
    expect(reset.body.document.docCategory).toBeNull();
    expect((await del('owner', `${LIB}/${doc.id}`)).status).toBe(200);
  });

  test('un nombre con CRLF, comillas y caracteres bidi se sanea y la descarga usa una cabecera segura', async () => {
    const doc = await fresh('owner', 'malicioso');
    const evil = 'Ñandú \r\nSet-Cookie: a=b "informe"\\ ‮fdp.exe';
    const renamed = await patch('owner', `${LIB}/${doc.id}`, { displayName: evil });
    expect(renamed.status).toBe(200);
    const saved = renamed.body.document.displayName;
    expect(saved).not.toMatch(/[\r\n"\\‮]/u);
    expect(saved.startsWith('Ñandú')).toBe(true);
    const response = await download('owner', doc.id);
    expect(response.status).toBe(200);
    const header = response.headers['content-disposition'];
    expect(header).toMatch(/^attachment; filename="[\x20-\x7e]+\.pdf"; filename\*=UTF-8''[A-Za-z0-9%._-]+$/);
    expect(header).toContain('%C3%91and%C3%BA');
    expect(header).not.toMatch(/[\r\n‮]/u);
    expect(response.headers['set-cookie']).toBeUndefined();
    expect(sha(response.body)).toBe(doc.sha256);
    expect((await del('owner', `${LIB}/${doc.id}`)).status).toBe(200);
  });
});

describe('asociación a trámites y borrado', () => {
  test('asociar es idempotente, se ve en el reembolso y un trámite ajeno da 404', async () => {
    const doc = await fresh('owner', 'asociar');
    const url = `${LIB}/${doc.id}/associate`;
    expect((await post('owner', url, {})).status).toBe(400);
    expect((await post('owner', url, { claimId: foreignClaimId })).status).toBe(404);
    expect((await post('owner', url, { claimId: randomUUID() })).status).toBe(404);
    expect((await post('owner', `${LIB}/${randomUUID()}/associate`, { claimId })).status).toBe(404);
    expect((await patch('owner', `${LIB}/${doc.id}`, { displayName: 'Factura asociada' })).status).toBe(200);
    const first = await post('owner', url, { claimId, documentTypeItemId: invoiceType });
    const second = await post('owner', url, { claimId });
    expect([first.status, second.status]).toEqual([200, 200]);
    expect(second.body.document.claims).toEqual([
      {
        id: claimId,
        reference: 'REF-SINT-BIBLIO-001',
        careLabel: 'Reembolso sintético SINT-BIBLIO-001',
        statusLabel: 'En preparación',
      },
    ]);
    expect(await models.ClaimTrackingDocument.count({ where: { claimTrackingId: claimId, documentId: doc.id } })).toBe(
      1,
    );
    const expedient = await get('owner', `/api/claims/${claimId}/expedient`);
    expect(expedient.body.expedient.documents.map((item) => item.id)).toContain(doc.id);
    const claim = await get('owner', `/api/claims/${claimId}`);
    expect(claim.body.claim.documents.map((item) => item.id)).toContain(doc.id);
    // En el reembolso se ve el nombre elegido en la biblioteca, no el genérico `documento-xxxx`.
    expect(expedient.body.expedient.documents.find((item) => item.id === doc.id).filename).toBe('Factura asociada');
    expect(claim.body.claim.documents.find((item) => item.id === doc.id).filename).toBe('Factura asociada');
    expect((await get('other', `/api/claims/${claimId}/expedient`)).status).toBe(404);
    // En uso: 409 con el trámite.
    const blocked = await del('owner', `${LIB}/${doc.id}`);
    expect([blocked.status, blocked.body.error]).toEqual([409, 'DOCUMENT_IN_USE']);
    expect(blocked.body.detalles.claims).toEqual([{ id: claimId, reference: 'REF-SINT-BIBLIO-001' }]);
    expect(await models.Document.count({ where: { id: doc.id } })).toBe(1);
    // Desvinculado, ya se puede borrar.
    expect((await del('owner', `/api/claims/${claimId}/expedient/documents/${doc.id}`)).status).toBe(200);
    expect((await del('owner', `${LIB}/${doc.id}`)).status).toBe(200);
  });

  test('borrar: 409 con versión de expediente o evidencia, 200 sin ellas, y retira el objeto', async () => {
    const withVersion = await fresh('owner', 'version');
    await models.ClaimExpedientVersion.create({
      claimTrackingId: claimId,
      userId: users.owner,
      documentId: withVersion.id,
      versionNumber: 90,
      generationKey: randomUUID(),
      manifest: {},
      sha256: withVersion.sha256,
    });
    const versionBlock = await del('owner', `${LIB}/${withVersion.id}`);
    expect([versionBlock.status, versionBlock.body.error]).toEqual([409, 'DOCUMENT_IN_USE']);
    await models.ClaimExpedientVersion.destroy({ where: { documentId: withVersion.id } });
    expect((await del('owner', `${LIB}/${withVersion.id}`)).status).toBe(200);

    const withEvidence = await fresh('owner', 'evidencia');
    await post('owner', `${LIB}/${withEvidence.id}/associate`, { claimId });
    const requirement = await models.ClaimRequirement.create({
      claimTrackingId: claimId,
      title: 'Factura',
      description: 'x',
    });
    const evidence = await models.ClaimRequirementEvidence.create({
      claimTrackingId: claimId,
      requirementId: requirement.id,
      documentId: withEvidence.id,
      userId: users.owner,
    });
    await models.ClaimTrackingDocument.destroy({ where: { documentId: withEvidence.id } });
    const evidenceBlock = await del('owner', `${LIB}/${withEvidence.id}`);
    expect([evidenceBlock.status, evidenceBlock.body.error]).toEqual([409, 'DOCUMENT_IN_USE']);
    expect(evidenceBlock.body.detalles.claims).toEqual([expect.objectContaining({ id: claimId })]);
    await evidence.destroy();

    const key = (await models.Document.findByPk(withEvidence.id)).storageKey;
    expect(await storedFiles()).toContain(key);
    expect((await del('owner', `${LIB}/${withEvidence.id}`)).body).toEqual({ deleted: true });
    expect(await storedFiles()).not.toContain(key);
    expect(await models.DocumentProcessingJob.count({ where: { documentId: withEvidence.id } })).toBe(0);
    expect((await get('owner', `${LIB}/${withEvidence.id}`)).status).toBe(404);
    expect((await del('owner', `${LIB}/${withEvidence.id}`)).status).toBe(404);
  });
});

describe('consolidación', () => {
  let consolidated;
  const generationKey = randomUUID();

  test('compone en el orden indicado, con giro, página excluida e imagen, y es idempotente', async () => {
    const created = await post('owner', `${LIB}/consolidate`, {
      generationKey,
      name: 'Expediente de mayo',
      manifest: manifest(),
    });
    expect(created.status).toBe(201);
    consolidated = created.body.document;
    expect(consolidated).toMatchObject({
      displayName: 'Expediente de mayo',
      docCategory: 'consolidado',
      isConsolidated: true,
      mimeType: PDF,
      pageCount: 3,
    });
    const file = await download('owner', consolidated.id);
    expect(file.status).toBe(200);
    expect(sha(file.body)).toBe(consolidated.sha256);
    const output = await PDFDocument.load(file.body);
    expect(output.getPageCount()).toBe(3);
    expect(output.getTitle()).toBe('Documentos SegurIA');
    // Orden: imagen PNG, página 2 del PDF girada 90 grados, JPEG.
    const pages = output.getPages();
    expect(pages[1].getRotation().angle).toBe(90);
    expect(pages[0].getSize().width).toBeCloseTo(595.28, 1);
    expect(file.headers['content-disposition']).toContain('Expediente%20de%20mayo.pdf');

    const row = await models.DocumentConsolidation.findOne({ where: { documentId: consolidated.id } });
    expect(row).toMatchObject({ userId: users.owner, generationKey, pageCount: 3, sha256: consolidated.sha256 });
    const docs = await models.Document.count({ where: { ownerUserId: users.owner } });
    const files = await storedFiles();
    const again = await post('owner', `${LIB}/consolidate`, { generationKey, manifest: manifest() });
    expect(again.status).toBe(200);
    expect(again.body.document.id).toBe(consolidated.id);
    expect(await models.Document.count({ where: { ownerUserId: users.owner } })).toBe(docs);
    expect(await storedFiles()).toEqual(files);
    expect(await models.DocumentConsolidation.count({ where: { userId: users.owner } })).toBe(1);
    // Los originales siguen intactos.
    expect(sha((await download('owner', ids[0])).body)).toBe(sha(originals.pdf));
  });

  test('un asegurado sin ningún reembolso genera, ve y descarga su PDF', async () => {
    const before = await models.ClaimTracking.count({ where: { userId: users.solo } });
    expect(before).toBe(0);
    const pdf = await upload('solo', originals.pdf, 'x.pdf', PDF);
    const png = await upload('solo', originals.png, 'x.png', 'image/png');
    expect([pdf.status, png.status]).toEqual([201, 201]);
    const sources = [png.body.document.id, pdf.body.document.id];
    const created = await post('solo', `${LIB}/consolidate`, {
      generationKey: randomUUID(),
      name: 'Reembolso_psicologia.pdf',
      manifest: {
        schemaVersion: 1,
        documents: [
          single(sources[0], 0),
          {
            documentId: sources[1],
            position: 1,
            pages: [
              { sourcePage: 1, position: 0, included: true, rotation: 90 },
              { sourcePage: 2, position: 1, included: true, rotation: 0 },
            ],
          },
        ],
      },
    });
    expect(created.status).toBe(201);
    const { document } = created.body;
    expect(document).toMatchObject({ pageCount: 3, versionNumber: 1, claims: [] });

    const file = await download('solo', document.id);
    expect(file.status).toBe(200);
    expect(file.headers['content-disposition']).toContain('Reembolso_psicologia.pdf');
    const output = await PDFDocument.load(file.body);
    expect(output.getPages().map((page) => page.getRotation().angle)).toEqual([0, 90, 0]);

    const listed = await get('solo', `${LIB}?category=consolidado`);
    expect(listed.body.documents.map((row) => row.id)).toEqual([document.id]);
    expect(listed.body.documents[0].versionNumber).toBe(1);
    expect(await models.ClaimTracking.count({ where: { userId: users.solo } })).toBe(0);
    expect(sha((await download('solo', sources[1])).body)).toBe(sha(originals.pdf));
    expect((await download('other', document.id)).status).toBe(404);
    expect(await models.AuditLog.count({ where: { action: 'document.consolidated', resourceId: document.id } })).toBe(
      1,
    );
  });

  test('unificar de nuevo crea la versión siguiente; una ajena o inexistente da 404', async () => {
    const source = await fresh('solo', 'version');
    const body = (extra) => ({
      generationKey: randomUUID(),
      manifest: { schemaVersion: 1, documents: [single(source.id, 0)] },
      ...extra,
    });
    const first = await post('solo', `${LIB}/consolidate`, body());
    const previous = first.body.document.id;
    const [second, third] = await Promise.all([
      post('solo', `${LIB}/consolidate`, body({ replacesDocumentId: previous })),
      post('solo', `${LIB}/consolidate`, body({ replacesDocumentId: previous })),
    ]);
    expect([second.status, third.status]).toEqual([201, 201]);
    expect([second.body.document.versionNumber, third.body.document.versionNumber].sort()).toEqual([2, 3]);
    // La versión anterior se conserva.
    expect((await download('solo', previous)).status).toBe(200);
    expect((await post('other', `${LIB}/consolidate`, body({ replacesDocumentId: previous }))).status).toBe(404);
    expect((await post('solo', `${LIB}/consolidate`, body({ replacesDocumentId: randomUUID() }))).status).toBe(404);
  });

  test('asociar un consolidado cuyos originales ya están en el reembolso no repite sus páginas', async () => {
    const source = await fresh('owner', 'repetido');
    expect((await post('owner', `${LIB}/${source.id}/associate`, { claimId })).status).toBeLessThan(300);
    const created = await post('owner', `${LIB}/consolidate`, {
      generationKey: randomUUID(),
      manifest: { schemaVersion: 1, documents: [single(source.id, 0)] },
    });
    const { id } = created.body.document;
    const repeated = await post('owner', `${LIB}/${id}/associate`, { claimId });
    expect(repeated.body.expedient).toBe('already_included');
    const link = await models.ClaimTrackingDocument.findOne({ where: { claimTrackingId: claimId, documentId: id } });
    expect(link.includedInExpedient).toBe(false);

    // Con un original que aún no está, el consolidado entra: excluirlo perdería sus páginas.
    const extra = await fresh('owner', 'nuevo');
    const mixed = await post('owner', `${LIB}/consolidate`, {
      generationKey: randomUUID(),
      manifest: { schemaVersion: 1, documents: [single(source.id, 0), single(extra.id, 1)] },
    });
    const mixedId = mixed.body.document.id;
    const partial = await post('owner', `${LIB}/${mixedId}/associate`, { claimId });
    expect(partial.body.expedient).toBe('partial_overlap');
    const kept = await models.ClaimTrackingDocument.findOne({
      where: { claimTrackingId: claimId, documentId: mixedId },
    });
    expect(kept.includedInExpedient).toBe(true);
    // Se desvinculan para no alterar las pruebas siguientes.
    await withTestDatabase(models.sequelize, (transaction) =>
      models.ClaimTrackingDocument.destroy({
        where: { claimTrackingId: claimId, documentId: [id, mixedId, source.id] },
        transaction,
      }),
    );
    expect((await del('owner', `${LIB}/${id}`)).status).toBe(200);
    expect((await del('owner', `${LIB}/${mixedId}`)).status).toBe(200);
  });

  test('rechaza manifiestos incompletos, repetidos, vacíos o con páginas inexistentes sin dejar rastro', async () => {
    libraryRouter.resetRateLimits();
    const docs = await models.Document.count({ where: { ownerUserId: users.owner } });
    const files = await storedFiles();
    const missingPage = manifest();
    missingPage.documents[1].pages.pop();
    const repeated = manifest();
    repeated.documents.push(single(ids[1], 3));
    const empty = { schemaVersion: 1, documents: [single(ids[1], 0, 0, false)] };
    const outside = manifest();
    outside.documents[1].pages[0].sourcePage = 7;
    const cases = [
      ['página faltante', { manifest: missingPage }, 400, 'INVALID_EXPEDIENT_MANIFEST'],
      ['documento repetido', { manifest: repeated }, 400, 'INVALID_EXPEDIENT_MANIFEST'],
      ['todo excluido', { manifest: empty }, 400, 'EMPTY_EXPEDIENT'],
      ['página fuera de rango', { manifest: outside }, 400, 'INVALID_EXPEDIENT_MANIFEST'],
      ['clave inválida', { generationKey: 'x', manifest: manifest() }, 400, 'INVALID_EXPEDIENT_MANIFEST'],
      ['campo extra', { manifest: manifest(), extra: 1 }, 400, 'INVALID_EXPEDIENT_MANIFEST'],
      ['nombre inválido', { name: '‮', manifest: manifest() }, 400, 'INVALID_EXPEDIENT_MANIFEST'],
      [
        'documento inexistente',
        { manifest: { schemaVersion: 1, documents: [single(randomUUID(), 0)] } },
        404,
        'NOT_FOUND',
      ],
    ];
    for (const [label, body, status, error] of cases) {
      const response = await post('owner', `${LIB}/consolidate`, { generationKey: randomUUID(), ...body });
      expect([label, response.status, response.body.error]).toEqual([label, status, error]);
    }
    expect(await models.Document.count({ where: { ownerUserId: users.owner } })).toBe(docs);
    expect(await storedFiles()).toEqual(files);
  });

  test('un consolidado se renombra pero no cambia de categoría, y se borra con su registro', async () => {
    const renamed = await patch('owner', `${LIB}/${consolidated.id}`, { displayName: 'Consolidado final' });
    expect(renamed.body.document.displayName).toBe('Consolidado final');
    const category = await patch('owner', `${LIB}/${consolidated.id}`, { docCategory: 'otro' });
    expect([category.status, category.body.error]).toEqual([400, 'INVALID_DOCUMENT_UPDATE']);
    const byCategory = await get('owner', `${LIB}?category=consolidado`);
    expect(byCategory.body.documents.map((item) => item.id)).toEqual([consolidated.id]);
    libraryRouter.resetRateLimits();
    const key = (await models.Document.findByPk(consolidated.id)).storageKey;
    expect((await post('owner', `${LIB}/${consolidated.id}/associate`, { claimId })).status).toBe(200);
    expect((await del('owner', `${LIB}/${consolidated.id}`)).status).toBe(409);
    await models.ClaimTrackingDocument.destroy({ where: { documentId: consolidated.id } });
    expect((await del('owner', `${LIB}/${consolidated.id}`)).status).toBe(200);
    expect(await models.DocumentConsolidation.count({ where: { documentId: consolidated.id } })).toBe(0);
    expect(await storedFiles()).not.toContain(key);
    // La misma clave puede volver a usarse porque el registro ya no existe.
    const rebuilt = await post('owner', `${LIB}/consolidate`, { generationKey, manifest: manifest() });
    expect(rebuilt.status).toBe(201);
    expect(rebuilt.body.document.id).not.toBe(consolidated.id);
  });
});

describe('roles, cuenta y regresión', () => {
  test('los límites por persona responden 429 al exceder consolidaciones y cargas', async () => {
    libraryRouter.resetRateLimits();
    const bad = { generationKey: 'x', manifest: {} };
    const consolidations = [];
    for (let index = 0; index < 11; index += 1) consolidations.push(await post('other', `${LIB}/consolidate`, bad));
    expect(consolidations.slice(0, 10).map((item) => item.status)).toEqual(Array(10).fill(400));
    expect(consolidations[10].status).toBe(429);
    // El límite es por persona: otra cuenta no se ve afectada.
    expect((await post('owner', `${LIB}/consolidate`, bad)).status).toBe(400);
    const uploads = [];
    for (let index = 0; index < 31; index += 1) uploads.push((await bearer('other', request(app).post(LIB))).status);
    expect(uploads.slice(0, 30)).toEqual(Array(30).fill(400));
    expect(uploads[30]).toBe(429);
    libraryRouter.resetRateLimits();
  });

  test('sin sesión 401; gestor y administrador 403 en todas las rutas', async () => {
    const calls = (who) => [
      get(who, LIB),
      upload(who, originals.png, 'a.png', 'image/png'),
      post(who, `${LIB}/consolidate`, { generationKey: randomUUID(), manifest: manifest() }),
      get(who, `${LIB}/${ids[0]}`),
      patch(who, `${LIB}/${ids[0]}`, { displayName: 'x' }),
      del(who, `${LIB}/${ids[0]}`),
      post(who, `${LIB}/${ids[0]}/associate`, { claimId }),
    ];
    for (const response of await Promise.all(calls(null))) expect(response.status).toBe(401);
    for (const who of ['manager', 'admin'])
      for (const response of await Promise.all(calls(who))) expect([who, response.status]).toEqual([who, 403]);
    expect(await models.Document.count({ where: { uploadedByUserId: [users.manager, users.admin] } })).toBe(0);
  });

  test('regresión: GET/POST /api/documents conservan su contrato y la cabecera de descarga es segura', async () => {
    const created = await bearer('owner', request(app).post('/api/documents'))
      .field('category', 'personal_private')
      .attach('file', uniquePdf(createSyntheticPdf('Contrato regresion')), { filename: 'r.pdf', contentType: PDF });
    expect(created.status).toBe(201);
    expect(Object.keys(created.body.document).sort()).toEqual([
      'category',
      'classification',
      'createdAt',
      'filename',
      'id',
      'mimeType',
      'processingStatus',
      'sha256',
      'sizeBytes',
      'status',
    ]);
    const list = await get('owner', '/api/documents');
    expect(list.status).toBe(200);
    expect(list.body.documents.map((item) => item.id)).toContain(created.body.document.id);
    const response = await download('owner', created.body.document.id);
    expect(response.headers['content-disposition']).toMatch(
      /^attachment; filename="[\x20-\x7e]+\.pdf"; filename\*=UTF-8''[A-Za-z0-9%._-]+\.pdf$/,
    );
    // Es personal_private: también aparece en la biblioteca.
    expect((await get('owner', `${LIB}/${created.body.document.id}`)).status).toBe(200);
    expect((await get('manager', `/api/documents/${created.body.document.id}/content`)).status).toBe(404);
  });

  test('la exportación incluye nombre, categoría y consolidados; la baja borra consolidados y archivos', async () => {
    const doc = await fresh('leaving', 'baja', { displayName: 'Para exportar', docCategory: 'informe' });
    const src = await fresh('leaving', 'baja2');
    const page = { sourcePage: 1, position: 0, included: true, rotation: 0 };
    const consolidation = await post('leaving', `${LIB}/consolidate`, {
      generationKey: randomUUID(),
      manifest: {
        schemaVersion: 1,
        documents: [
          { documentId: doc.id, position: 0, pages: [page] },
          { documentId: src.id, position: 1, pages: [page] },
        ],
      },
    });
    expect(consolidation.status).toBe(201);
    const exported = await get('leaving', '/api/privacy/export');
    expect(exported.status).toBe(200);
    expect(exported.body.documents).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ id: doc.id, displayName: 'Para exportar', docCategory: 'informe' }),
      ]),
    );
    expect(exported.body.documentConsolidations).toEqual([
      expect.objectContaining({
        documentId: consolidation.body.document.id,
        pageCount: 2,
        versionNumber: 1,
        seriesId: expect.any(String),
        sha256: consolidation.body.document.sha256,
        manifest: expect.any(Object),
      }),
    ]);
    expect(JSON.stringify(exported.body)).not.toMatch(/storageKey|storage_key/);
    const keys = (await models.Document.findAll({ where: { ownerUserId: users.leaving } })).map(
      (row) => row.storageKey,
    );
    expect(keys).toHaveLength(3);

    const agent = request.agent(app);
    const login = await agent
      .post('/api/auth/login')
      .set('Origin', ORIGIN)
      .send({ email: `leaving${DOMAIN}`, password: PASSWORD });
    const deleted = await agent
      .post('/api/auth/account/delete')
      .set('Origin', ORIGIN)
      .set('Authorization', `Bearer ${login.body.accessToken}`)
      .set('x-csrf-token', login.body.csrfToken)
      .send({ password: PASSWORD, confirmation: 'ELIMINAR MI CUENTA' });
    expect(deleted.status).toBeLessThan(300);
    expect(await models.DocumentConsolidation.count({ where: { userId: users.leaving } })).toBe(0);
    expect(await models.Document.count({ where: { ownerUserId: users.leaving } })).toBe(0);
    const remaining = await storedFiles();
    expect(keys.filter((key) => remaining.includes(key))).toEqual([]);
  });
});
