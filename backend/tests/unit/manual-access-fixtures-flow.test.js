// Flujo de preparación de fixtures manuales sin PostgreSQL, PowerShell ni bcrypt reales:
// se simulan los tres para verificar las guardas y que ningún secreto llegue a la consola.
jest.mock('node:child_process', () => ({ spawnSync: jest.fn() }));
jest.mock('pg', () => ({ Client: jest.fn() }));
jest.mock('../../src/config/manual-migration-config', () => ({
  loadManualMigrationEnv: jest.fn(),
  assertManualMigrationIdentity: jest.fn(),
}));
jest.mock('../../src/modules/identity-access/password.service', () => ({ hashPassword: jest.fn() }));

const { spawnSync } = require('node:child_process');
const { Client } = require('pg');
const config = require('../../src/config/manual-migration-config');
const password = require('../../src/modules/identity-access/password.service');
const { EMAILS, MIGRATIONS, main } = require('../../src/config/run-manual-access-fixtures');

const identity = {
  database: 'seguria_manual',
  currentUser: 'seguria_manual_migrator',
  sessionUser: 'seguria_manual_migrator',
  marker: 'seguria:manual',
  serverAddress: '127.0.0.1/32',
};
const versions = [
  { document_type: 'privacy_notice', id: 'v-privacy' },
  { document_type: 'terms_and_conditions', id: 'v-terms' },
];
const roles = ['insured', 'insured', 'insurer_manager', 'insurer_manager', 'platform_admin'];
const complete = {
  users: EMAILS.map((email, i) => ({ email, role: roles[i], status: 'active', verified: true })),
  organizations: [
    { legal_id: 'SYNTH-MANUAL-ORG-01', name: 'Aseguradora Ficticia Norte', is_active: true },
    { legal_id: 'SYNTH-MANUAL-ORG-02', name: 'Aseguradora Ficticia Sur', is_active: true },
  ],
  memberships: [
    { email: EMAILS[2], legal_id: 'SYNTH-MANUAL-ORG-01' },
    { email: EMAILS[3], legal_id: 'SYNTH-MANUAL-ORG-02' },
  ],
};
const empty = { users: [], organizations: [], memberships: [] };
const stored = Object.fromEntries(EMAILS.map((email) => [email, `secreto-sintetico-${email}`]));

let client;
let output;
let helper;

function fakeClient({ state = empty, legal = versions, failInsert = false } = {}) {
  let id = 0;
  return {
    connect: jest.fn().mockResolvedValue(),
    end: jest.fn().mockResolvedValue(),
    query: jest.fn(async (sql) => {
      if (/^\s*INSERT/.test(sql)) {
        if (failInsert) throw new Error('fallo sintético de escritura');
        id += 1;
        return { rows: [{ id: `id-${id}` }] };
      }
      if (sql.includes('current_database')) return { rows: [identity] };
      if (sql.includes('SequelizeMeta')) return { rows: MIGRATIONS.map((name) => ({ name })) };
      if (sql.includes('legal_documents')) return { rows: legal };
      if (sql.includes('organization_memberships')) return { rows: state.memberships };
      if (sql.includes('FROM public.organizations')) return { rows: state.organizations };
      if (sql.includes('FROM public.users')) return { rows: state.users };
      return { rows: [] };
    }),
  };
}

const sql = () => client.query.mock.calls.map(([text]) => text.trim());
const actions = () => spawnSync.mock.calls.map(([, args]) => args.at(-1));

async function run(options, helperOutputs = { exists: 'none' }) {
  client = fakeClient(options);
  Client.mockImplementation(function FakeClient() {
    return client;
  });
  helper = helperOutputs;
  await main();
}

beforeEach(() => {
  process.exitCode = undefined;
  output = [];
  for (const method of ['log', 'error']) {
    jest.spyOn(console, method).mockImplementation((line) => output.push(line));
  }
  config.loadManualMigrationEnv.mockReturnValue({ DB_NAME: 'seguria_manual' });
  config.assertManualMigrationIdentity.mockResolvedValue();
  password.hashPassword.mockResolvedValue('hash-sintetico');
  spawnSync.mockImplementation((command, args) => ({ status: 0, stdout: helper[args.at(-1)] ?? '' }));
});

afterEach(() => {
  process.exitCode = undefined;
});

test('crea el conjunto en una transacción y guarda las credenciales sin mostrarlas', async () => {
  await run();
  expect(process.exitCode).toBeUndefined();
  expect(sql()).toEqual(expect.arrayContaining(['BEGIN', 'COMMIT']));
  expect(sql().filter((text) => text.startsWith('INSERT'))).toHaveLength(13);
  expect(actions()).toEqual(['exists', 'store']);
  const saved = JSON.parse(spawnSync.mock.calls[1][2].input);
  expect(Object.keys(saved)).toEqual(EMAILS);
  for (const secret of Object.values(saved)) expect(output.join(' ')).not.toContain(secret);
  expect(client.end).toHaveBeenCalled();
});

test('reutiliza credenciales completas sin volver a guardarlas', async () => {
  await run({}, { exists: 'complete', read: JSON.stringify(stored) });
  expect(actions()).toEqual(['exists', 'read']);
  expect(sql()).toContain('COMMIT');
});

test('conjunto ya preparado: no escribe nada', async () => {
  await run({ state: complete }, { exists: 'complete', read: JSON.stringify(stored) });
  expect(process.exitCode).toBeUndefined();
  expect(sql()).not.toContain('BEGIN');
  expect(output.join(' ')).toContain('sin cambios');
  expect(output.join(' ')).not.toContain('secreto-sintetico');
});

test.each([
  ['cuentas sin credenciales locales', { state: complete }, { exists: 'none' }],
  ['credenciales parciales', {}, { exists: 'partial' }],
  ['estado desconocido del almacén', {}, { exists: 'otro' }],
  ['almacén ilegible', {}, { exists: 'complete', read: 'no-es-json' }],
  ['almacén con otras cuentas', {}, { exists: 'complete', read: '{}' }],
  ['sin versiones legales', { legal: [] }, { exists: 'none' }],
])('rechaza sin escribir: %s', async (name, options, outputs) => {
  await run(options, outputs);
  expect(process.exitCode).toBe(1);
  expect(sql().some((text) => text.startsWith('INSERT'))).toBe(false);
});

test('un fallo de escritura revierte la transacción', async () => {
  await run({ failInsert: true });
  expect(process.exitCode).toBe(1);
  expect(sql()).toContain('ROLLBACK');
  expect(sql()).not.toContain('COMMIT');
  expect(actions()).not.toContain('store');
});

test('un fallo del ayudante de PowerShell no expone detalles', async () => {
  client = fakeClient();
  Client.mockImplementation(function FakeClient() {
    return client;
  });
  spawnSync.mockReturnValue({ status: 1, stdout: 'dato-que-no-debe-salir' });
  await main();
  expect(process.exitCode).toBe(1);
  expect(output.join(' ')).not.toContain('dato-que-no-debe-salir');
});

test('configuración rechazada: ni siquiera abre la conexión', async () => {
  config.loadManualMigrationEnv.mockImplementation(() => {
    throw new Error('entorno sintético no válido');
  });
  Client.mockClear();
  await main();
  expect(process.exitCode).toBe(1);
  expect(Client).not.toHaveBeenCalled();
});
