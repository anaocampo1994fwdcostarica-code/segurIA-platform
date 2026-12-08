const {
  EMAILS,
  MIGRATIONS,
  classifyFixtureState,
  credentialTarget,
  validateMigrationNames,
  validateTarget,
} = require('../../src/config/run-manual-access-fixtures');

const identity = {
  database: 'seguria_manual',
  currentUser: 'seguria_manual_migrator',
  sessionUser: 'seguria_manual_migrator',
  marker: 'seguria:manual',
  serverAddress: '127.0.0.1/32',
};

describe('guardas de fixtures sintéticos manuales', () => {
  test('acepta únicamente la identidad manual migradora en loopback', () => {
    expect(() => validateTarget(identity)).not.toThrow();
    for (const patch of [
      { database: 'seguria_dev' },
      { currentUser: 'seguria_test_migrator' },
      { sessionUser: 'seguria_demo_migrator' },
      { marker: 'seguria:test' },
      { serverAddress: '10.0.0.5' },
    ]) {
      expect(() => validateTarget({ ...identity, ...patch })).toThrow();
    }
  });

  test('exige el inventario oficial exacto de todas las migraciones y su orden', () => {
    expect(() => validateMigrationNames(MIGRATIONS)).not.toThrow();
    // La lista sale de la carpeta oficial: incluye las más recientes y rechaza una desconocida.
    expect(MIGRATIONS).toContain('20261210000002-account-deletion.js');
    expect(() => validateMigrationNames([...MIGRATIONS, '20991231000000-desconocida.js'])).toThrow();
    expect(() => validateMigrationNames(MIGRATIONS.slice(1))).toThrow();
    expect(() => validateMigrationNames([...MIGRATIONS].reverse())).toThrow();
  });

  test('solo clasifica como nuevo un conjunto totalmente vacío', () => {
    expect(classifyFixtureState({ users: [], organizations: [], memberships: [] })).toBe('empty');
    expect(() => classifyFixtureState({ users: [{ email: EMAILS[0] }], organizations: [], memberships: [] })).toThrow(
      /no se modificó ninguna cuenta/,
    );
  });

  test('limita las entradas del almacén de credenciales al conjunto example.test previsto', () => {
    expect(credentialTarget(EMAILS[0])).toContain('Windows Credential Manager');
    expect(() => credentialTarget('otra.persona@example.test')).toThrow();
    expect(() => credentialTarget('asegurado@example.com')).toThrow();
  });
});
