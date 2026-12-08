// Tarea 1.6: middlewares de autorización por rol y organización (sin base de datos).
const {
  requireActiveOrganization,
  requireOrganizationScope,
  requireRole,
} = require('../../src/middlewares/require-role');

const ORG_A = '11111111-1111-4111-8111-111111111111';
const ORG_B = '22222222-2222-4222-8222-222222222222';

function run(middleware, auth, params = {}) {
  let result = 'not-called';
  middleware({ auth, params }, {}, (error) => {
    result = error ? { status: error.status, code: error.code } : 'next';
  });
  return result;
}

describe('requireRole', () => {
  test('solo pasan los roles enumerados', () => {
    const mw = requireRole('platform_admin');
    expect(run(mw, { role: 'platform_admin' })).toBe('next');
    expect(run(mw, { role: 'insurer_manager' })).toEqual({ status: 403, code: 'FORBIDDEN' });
    expect(run(mw, { role: 'insured' })).toEqual({ status: 403, code: 'FORBIDDEN' });
    expect(run(mw, { role: 'superadmin' })).toEqual({ status: 403, code: 'FORBIDDEN' });
  });

  test('sin req.auth: 401; sin roles: error de programación', () => {
    expect(run(requireRole('insured'), undefined)).toEqual({ status: 401, code: 'UNAUTHENTICATED' });
    expect(() => requireRole()).toThrow(TypeError);
  });
});

describe('requireActiveOrganization', () => {
  const mw = requireActiveOrganization();
  test('gestor con organización activa pasa; sin ella, ORGANIZATION_REQUIRED', () => {
    expect(run(mw, { role: 'insurer_manager', organizationId: ORG_A })).toBe('next');
    expect(run(mw, { role: 'insurer_manager', organizationId: null })).toEqual({
      status: 403,
      code: 'ORGANIZATION_REQUIRED',
    });
  });
  test('otros roles: 403 aunque traigan organización', () => {
    expect(run(mw, { role: 'insured', organizationId: ORG_A })).toEqual({ status: 403, code: 'FORBIDDEN' });
  });
});

describe('requireOrganizationScope', () => {
  const mw = requireOrganizationScope();
  test('gestor: solo su organización; la ajena responde 404 (sin revelar existencia)', () => {
    const auth = { role: 'insurer_manager', organizationId: ORG_A };
    expect(run(mw, auth, { organizationId: ORG_A })).toBe('next');
    expect(run(mw, auth, { organizationId: ORG_B })).toEqual({ status: 404, code: 'NOT_FOUND' });
    expect(run(mw, { role: 'insurer_manager', organizationId: null }, { organizationId: ORG_A })).toEqual({
      status: 404,
      code: 'NOT_FOUND',
    });
  });
  test('admin pasa; asegurado 403', () => {
    expect(run(mw, { role: 'platform_admin' }, { organizationId: ORG_B })).toBe('next');
    expect(run(mw, { role: 'insured' }, { organizationId: ORG_A })).toEqual({ status: 403, code: 'FORBIDDEN' });
  });
});
