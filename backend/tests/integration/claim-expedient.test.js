// Expediente multiformato por HTTP contra seguria_test: carga, permisos, composición, versiones,
// consistencia entre almacenamiento y base, y recuperación tras reiniciar. Datos 100 % sintéticos.
process.env.AGENT_JOBS_ENABLED = 'false';
process.env.RATE_LIMIT_MAX = '10000';

const { spawn, spawnSync } = require('node:child_process');
const { createHash, randomUUID } = require('node:crypto');
const { existsSync } = require('node:fs');
const fs = require('node:fs/promises');
const net = require('node:net');
const path = require('node:path');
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

jest.setTimeout(60_000);

const DOMAIN = '@expediente.example.test';
const ORG_PREFIX = 'SINT-EXPED-';
const PASSWORD = 'Frase completamente sintética 2026';
const ORIGIN = security.CORS_ALLOWED_ORIGINS[0];
const PDF = 'application/pdf';
const MISSING_CATEGORY = '00000000-0000-4000-8000-000000000000';

const originals = {
  pdf: createSyntheticPdf('Factura sintetica', 2),
  png: createSyntheticPng(40, 20),
  jpg: createSyntheticJpeg(),
};
const sha = (buffer) => createHash('sha256').update(buffer).digest('hex');

let tokens;
let users;
let types;
let foreignType;
let claimId;
let secondClaimId;
let foreignClaimId;
let docIds; // [pdf, png, jpg]
let firstVersion;

const binary = (response, callback) => {
  const chunks = [];
  response.on('data', (chunk) => chunks.push(chunk));
  response.on('end', () => callback(null, Buffer.concat(chunks)));
};
const bearer = (who, call) => (who ? call.set('Authorization', `Bearer ${tokens[who]}`) : call);
const get = (who, url) => bearer(who, request(app).get(url));
const post = (who, url, body) => bearer(who, request(app).post(url)).send(body);
const patch = (who, url, body) => bearer(who, request(app).patch(url)).send(body);
const download = (who, documentId) => get(who, `/api/documents/${documentId}/content`).buffer(true).parse(binary);
const base = (id = claimId) => `/api/claims/${id}/expedient`;

function upload(who, id, files, typeIds) {
  const call = bearer(who, request(app).post(`${base(id)}/files`)).field('documentTypeIds', JSON.stringify(typeIds));
  for (const [buffer, filename, contentType] of files) call.attach('files', buffer, { filename, contentType });
  return call;
}

async function storedFiles() {
  return existsSync(storage.STORAGE_ROOT) ? (await fs.readdir(storage.STORAGE_ROOT)).sort() : [];
}

async function snapshot() {
  return {
    files: await storedFiles(),
    documents: await models.Document.count({ where: { ownerUserId: Object.values(users) } }),
    versions: await models.ClaimExpedientVersion.count({ where: { userId: Object.values(users) } }),
    links: await models.ClaimTrackingDocument.count({ where: { attachedByUserId: Object.values(users) } }),
  };
}

// PDF de 2 páginas (invertidas, la segunda original girada 90°, la primera excluida), PNG girado y JPEG.
function manifest({ excludeJpg = false } = {}) {
  const single = (documentId, position, rotation, included = true) => ({
    documentId,
    position,
    pages: [{ sourcePage: 1, position: 0, included, rotation }],
  });
  return {
    schemaVersion: 1,
    documents: [
      single(docIds[1], 0, 90),
      {
        documentId: docIds[0],
        position: 1,
        pages: [
          { sourcePage: 2, position: 0, included: true, rotation: 90 },
          { sourcePage: 1, position: 1, included: false, rotation: 0 },
        ],
      },
      single(docIds[2], 2, 0, !excludeJpg),
    ],
  };
}

// La aplicación no puede borrar elementos de catálogo: lo hace el migrador de pruebas en otro proceso.
function removeCatalogFixtures() {
  const script = path.join(__dirname, '..', 'support', 'catalog-cleanup-cli.js');
  const result = spawnSync(process.execPath, [script, DOMAIN], {
    cwd: path.resolve(__dirname, '..', '..'),
    env: { PATH: process.env.PATH, SystemRoot: process.env.SystemRoot, NODE_ENV: 'test' },
    encoding: 'utf8',
    timeout: 60_000,
  });
  if (result.status !== 0) throw new Error(`catalog-cleanup-cli falló: ${result.stderr}`);
}

async function clear() {
  removeCatalogFixtures();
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
    await models.ClaimExpedientVersion.destroy({ where: { claimTrackingId: claimIds }, transaction });
    await models.ClaimRequirementEvidence.destroy({ where: { claimTrackingId: claimIds }, transaction });
    await models.ClaimTrackingDocument.destroy({ where: { claimTrackingId: claimIds }, transaction });
    await models.ClaimRequirement.destroy({ where: { claimTrackingId: claimIds }, transaction });
    await models.ClaimTrackingStep.destroy({ where: { claimTrackingId: claimIds }, transaction });
    await models.ClaimTracking.destroy({ where: { id: claimIds }, transaction });
    const policies = await models.Policy.findAll({
      where: { ownerUserId: userIds },
      attributes: ['id'],
      transaction,
    });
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
  });
  expect(claim.status).toBe(201);
  return claim.body.claim.id;
}

beforeAll(async () => {
  await clear();
  resetAuthRateLimits?.();
  const passwordHash = await hashPassword(PASSWORD);
  const organization = await models.Organization.create({
    name: 'Aseguradora sintética expediente',
    legalId: `${ORG_PREFIX}A`,
  });
  users = {};
  tokens = {};
  for (const [key, role, organizationId] of [
    ['owner', 'insured'],
    ['other', 'insured'],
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
  const items = await models.CatalogItem.findAll({
    where: { catalogCode: 'document_type', organizationId: null, code: ['invoice', 'exam_results', 'other'] },
  });
  types = Object.fromEntries(items.map((row) => [row.code, row.id]));
  foreignType = (
    await models.CatalogItem.create({
      catalogCode: 'document_type',
      organizationId: organization.id,
      code: 'sint_exped_ajena',
      label: 'Categoría de otra aseguradora',
      sortOrder: 900,
      createdBy: users.admin,
    })
  ).id;
  claimId = await createClaim('owner', 'SINT-EXPED-001');
  secondClaimId = await createClaim('owner', 'SINT-EXPED-002');
  foreignClaimId = await createClaim('other', 'SINT-EXPED-003');
});

afterAll(async () => {
  await clear();
  await models.sequelize.close();
});

describe('expediente multiformato (HTTP)', () => {
  test('las categorías documentales se publican con acentos correctos', async () => {
    const rows = await models.CatalogItem.findAll({ where: { catalogCode: 'document_type', organizationId: null } });
    const labels = rows.map((row) => row.label);
    expect(labels).toEqual(
      expect.arrayContaining([
        'Formulario de reclamación',
        'Formulario de preautorización',
        'Autorización',
        'Receta médica',
        'Resultados de exámenes',
      ]),
    );
    expect(labels.filter((label) => /[ÃÂ]/.test(label))).toEqual([]);
  });

  test('carga PDF, PNG y JPEG, conserva los originales y los asocia al trámite', async () => {
    const first = await upload(
      'owner',
      claimId,
      [
        [originals.pdf, 'diagnostico-confidencial.pdf', PDF],
        [originals.png, 'foto.png', 'image/png'],
      ],
      [types.invoice, types.exam_results],
    );
    expect(first.status).toBe(201);
    const second = await upload('owner', claimId, [[originals.jpg, 'foto.jpg', 'image/jpeg']], [types.other]);
    expect(second.status).toBe(201);

    const { documents } = second.body.expedient;
    expect(documents.map((item) => item.position)).toEqual([0, 1, 2]);
    expect(documents.map((item) => item.mimeType)).toEqual([PDF, 'image/png', 'image/jpeg']);
    expect(documents.map((item) => item.pageCount)).toEqual([2, 1, 1]);
    expect(documents.map((item) => item.sha256)).toEqual([originals.pdf, originals.png, originals.jpg].map(sha));
    // El nombre del dispositivo puede contener datos sensibles: no se persiste.
    expect(JSON.stringify(second.body)).not.toContain('confidencial');
    docIds = documents.map((item) => item.id);

    const rows = await models.Document.findAll({ where: { id: docIds } });
    for (const row of rows) {
      expect(row.ownerUserId).toBe(users.owner);
      expect(row.classification).toBe('personal_private');
      expect(sha(await storage.read(row.storageKey))).toBe(row.sha256);
    }
    expect(await models.ClaimTrackingDocument.count({ where: { claimTrackingId: claimId } })).toBe(3);

    for (const [index, original] of [originals.pdf, originals.png, originals.jpg].entries()) {
      const response = await download('owner', docIds[index]);
      expect(response.status).toBe(200);
      expect(response.headers['content-type']).toContain(documents[index].mimeType);
      expect(response.headers['content-disposition']).toMatch(/^attachment;/);
      expect(response.headers['cache-control']).toBe('no-store');
      expect(sha(response.body)).toBe(sha(original));
    }
  });

  test('vínculos requisito-documento: propiedad, duplicidad, varios archivos, retiro y persistencia', async () => {
    const requirement = await models.ClaimRequirement.create({
      claimTrackingId: claimId,
      title: 'Factura sintética',
      description: 'Requisito sintético',
    });
    const url = (claim, document) => `/api/claims/${claim}/requirements/${requirement.id}/documents/${document}`;
    const put = (who, claim, document, reviewStatus = 'associated') =>
      bearer(who, request(app).put(url(claim, document))).send({ reviewStatus });

    expect((await put('other', claimId, docIds[0])).status).toBe(404);
    expect((await put('manager', claimId, docIds[0])).status).toBe(403);
    expect((await put('admin', claimId, docIds[0])).status).toBe(403);
    expect((await put('owner', secondClaimId, docIds[0])).status).toBe(404);
    expect((await put('owner', claimId, randomUUID())).status).toBe(404);
    expect((await put('owner', claimId, docIds[0], 'sufficient_orientative')).status).toBe(400);

    expect((await put('owner', claimId, docIds[0])).status).toBe(200);
    expect((await put('owner', claimId, docIds[0])).status).toBe(200);
    expect((await put('owner', claimId, docIds[1])).status).toBe(200);
    expect(await models.ClaimRequirementEvidence.count({ where: { requirementId: requirement.id } })).toBe(2);
    const loaded = await get('owner', `/api/claims/${claimId}`);
    expect(loaded.body.claim.requirementEvidence).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ requirementId: requirement.id, documentId: docIds[0], reviewStatus: 'associated' }),
        expect.objectContaining({ requirementId: requirement.id, documentId: docIds[1], reviewStatus: 'associated' }),
      ]),
    );

    expect((await put('owner', claimId, docIds[0], 'retired')).status).toBe(200);
    const after = await get('owner', `/api/claims/${claimId}`);
    expect(after.body.claim.requirementEvidence.find((item) => item.documentId === docIds[0]).reviewStatus).toBe(
      'retired',
    );
    expect((await download('owner', docIds[0])).status).toBe(200);

    const secondRequirement = await models.ClaimRequirement.create({
      claimTrackingId: secondClaimId,
      title: 'Comprobante sintético',
      description: 'Requisito sintético',
    });
    expect((await post('owner', `/api/claims/${secondClaimId}/documents`, { documentId: docIds[0] })).status).toBe(200);
    expect(
      (
        await bearer(
          'owner',
          request(app).put(`/api/claims/${secondClaimId}/requirements/${secondRequirement.id}/documents/${docIds[0]}`),
        ).send({ reviewStatus: 'associated' })
      ).status,
    ).toBe(200);
    expect((await bearer('owner', request(app).delete(`${base(secondClaimId)}/documents/${docIds[0]}`))).status).toBe(
      200,
    );
    const retired = await models.ClaimRequirementEvidence.findOne({ where: { requirementId: secondRequirement.id } });
    expect(retired.reviewStatus).toBe('retired');
    expect((await download('owner', docIds[0])).status).toBe(200);
  });

  test('rechaza cargas inválidas sin dejar filas ni archivos huérfanos', async () => {
    const before = await snapshot();
    const cases = [
      [
        [
          [originals.pdf, 'a.pdf', PDF],
          [originals.png, 'b.png', 'image/png'],
          [originals.jpg, 'c.jpg', 'image/jpeg'],
        ],
        3,
      ],
      [[[Buffer.from('GIF89a-sintetico'), 'a.gif', 'image/gif']], 1],
      [[[originals.png, 'a.jpg', 'image/jpeg']], 1],
      [[[Buffer.from('%PDF-1.4 contenido roto'), 'a.pdf', PDF]], 1],
    ];
    for (const [files, count] of cases) {
      const response = await upload('owner', claimId, files, Array(count).fill(types.invoice));
      expect(response.status).toBe(400);
    }
    // Categoría inexistente o de otra aseguradora.
    for (const typeId of [MISSING_CATEGORY, foreignType]) {
      const response = await upload('owner', claimId, [[originals.png, 'a.png', 'image/png']], [typeId]);
      expect(response.status).toBe(400);
      expect(response.body.error).toBe('INVALID_CATALOG_ITEM');
    }
    // Los archivos ya escritos se retiran cuando falla la transacción.
    jest.spyOn(models.ClaimTrackingStep, 'create').mockRejectedValueOnce(new Error('fallo sintético'));
    const failed = await upload('owner', claimId, [[originals.png, 'a.png', 'image/png']], [types.invoice]);
    expect(failed.status).toBe(500);
    expect(await snapshot()).toEqual(before);
  });

  test('aísla el expediente: sin sesión, otro asegurado, gestor, administrador e identificadores cruzados', async () => {
    const before = await snapshot();
    const key = randomUUID();
    const routes = (who) => [
      () => get(who, base()),
      () => upload(who, claimId, [[originals.png, 'x.png', 'image/png']], [types.invoice]),
      () => patch(who, `${base()}/documents/${docIds[0]}`, { includedInExpedient: false }),
      () => patch(who, `${base()}/order`, { documentIds: docIds }),
      () => post(who, `${base()}/preview`, manifest()),
      () => post(who, `${base()}/generate`, { generationKey: key, manifest: manifest() }),
    ];
    for (const [who, status] of [
      [null, 401],
      ['other', 404],
      ['manager', 403],
      ['admin', 403],
    ]) {
      for (const [index, call] of routes(who).entries()) {
        // Sin sesión, la subida multipart puede cortar la conexión antes de leer la respuesta.
        if (who === null && index === 1) continue;
        expect([who, index, (await call()).status]).toEqual([who, index, status]);
      }
    }
    expect((await download(null, docIds[0])).status).toBe(401);
    for (const who of ['other', 'manager', 'admin']) {
      expect([403, 404]).toContain((await download(who, docIds[0])).status);
    }
    // Documento de un trámite usado en otro trámite, propio o ajeno.
    expect((await patch('owner', `${base(secondClaimId)}/documents/${docIds[0]}`, { position: 5 })).status).toBe(404);
    expect((await patch('other', `${base(foreignClaimId)}/documents/${docIds[0]}`, { position: 5 })).status).toBe(404);
    expect((await patch('other', `${base(foreignClaimId)}/order`, { documentIds: docIds })).status).toBe(404);
    expect([400, 404]).toContain((await post('other', `${base(foreignClaimId)}/preview`, manifest())).status);
    expect([400, 404]).toContain((await post('owner', `${base(secondClaimId)}/preview`, manifest())).status);
    expect(await snapshot()).toEqual(before);
  });

  test('persiste orden, categoría e inclusión', async () => {
    const reversed = [...docIds].reverse();
    expect((await patch('owner', `${base()}/order`, { documentIds: reversed })).status).toBe(200);
    const changed = await patch('owner', `${base()}/documents/${docIds[0]}`, {
      documentTypeItemId: types.other,
      includedInExpedient: false,
    });
    expect(changed.status).toBe(200);
    const { documents } = (await get('owner', base())).body.expedient;
    expect(documents.map((item) => item.id)).toEqual(reversed);
    expect(documents.find((item) => item.id === docIds[0])).toMatchObject({
      included: false,
      documentType: { id: types.other },
    });
    expect((await patch('owner', `${base()}/order`, { documentIds: docIds.slice(0, 2) })).status).toBe(404);
    const repeated = [docIds[0], docIds[0], docIds[1]];
    expect((await patch('owner', `${base()}/order`, { documentIds: repeated })).status).toBe(400);
    await patch('owner', `${base()}/documents/${docIds[0]}`, { includedInExpedient: true });
    await patch('owner', `${base()}/order`, { documentIds: docIds });
  });

  test('la vista previa aplica orden, giro y exclusión sin guardar nada', async () => {
    const before = await snapshot();
    const response = await post('owner', `${base()}/preview`, manifest()).buffer(true).parse(binary);
    expect(response.status).toBe(200);
    expect(response.headers['content-type']).toContain(PDF);
    const pages = (await PDFDocument.load(response.body)).getPages();
    expect(pages).toHaveLength(3);
    expect(pages.map((page) => page.getRotation().angle)).toEqual([0, 90, 0]);

    const incomplete = manifest();
    incomplete.documents[1].pages.pop();
    expect((await post('owner', `${base()}/preview`, incomplete)).status).toBe(400);
    const empty = manifest();
    for (const entry of empty.documents) for (const page of entry.pages) page.included = false;
    const rejected = await post('owner', `${base()}/preview`, empty);
    expect(rejected.status).toBe(400);
    expect(rejected.body.error).toBe('EMPTY_EXPEDIENT');
    expect(await snapshot()).toEqual(before);
  });

  test('genera versiones con hash verificable, idempotentes, y conserva las anteriores', async () => {
    const generationKey = randomUUID();
    const created = await post('owner', `${base()}/generate`, { generationKey, manifest: manifest() });
    expect(created.status).toBe(201);
    [firstVersion] = created.body.expedient.versions;
    expect(firstVersion).toMatchObject({ versionNumber: 1, pageCount: 3 });
    const v1 = await download('owner', firstVersion.documentId);
    expect(v1.status).toBe(200);
    expect(sha(v1.body)).toBe(firstVersion.sha256);
    expect((await PDFDocument.load(v1.body)).getPageCount()).toBe(3);

    const repeated = await post('owner', `${base()}/generate`, { generationKey, manifest: manifest() });
    expect(repeated.status).toBe(201);
    expect(repeated.body.expedient.versions).toHaveLength(1);

    const second = await post('owner', `${base()}/generate`, {
      generationKey: randomUUID(),
      manifest: manifest({ excludeJpg: true }),
    });
    expect(second.body.expedient.versions.map((item) => [item.versionNumber, item.pageCount])).toEqual([
      [2, 2],
      [1, 3],
    ]);
    expect(sha((await download('owner', firstVersion.documentId)).body)).toBe(firstVersion.sha256);
    expect(sha((await download('owner', docIds[0])).body)).toBe(sha(originals.pdf));
    // El PDF generado no se convierte en un original más del trámite.
    expect(second.body.expedient.documents.map((item) => item.id)).toEqual(docIds);
    expect([403, 404]).toContain((await download('other', firstVersion.documentId)).status);
  });

  test('generaciones simultáneas no duplican versiones ni dejan archivos sueltos', async () => {
    const before = await snapshot();
    const sameKey = randomUUID();
    const responses = await Promise.all(
      [sameKey, sameKey, randomUUID()].map((generationKey) =>
        post('owner', `${base()}/generate`, { generationKey, manifest: manifest() }),
      ),
    );
    expect(responses.map((response) => response.status)).toEqual([201, 201, 201]);
    const { versions } = (await get('owner', base())).body.expedient;
    expect(versions.map((item) => item.versionNumber)).toEqual([4, 3, 2, 1]);
    const after = await snapshot();
    expect(after.versions).toBe(before.versions + 2);
    expect(after.documents).toBe(before.documents + 2);
    expect(after.files).toHaveLength(before.files.length + 2);
  });

  test('si la base falla al registrar la versión, no queda el PDF en el almacenamiento', async () => {
    const before = await snapshot();
    jest.spyOn(models.ClaimExpedientVersion, 'create').mockRejectedValueOnce(new Error('fallo sintético'));
    const response = await post('owner', `${base()}/generate`, {
      generationKey: randomUUID(),
      manifest: manifest(),
    });
    expect(response.status).toBe(500);
    expect(await snapshot()).toEqual(before);
  });

  test('detecta un archivo alterado en el almacenamiento', async () => {
    const row = await models.Document.findByPk(docIds[1]);
    const target = path.join(storage.STORAGE_ROOT, row.storageKey);
    await fs.writeFile(target, createSyntheticPng(4, 4));
    try {
      const response = await get('owner', `/api/documents/${docIds[1]}/content`);
      expect(response.status).toBe(500);
      expect(response.body.error).toBe('DOCUMENT_INTEGRITY_ERROR');
      const preview = await post('owner', `${base()}/preview`, manifest());
      expect(preview.body.error).toBe('DOCUMENT_INTEGRITY_ERROR');
    } finally {
      await fs.writeFile(target, originals.png);
    }
  });

  test('un proceso nuevo del servidor recupera expediente, versiones y archivos', async () => {
    const port = await new Promise((resolve) => {
      const probe = net.createServer().listen(0, '127.0.0.1', () => {
        const { port: free } = probe.address();
        probe.close(() => resolve(free));
      });
    });
    const server = spawn(process.execPath, ['src/index.js'], {
      cwd: path.resolve(__dirname, '..', '..'),
      env: { ...process.env, HOST: '127.0.0.1', PORT: String(port) },
      stdio: ['ignore', 'pipe', 'pipe'],
    });
    try {
      await new Promise((resolve, reject) => {
        let output = '';
        const listen = (chunk) => {
          output += chunk;
          if (output.includes('escuchando')) resolve();
        };
        server.stdout.on('data', listen);
        server.stderr.on('data', listen);
        server.once('exit', () => reject(new Error(`El servidor no arrancó: ${output}`)));
      });
      const headers = { Authorization: `Bearer ${tokens.owner}` };
      const url = `http://127.0.0.1:${port}`;
      const { expedient } = await (await fetch(`${url}${base()}`, { headers })).json();
      expect(expedient.documents.map((item) => item.id)).toEqual(docIds);
      expect(expedient.versions).toHaveLength(4);
      const file = await fetch(`${url}/api/documents/${firstVersion.documentId}/content`, { headers });
      expect(sha(Buffer.from(await file.arrayBuffer()))).toBe(firstVersion.sha256);
    } finally {
      if (server.exitCode === null) {
        const closed = new Promise((resolve) => server.once('exit', resolve));
        server.kill();
        await closed;
      }
    }
  });

  test('la baja de la cuenta elimina expediente, versiones y archivos privados', async () => {
    const id = await createClaim('leaving', 'SINT-EXPED-004');
    const uploaded = await upload('leaving', id, [[originals.png, 'x.png', 'image/png']], [types.invoice]);
    const documentId = uploaded.body.expedient.documents[0].id;
    const generated = await post('leaving', `${base(id)}/generate`, {
      generationKey: randomUUID(),
      manifest: {
        schemaVersion: 1,
        documents: [{ documentId, position: 0, pages: [{ sourcePage: 1, position: 0, included: true, rotation: 0 }] }],
      },
    });
    expect(generated.status).toBe(201);
    const keys = (await models.Document.findAll({ where: { ownerUserId: users.leaving } })).map(
      (row) => row.storageKey,
    );
    expect(keys.length).toBeGreaterThanOrEqual(3);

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

    expect(await models.ClaimExpedientVersion.count({ where: { userId: users.leaving } })).toBe(0);
    expect(await models.Document.count({ where: { ownerUserId: users.leaving } })).toBe(0);
    const remaining = await storedFiles();
    expect(keys.filter((key) => remaining.includes(key))).toEqual([]);
  });
});
