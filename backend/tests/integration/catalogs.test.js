// Catálogos persistentes y contactos por póliza (HU-33) contra seguria_test.
process.env.RATE_LIMIT_MAX = '10000';

const path = require('node:path');
const { spawnSync } = require('node:child_process');
const { randomUUID } = require('node:crypto');
const { Op } = require('sequelize');
const request = require('supertest');
const app = require('../../src/app');
const security = require('../../src/config/security');
const models = require('../../src/database/models');
const { RESERVED_PREFIXES } = require('../../src/config/env-files');
const { buildAccessContext } = require('../../src/shared/access/access-context');
const { encryptPolicyNumber } = require('../../src/shared/crypto/policy-number-crypto');
const assistance = require('../../src/modules/assistance/assistance.service');
const { hashPassword } = require('../../src/modules/identity-access/password.service');
const { resetAuthRateLimits } = require('../../src/modules/identity-access/auth.routes');
const { withTestDatabase } = require('../support/assert-test-database');
const { deleteAuthArtifacts } = require('../support/auth-fixtures');
const { createTestUser, releaseTestAdmins } = require('../support/test-admin');
const { runTestDbCli, runTestDbCliOrThrow, backendDir } = require('../support/test-db-cli');

jest.setTimeout(60_000);

const DOMAIN = '@catalogs.example.test';
const LEGAL_PREFIX = 'SINT-CATALOG-';
const PASSWORD = 'Frase de prueba sintética 2026';
const MIGRATION = '20261218000002-create-catalog-items.js';
const today = new Date().toISOString().slice(0, 10);
const users = {};
const tokens = {};
let organizationA;
let organizationB;

function removeCatalogRows() {
  const env = Object.fromEntries(
    Object.entries(process.env).filter(([name]) => !RESERVED_PREFIXES.some((prefix) => name.startsWith(prefix))),
  );
  const script = path.join(__dirname, '..', 'support', 'catalog-cleanup-cli.js');
  const result = spawnSync(process.execPath, [script], { cwd: backendDir, env, encoding: 'utf8', timeout: 60_000 });
  if (result.status !== 0) throw new Error(`catalog-cleanup-cli falló: ${result.stderr}`);
}

async function clear() {
  await releaseTestAdmins();
  const people = await models.User.findAll({ where: { email: { [Op.endsWith]: DOMAIN } }, attributes: ['id'] });
  const userIds = people.map((row) => row.id);
  const organizations = await models.Organization.findAll({
    where: { legalId: { [Op.startsWith]: LEGAL_PREFIX } },
    attributes: ['id'],
  });
  const organizationIds = organizations.map((row) => row.id);
  await withTestDatabase(models.sequelize, async (transaction) => {
    await models.ClaimTracking.destroy({ where: { userId: userIds }, transaction });
    await models.Policy.destroy({ where: { ownerUserId: userIds }, transaction });
    await models.InsuranceProduct.destroy({ where: { organizationId: organizationIds }, transaction });
    await models.AssistanceContact.destroy({ where: { organizationId: organizationIds }, transaction });
    await models.AssistanceProvider.destroy({ where: { organizationId: organizationIds }, transaction });
  });
  removeCatalogRows();
  await withTestDatabase(models.sequelize, async (transaction) => {
    await deleteAuthArtifacts(transaction, userIds);
    await models.OrganizationMembership.destroy({ where: { userId: userIds }, transaction });
    await models.User.destroy({ where: { id: userIds }, transaction });
    await models.Organization.destroy({ where: { id: organizationIds }, transaction });
  });
}

async function createUser(local, role, passwordHash, organizationId) {
  users[local] = await createTestUser(models.User, {
    fullName: `Persona sintética ${local}`,
    email: `${local.toLowerCase()}${DOMAIN}`,
    passwordHash,
    role,
    status: 'active',
    emailVerifiedAt: new Date(),
  });
  if (organizationId) await models.OrganizationMembership.create({ userId: users[local].id, organizationId });
  const login = await request(app)
    .post('/api/auth/login')
    .set('Origin', security.CORS_ALLOWED_ORIGINS[0])
    .send({ email: `${local.toLowerCase()}${DOMAIN}`, password: PASSWORD });
  expect(login.status).toBe(200);
  tokens[local] = login.body.accessToken;
}

const get = (url, who) => request(app).get(url).set('Authorization', `Bearer ${tokens[who]}`);
const send = (method, url, who, body) =>
  request(app)[method](url).set('Authorization', `Bearer ${tokens[who]}`).send(body);
const GLOBAL = '/api/admin/catalogs';
const OWN = '/api/organizations/current/catalogs';
const codes = (response) => response.body.items.map((item) => item.code);

async function createPolicy(owner, insurerOrganizationId) {
  const number = encryptPolicyNumber(`SINT-${randomUUID()}`);
  // Una póliza con aseguradora exige un producto de esa aseguradora.
  const product = insurerOrganizationId
    ? await models.InsuranceProduct.create({
        organizationId: insurerOrganizationId,
        policyType: 'medical',
        name: 'Producto de póliza sintética',
        productCode: `SINT-${randomUUID()}`,
      })
    : null;
  return models.Policy.create({
    ownerUserId: users[owner].id,
    insurerOrganizationId,
    insuranceProductId: product?.id ?? null,
    policyType: 'medical',
    policyNumberEncrypted: number.encrypted,
    policyNumberHash: number.hash,
  });
}

beforeAll(async () => {
  const passwordHash = await hashPassword(PASSWORD);
  await clear();
  await resetAuthRateLimits();
  organizationA = await models.Organization.create({ name: 'Aseguradora sintética A', legalId: `${LEGAL_PREFIX}A` });
  organizationB = await models.Organization.create({ name: 'Aseguradora sintética B', legalId: `${LEGAL_PREFIX}B` });
  await createUser('insured', 'insured', passwordHash);
  await createUser('other', 'insured', passwordHash);
  await createUser('managerA', 'insurer_manager', passwordHash, organizationA.id);
  await createUser('managerB', 'insurer_manager', passwordHash, organizationB.id);
  await createUser('admin', 'platform_admin', passwordHash);
});

afterAll(async () => {
  await clear();
  await models.sequelize.close();
});

test('datos iniciales: solo lo que ya existía, y lectura pública limitada a dos catálogos', async () => {
  const provinces = await get('/api/catalogs/province', 'insured');
  expect(provinces.body.items.map((item) => item.label)).toEqual([
    'San José',
    'Alajuela',
    'Cartago',
    'Heredia',
    'Guanacaste',
    'Puntarenas',
    'Limón',
  ]);
  expect(provinces.body.items.every((item) => item.source === null)).toBe(true);
  const faq = await request(app).get('/api/public/catalogs/public_faq');
  expect(faq.status).toBe(200);
  expect(faq.body.items).toHaveLength(5);
  expect(Object.keys(faq.body.items[0]).sort()).toEqual(['code', 'label', 'source', 'value']);
  const contact = await request(app).get('/api/public/catalogs/public_contact');
  expect(contact.body.items).toEqual([expect.objectContaining({ value: '+506 8422-9991' })]);
  for (const catalog of ['province', 'specialty', 'product_category', 'no_existe'])
    expect((await request(app).get(`/api/public/catalogs/${catalog}`)).status).toBe(404);
  expect((await request(app).get('/api/catalogs/province')).status).toBe(401);
  expect((await get('/api/catalogs/no_existe', 'insured')).status).toBe(404);
});

test('matriz de roles y aislamiento entre dos aseguradoras', async () => {
  const input = { code: 'salud', label: 'Salud sintética' };
  for (const who of ['insured', 'admin']) expect((await send('post', `${OWN}/specialty`, who, input)).status).toBe(403);
  for (const who of ['insured', 'managerA'])
    expect((await send('post', `${GLOBAL}/specialty`, who, input)).status).toBe(403);
  expect(
    (await send('post', `${OWN}/specialty`, 'managerA', { ...input, organizationId: organizationB.id })).status,
  ).toBe(400);
  expect((await send('post', `${OWN}/province`, 'managerA', input)).status).toBe(403);

  const global = await send('post', `${GLOBAL}/specialty`, 'admin', { code: 'global', label: 'Global sintética' });
  const own = await send('post', `${OWN}/specialty`, 'managerA', input);
  expect([global.status, own.status]).toEqual([201, 201]);
  expect(global.body.item.scope).toBe('global');
  expect(own.body.item.scope).toBe('organization');
  const stored = await models.CatalogItem.findByPk(own.body.item.id);
  expect([stored.organizationId, stored.createdBy]).toEqual([organizationA.id, users.managerA.id]);

  expect(codes(await get(`${OWN}/specialty`, 'managerB'))).toEqual([]);
  expect(codes(await get('/api/catalogs/specialty', 'managerB'))).toEqual(['global']);
  expect(codes(await get('/api/catalogs/specialty', 'managerA'))).toEqual(expect.arrayContaining(['global', 'salud']));
  expect(codes(await get(`${GLOBAL}/specialty`, 'admin'))).toEqual(['global']);
  expect(codes(await get('/api/catalogs/specialty', 'admin'))).toEqual(['global']);
  // Sin póliza vinculada solo se ve lo global; con póliza de A, además lo de A.
  expect(codes(await get('/api/catalogs/specialty', 'insured'))).toEqual(['global']);
  await createPolicy('insured', organizationA.id);
  expect(codes(await get('/api/catalogs/specialty', 'insured'))).toEqual(expect.arrayContaining(['global', 'salud']));

  const change = { label: 'Cambio ajeno' };
  const ownUrl = `specialty/${own.body.item.id}`;
  const globalUrl = `specialty/${global.body.item.id}`;
  expect((await send('patch', `${OWN}/${ownUrl}`, 'managerB', change)).status).toBe(404);
  expect((await send('patch', `${OWN}/${globalUrl}`, 'managerA', change)).status).toBe(404);
  expect((await send('patch', `${GLOBAL}/${ownUrl}`, 'admin', change)).status).toBe(404);

  const off = await send('patch', `${OWN}/${ownUrl}`, 'managerA', { isActive: false });
  expect(off.body.item).toMatchObject({ isActive: false, label: 'Salud sintética' });
  expect(codes(await get('/api/catalogs/specialty', 'insured'))).toEqual(['global']);
  expect(
    await models.AuditLog.count({
      where: { resourceId: own.body.item.id, action: ['catalog.item_created', 'catalog.item_updated'] },
    }),
  ).toBe(2);
});

test('unicidad por alcance, padre coherente, identidad inmutable y borrado rechazado', async () => {
  const input = { code: 'repetido', label: 'Repetido' };
  const first = await send('post', `${GLOBAL}/service`, 'admin', input);
  expect(first.status).toBe(201);
  expect((await send('post', `${GLOBAL}/service`, 'admin', input)).status).toBe(409);
  const ownA = await send('post', `${OWN}/service`, 'managerA', input);
  expect(ownA.status).toBe(201);
  expect((await send('post', `${OWN}/service`, 'managerA', input)).status).toBe(409);
  expect((await send('post', `${OWN}/service`, 'managerB', input)).status).toBe(201);

  const canton = { code: 'canton-sintetico', label: 'Cantón sintético' };
  expect((await send('post', `${GLOBAL}/canton`, 'admin', canton)).status).toBe(400);
  for (const parentId of [randomUUID(), first.body.item.id])
    expect((await send('post', `${GLOBAL}/canton`, 'admin', { ...canton, parentId })).status).toBe(400);
  const province = await models.CatalogItem.findOne({ where: { catalogCode: 'province', code: 'heredia' } });
  expect((await send('post', `${GLOBAL}/canton`, 'admin', { ...canton, parentId: province.id })).status).toBe(201);
  const child = { code: 'hijo', label: 'Hijo', parentId: ownA.body.item.id };
  expect((await send('post', `${OWN}/service`, 'managerB', child)).status).toBe(400);
  expect((await send('post', `${GLOBAL}/service`, 'admin', child)).status).toBe(400);
  expect((await send('post', `${OWN}/service`, 'managerA', child)).status).toBe(201);

  // La base repite las reglas aunque se omita el servicio.
  await expect(
    models.CatalogItem.create({
      catalogCode: 'service',
      organizationId: organizationB.id,
      parentId: ownA.body.item.id,
      code: 'directo',
      label: 'Directo',
      createdBy: users.admin.id,
    }),
  ).rejects.toThrow('Elemento padre incoherente');
  await expect(models.CatalogItem.update({ code: 'otro' }, { where: { id: first.body.item.id } })).rejects.toThrow(
    'inmutable',
  );
  await expect(models.CatalogItem.destroy({ where: { id: first.body.item.id } })).rejects.toThrow('se desactivan');
  expect(await models.CatalogItem.findByPk(first.body.item.id)).not.toBeNull();
});

test('la categoría de producto debe ser global o de la propia organización y estar activa', async () => {
  const mine = await send('post', `${OWN}/product_category`, 'managerA', { code: 'a', label: 'Categoría A' });
  const theirs = await send('post', `${OWN}/product_category`, 'managerB', { code: 'b', label: 'Categoría B' });
  const product = (categoryItemId, productCode) => ({
    policyType: 'medical',
    name: 'Producto sintético',
    productCode,
    categoryItemId,
  });
  const url = '/api/organizations/current/insurance-products';
  expect((await send('post', url, 'managerA', product(theirs.body.item.id, 'P-1'))).status).toBe(400);
  const created = await send('post', url, 'managerA', product(mine.body.item.id, 'P-2'));
  expect(created.status).toBe(201);
  expect(created.body.product.category).toEqual({ id: mine.body.item.id, label: 'Categoría A' });
  const listed = (await get(url, 'managerA')).body.products.find((item) => item.productCode === 'P-2');
  expect(listed.category.label).toBe('Categoría A');
  await send('patch', `${OWN}/product_category/${mine.body.item.id}`, 'managerA', { isActive: false });
  expect((await send('post', url, 'managerA', product(mine.body.item.id, 'P-3'))).status).toBe(400);
  expect((await send('post', url, 'managerA', product(null, 'P-4'))).body.product.category).toBeNull();
});

test('HU-33: solo contactos vigentes de la aseguradora de la póliza del trámite', async () => {
  const provider = async (who, name, visibility = 'insured', policyType = 'medical', withContact = true) => {
    const created = await send('post', '/api/organizations/current/providers', who, {
      name: `Proveedor ${name}`,
      dataOrigin: 'synthetic',
      category: 'medical',
      policyType,
      sourceName: 'Fuente sintética',
      sourceUrl: null,
      sourceUpdatedAt: today,
      effectiveFrom: today,
      visibility,
      verificationConfirmed: true,
    });
    expect(created.status).toBe(201);
    if (!withContact) return;
    const contact = await send(
      'post',
      `/api/organizations/current/providers/${created.body.provider.id}/contacts`,
      who,
      {
        name: `Contacto ${name}`,
        phone: '0000-0000',
        sourceName: 'Fuente sintética',
        sourceUrl: null,
        sourceUpdatedAt: today,
        verificationConfirmed: true,
      },
    );
    expect(contact.status).toBe(201);
  };
  await provider('managerA', 'visible');
  await provider('managerA', 'interno', 'organization');
  await provider('managerB', 'ajeno');
  await provider('managerA', 'vehicular', 'insured', 'auto', false);
  const linked = await createPolicy('insured', organizationA.id);
  await createPolicy('insured', organizationB.id);
  const unlinked = await createPolicy('insured', null);
  const medicalDirectory = await get('/api/providers?policyType=medical', 'insured');
  expect(medicalDirectory.status).toBe(200);
  expect(medicalDirectory.body.providers.map((item) => item.name)).toContain('Proveedor visible');
  expect(medicalDirectory.body.providers.map((item) => item.name)).not.toContain('Proveedor vehicular');
  const claim = (policy) =>
    models.ClaimTracking.create({
      userId: users.insured.id,
      policyId: policy.id,
      claimType: 'reimbursement',
      insuranceType: 'medical',
      title: 'Trámite sintético',
      status: 'draft',
      eventDate: today,
      amountRequested: '1000.00',
      amountReceived: '0.00',
      currency: 'CRC',
    });
  const withInsurer = await claim(linked);
  const view = await get(`/api/claims/${withInsurer.id}/insights`, 'insured');
  expect(view.status).toBe(200);
  expect(view.body.contacts).toEqual([
    expect.objectContaining({ name: 'Contacto visible', dataOrigin: 'synthetic', providerName: 'Proveedor visible' }),
  ]);
  expect(view.body.contacts[0].source).toMatchObject({ name: 'Fuente sintética', updatedAt: today });
  expect(JSON.stringify(view.body.guidance)).not.toContain('Contacto visible');
  const without = await claim(unlinked);
  expect((await get(`/api/claims/${without.id}/insights`, 'insured')).body.contacts).toEqual([]);

  expect((await get(`/api/claims/${withInsurer.id}/insights`, 'other')).status).toBe(404);
  const foreign = buildAccessContext({ userId: users.other.id, sessionId: randomUUID(), role: 'insured' });
  await expect(assistance.contactsForPolicy(foreign, linked.id)).rejects.toMatchObject({ status: 404 });
});

test('la migración no se revierte con filas de usuarios y sí cuando solo quedan las iniciales', async () => {
  // La migración de expedientes añade una FK a este catálogo; se revierte antes
  // de probar el rollback de catálogo y db:migrate la vuelve a aplicar al final.
  // La corrección de etiquetas se revierte primero para que vuelva a aplicarse detrás de la anterior.
  runTestDbCliOrThrow(['db:migrate:undo', '--name', '20261219000002-fix-document-type-labels.js']);
  runTestDbCliOrThrow(['db:migrate:undo', '--name', '20261219000001-claim-expedients.js']);
  const refused = runTestDbCli(['db:migrate:undo', '--name', MIGRATION]);
  expect(refused.status).not.toBe(0);
  expect(refused.output).toContain('No se revierte');
  await clear();
  runTestDbCliOrThrow(['db:migrate:undo', '--name', MIGRATION]);
  runTestDbCliOrThrow(['db:migrate']);
  expect(await models.CatalogItem.count()).toBe(21);
});
