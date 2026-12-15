const { seedProviders, FIXTURES, PROVINCES, SOURCE } = require('../../src/config/run-manual-provider-seed');
const { MIGRATIONS } = require('../../src/config/run-manual-access-fixtures');

const identity = {
  database: 'seguria_manual',
  currentUser: 'seguria_manual_migrator',
  sessionUser: 'seguria_manual_migrator',
  marker: 'seguria:manual',
  serverAddress: '127.0.0.1',
};
function fakeClient(target = identity) {
  const providers = new Map();
  const contacts = new Map();
  const statements = [];
  const query = jest.fn(async (sql, values = []) => {
    statements.push(sql);
    if (sql.includes('current_database()')) return { rows: [target] };
    if (sql.includes('SequelizeMeta')) return { rows: MIGRATIONS.map((name) => ({ name })) };
    if (sql.startsWith('SELECT (SELECT count'))
      return { rows: [{ providers: providers.size, contacts: contacts.size }] };
    if (sql.includes('SELECT o.id')) return { rows: [{ organization_id: values[0], manager_id: values[1] }] };
    if (sql.startsWith('SELECT organization_id'))
      return { rows: providers.has(values[0]) ? [providers.get(values[0])] : [] };
    if (sql.startsWith('SELECT provider_id')) return { rows: contacts.has(values[0]) ? [contacts.get(values[0])] : [] };
    if (sql.startsWith('INSERT INTO public.assistance_providers'))
      providers.set(values[0], { organization_id: values[1], data_origin: 'synthetic', source_name: SOURCE });
    if (sql.startsWith('INSERT INTO public.assistance_contacts'))
      contacts.set(values[0], {
        provider_id: values[1],
        organization_id: values[2],
        data_origin: 'synthetic',
        source_name: SOURCE,
      });
    return { rows: [] };
  });
  return { query, providers, contacts, statements };
}

test('cubre siete provincias, once categorías y dos organizaciones con contactos seguros', () => {
  expect(FIXTURES).toHaveLength(42);
  expect(new Set(FIXTURES.map((f) => f.id)).size).toBe(42);
  expect(new Set(FIXTURES.map((f) => f.province))).toEqual(new Set(PROVINCES));
  for (const organization of ['north', 'south']) {
    expect(new Set(FIXTURES.filter((f) => f.organizationKey === organization).map((f) => f.category)).size).toBe(11);
  }
  for (const row of FIXTURES) expect(row.email).toMatch(/@example\.test$/);
});

test('inserta una vez, conserva registros previos y nunca actualiza o elimina', async () => {
  const client = fakeClient();
  client.providers.set('preexisting', { organization_id: 'other', data_origin: 'institutional' });
  expect(await seedProviders(client, 'apply')).toMatchObject({ inserted: 42, contactsInserted: 42 });
  expect(await seedProviders(client, 'apply')).toMatchObject({ inserted: 0, contactsInserted: 0 });
  expect(await seedProviders(client, 'status')).toMatchObject({ inserted: 0 });
  expect(client.providers.get('preexisting')).toEqual({ organization_id: 'other', data_origin: 'institutional' });
  expect(client.statements.some((sql) => /^(UPDATE|DELETE|TRUNCATE|ALTER|DROP)/.test(sql))).toBe(false);
});

test.each(['seguria_dev', 'seguria_test', 'seguria_demo'])('rechaza %s antes de insertar', async (database) => {
  const client = fakeClient({ ...identity, database });
  await expect(seedProviders(client, 'apply')).rejects.toThrow();
  expect(client.statements).toContain('ROLLBACK');
  expect(client.providers.size).toBe(0);
});

test('rechaza colisiones y marcadores ajenos', async () => {
  const client = fakeClient();
  client.providers.set(FIXTURES[0].id, {
    organization_id: 'other',
    data_origin: 'institutional',
    source_name: 'other',
  });
  await expect(seedProviders(client, 'apply')).rejects.toThrow('Colisión');
  await expect(seedProviders(fakeClient({ ...identity, marker: 'seguria:production' }), 'apply')).rejects.toThrow();
  await expect(seedProviders(fakeClient(), 'undo')).rejects.toThrow();
});
