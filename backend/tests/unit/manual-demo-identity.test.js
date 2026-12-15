const { TARGETS, renameFixtures } = require('../../src/config/run-manual-demo-identity');
const { ORGANIZATIONS, USERS, classifyFixtureState } = require('../../src/config/run-manual-access-fixtures');

const identity = {
  database: 'seguria_manual',
  currentUser: 'seguria_manual_migrator',
  sessionUser: 'seguria_manual_migrator',
  marker: 'seguria:manual',
  serverAddress: '127.0.0.1/32',
};

const FIXTURES = TARGETS.filter((item) => !item.optional);
const label = (item) => item.key ?? item.legacyName;

// Base en memoria: nombre actual por registro.
function fakeClient(initial, target = identity, present = TARGETS) {
  const names = new Map(present.map((item) => [label(item), initial(item)]));
  const statements = [];
  const query = async (sql, params = []) => {
    statements.push(sql);
    if (sql.includes('current_database()')) return { rows: [target] };
    if (sql.startsWith('SELECT id, name')) {
      const found = present.filter((item) => !item.key && params[0].includes(names.get(label(item))));
      return { rows: found.map((item) => ({ id: label(item), current: names.get(label(item)) })) };
    }
    if (sql.startsWith('SELECT full_name') || sql.startsWith('SELECT name')) {
      return { rows: names.has(params[0]) ? [{ current: names.get(params[0]) }] : [] };
    }
    if (sql.startsWith('UPDATE')) names.set(params[1], params[0]);
    return { rows: [] };
  };
  const all = (field) => present.every((item) => names.get(label(item)) === item[field]);
  const updates = () => statements.filter((sql) => sql.startsWith('UPDATE'));
  return { query, all, updates, statements };
}

describe('nombres de demostración del entorno manual', () => {
  test('aplica una sola vez, es idempotente y se puede revertir', async () => {
    const client = fakeClient((item) => item.legacyName);
    const total = TARGETS.length;
    expect(await renameFixtures(client, 'apply')).toMatchObject({ changed: total, total });
    expect(client.all('name')).toBe(true);
    expect(await renameFixtures(client, 'apply')).toMatchObject({ changed: 0 });
    expect(await renameFixtures(client, 'revert')).toMatchObject({ changed: total });
    expect(client.all('legacyName')).toBe(true);
  });

  test('omite los registros de ensayo que no existen, pero exige las fixtures', async () => {
    const client = fakeClient((item) => item.legacyName, identity, FIXTURES);
    expect(await renameFixtures(client, 'apply')).toMatchObject({ changed: 7, total: 7 });
    const incomplete = fakeClient((item) => item.legacyName, identity, FIXTURES.slice(1));
    await expect(renameFixtures(incomplete, 'apply')).rejects.toThrow(/no se modificó nada/);
    expect(incomplete.updates()).toHaveLength(0);
  });

  test('solo actualiza el nombre visible', async () => {
    const client = fakeClient((item) => item.legacyName);
    await renameFixtures(client, 'apply');
    expect(client.updates()).toHaveLength(TARGETS.length);
    for (const sql of client.updates()) {
      expect(sql).toMatch(/^UPDATE public\.\w+ SET (full_name|name) = \$1 WHERE (email|legal_id|id) = \$2$/);
    }
  });

  test('las fixtures reconocen el conjunto antes y después de renombrar', () => {
    const state = (field) => ({
      users: USERS.map(({ email, role }) => ({ email, role, status: 'active', verified: true })),
      organizations: ORGANIZATIONS.map((org) => ({ legal_id: org.legalId, name: org[field], is_active: true })),
      memberships: USERS.filter((user) => user.organization).map((user) => ({
        email: user.email,
        legal_id: ORGANIZATIONS.find((org) => org.key === user.organization).legalId,
      })),
    });
    expect(classifyFixtureState(state('name'))).toBe('complete');
    expect(classifyFixtureState(state('legacyName'))).toBe('complete');
  });

  test('status no escribe', async () => {
    const client = fakeClient((item) => item.legacyName);
    expect(await renameFixtures(client, 'status')).toMatchObject({ changed: 0, pending: TARGETS.length });
    expect(client.updates()).toHaveLength(0);
  });

  test('no cambia nada ante un nombre ajeno u otra base', async () => {
    const foreign = fakeClient((item) => (item.key === FIXTURES[6].key ? 'Nombre editado a mano' : item.legacyName));
    await expect(renameFixtures(foreign, 'apply')).rejects.toThrow(/no se modificó nada/);
    const other = fakeClient((item) => item.legacyName, { ...identity, database: 'seguria_dev' });
    await expect(renameFixtures(other, 'apply')).rejects.toThrow(/Objetivo manual rechazado/);
    for (const client of [foreign, other]) {
      expect(client.updates()).toHaveLength(0);
      expect(client.statements.at(-1)).toBe('ROLLBACK');
    }
  });
});
