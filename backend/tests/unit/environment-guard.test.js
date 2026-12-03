const {
  checkEnvironmentTarget,
  checkTestIdentity,
  TEST_MARKER,
  IDENTITY_SQL,
} = require('../../src/config/environment-guard');

describe('checkEnvironmentTarget', () => {
  test.each([
    ['app', 'seguria_test_app'],
    ['migrator', 'seguria_test_migrator'],
  ])('test + seguria_test + usuario de pruebas (%s) es válido', (role, user) => {
    expect(checkEnvironmentTarget({ nodeEnv: 'test', database: 'seguria_test', user, role })).toEqual([]);
  });

  test('test contra seguria_dev se rechaza', () => {
    const problems = checkEnvironmentTarget({
      nodeEnv: 'test',
      database: 'seguria_dev',
      user: 'seguria_app',
      role: 'app',
    });
    expect(problems).toHaveLength(2);
  });

  test('test con el usuario de pruebas de OTRO rol se rechaza', () => {
    const problems = checkEnvironmentTarget({
      nodeEnv: 'test',
      database: 'seguria_test',
      user: 'seguria_test_migrator',
      role: 'app',
    });
    expect(problems).toEqual(['con NODE_ENV=test, el usuario debe ser seguria_test_app']);
  });

  test('desarrollo con seguria_dev es válido', () => {
    expect(
      checkEnvironmentTarget({ nodeEnv: 'development', database: 'seguria_dev', user: 'seguria_app', role: 'app' }),
    ).toEqual([]);
  });

  test('desarrollo contra la base o los usuarios de pruebas se rechaza', () => {
    const problems = checkEnvironmentTarget({
      nodeEnv: 'development',
      database: 'seguria_test',
      user: 'seguria_test_app',
      role: 'app',
    });
    expect(problems).toHaveLength(2);
  });

  test('manual exige la base y el usuario manuales exactos', () => {
    expect(
      checkEnvironmentTarget({
        nodeEnv: 'development',
        appEnv: 'manual',
        database: 'seguria_manual',
        user: 'seguria_manual_app',
        role: 'app',
      }),
    ).toEqual([]);
    expect(
      checkEnvironmentTarget({
        nodeEnv: 'development',
        appEnv: 'manual',
        database: 'seguria_dev',
        user: 'seguria_app',
        role: 'app',
      }),
    ).toHaveLength(2);
  });

  test('producción contra seguria_dev se rechaza', () => {
    expect(
      checkEnvironmentTarget({ nodeEnv: 'production', database: 'seguria_dev', user: 'seguria_app', role: 'app' }),
    ).toEqual(['la base seguria_dev no se permite con NODE_ENV=production']);
  });

  test('producción contra seguria_test se rechaza', () => {
    const problems = checkEnvironmentTarget({
      nodeEnv: 'production',
      database: 'seguria_test',
      user: 'otro',
      role: 'app',
    });
    expect(problems).toContain('la base seguria_test solo se permite con NODE_ENV=test');
  });

  test('los mensajes nunca contienen valores ajenos a los nombres esperados', () => {
    const problems = checkEnvironmentTarget({
      nodeEnv: 'test',
      database: 'secreto-db',
      user: 'secreto-user',
      role: 'app',
    });
    expect(problems.join(' ')).not.toMatch(/secreto/);
  });
});

describe('checkTestIdentity', () => {
  const valid = {
    database: 'seguria_test',
    currentUser: 'seguria_test_app',
    sessionUser: 'seguria_test_app',
    marker: TEST_MARKER,
  };

  test('identidad efectiva correcta', () => {
    expect(checkTestIdentity(valid, 'app')).toEqual([]);
  });

  test.each([
    ['database', 'seguria_dev'],
    ['currentUser', 'seguria_app'],
    ['sessionUser', 'postgres'],
    ['marker', null],
    ['marker', 'otro'],
  ])('rechaza %s=%p', (field, value) => {
    expect(checkTestIdentity({ ...valid, [field]: value }, 'app')).toHaveLength(1);
  });

  test('distingue el rol esperado', () => {
    expect(checkTestIdentity(valid, 'migrator')).toHaveLength(2);
  });

  test('la consulta de identidad incluye las cuatro comprobaciones', () => {
    expect(IDENTITY_SQL).toMatch(/current_database\(\)/);
    expect(IDENTITY_SQL).toMatch(/current_user/);
    expect(IDENTITY_SQL).toMatch(/session_user/);
    expect(IDENTITY_SQL).toMatch(/shobj_description/);
  });
});

describe('checkManualIdentity', () => {
  const { checkManualIdentity, MANUAL_MARKER } = require('../../src/config/environment-guard');
  const valid = {
    database: 'seguria_manual',
    currentUser: 'seguria_manual_app',
    sessionUser: 'seguria_manual_app',
    marker: MANUAL_MARKER,
  };

  test('identidad efectiva manual correcta', () => {
    expect(checkManualIdentity(valid, 'app')).toEqual([]);
  });

  test('rechaza base, usuario o marcador incorrectos', () => {
    expect(checkManualIdentity({ ...valid, database: 'seguria_dev' }, 'app')).toHaveLength(1);
    expect(checkManualIdentity({ ...valid, currentUser: 'seguria_app' }, 'app')).toHaveLength(1);
    expect(checkManualIdentity({ ...valid, marker: 'seguria:dev' }, 'app')).toHaveLength(1);
  });
});
