// Tarea 1.7: AccessContext sin base de datos. Identificadores sintéticos.
const {
  ACTIONS,
  AGGREGATE_MIN_COHORT,
  CLASSIFICATIONS: C,
  assertAccess,
  attachAccessContext,
  authorize,
  buildAccessContext,
  canPublishAggregate,
  organizationScope,
  ownerScope,
} = require('../../src/shared/access/access-context');

const U1 = '11111111-1111-4111-8111-111111111111';
const U2 = '22222222-2222-4222-8222-222222222222';
const S1 = '33333333-3333-4333-8333-333333333333';
const ORG_A = '44444444-4444-4444-8444-444444444444';
const ORG_B = '55555555-5555-4555-8555-555555555555';

const insured = buildAccessContext({ userId: U1, sessionId: S1, role: 'insured', organizationId: null });
const manager = buildAccessContext({ userId: U2, sessionId: S1, role: 'insurer_manager', organizationId: ORG_A });
const admin = buildAccessContext({ userId: U2, sessionId: S1, role: 'platform_admin', organizationId: null });
const allowed = (ctx, action, resource) => authorize(ctx, action, resource).allowed;

describe('buildAccessContext', () => {
  test('construye un contexto inmutable solo con los campos verificados', () => {
    const ctx = buildAccessContext({ userId: U1, sessionId: S1, role: 'insured', organizationId: null, extra: 'x' });
    expect(ctx).toEqual({ userId: U1, sessionId: S1, role: 'insured', organizationId: null });
    expect(Object.isFrozen(ctx)).toBe(true);
  });

  test('solo el gestor conserva organización (no se hereda por manipulación)', () => {
    const ctx = buildAccessContext({ userId: U1, sessionId: S1, role: 'platform_admin', organizationId: ORG_A });
    expect(ctx.organizationId).toBeNull();
    expect(buildAccessContext({ userId: U1, sessionId: S1, role: 'insurer_manager' }).organizationId).toBeNull();
  });

  test.each([
    undefined,
    null,
    'texto',
    { userId: 'no-uuid', sessionId: S1, role: 'insured' },
    { userId: U1, sessionId: 'x', role: 'insured' },
    { userId: U1, sessionId: S1, role: 'superadmin' },
    { userId: U1, sessionId: S1, role: 'insured', organizationId: 'org' },
  ])('origen inválido → 401 (%#)', (auth) => {
    expect(() => buildAccessContext(auth)).toThrow(expect.objectContaining({ status: 401 }));
  });
});

describe('authorize: denegación por defecto', () => {
  test('contexto no construido por el servidor, acción o clasificación desconocidas', () => {
    const forged = { userId: U1, sessionId: S1, role: 'insured', organizationId: null };
    const own = { classification: C.PERSONAL_PRIVATE, ownerUserId: U1 };
    expect(authorize(forged, ACTIONS.READ, own)).toEqual({ allowed: false, reason: 'invalid_context' });
    expect(authorize(insured, 'delete_all', own).allowed).toBe(false);
    expect(authorize(insured, ACTIONS.READ, null).allowed).toBe(false);
    expect(authorize(insured, ACTIONS.READ, { classification: 'secret' }).reason).toBe('unknown_classification');
  });

  test('información pública: solo lectura', () => {
    expect(allowed(insured, ACTIONS.READ, { classification: C.PUBLIC })).toBe(true);
    expect(allowed(admin, ACTIONS.MANAGE, { classification: C.PUBLIC })).toBe(false);
  });
});

describe('authorize: recursos privados', () => {
  test.each([C.INDIVIDUAL_POLICY, C.PERSONAL_PRIVATE])('%s solo para el asegurado dueño', (classification) => {
    for (const action of Object.values(ACTIONS)) {
      expect(allowed(insured, action, { classification, ownerUserId: U1 })).toBe(true);
    }
    expect(allowed(insured, ACTIONS.READ, { classification, ownerUserId: U2 })).toBe(false);
    expect(allowed(insured, ACTIONS.READ, { classification })).toBe(false);
  });

  test('el administrador no es un permiso universal de lectura (ni metadatos privados)', () => {
    for (const action of Object.values(ACTIONS)) {
      expect(allowed(admin, action, { classification: C.PERSONAL_PRIVATE, ownerUserId: U2 })).toBe(false);
      expect(allowed(admin, action, { classification: C.INDIVIDUAL_POLICY, ownerUserId: U2 })).toBe(false);
    }
  });

  test('el gestor nunca accede a pólizas ni datos privados, ni siquiera de "su" organización', () => {
    const resource = { classification: C.INDIVIDUAL_POLICY, ownerUserId: U2, organizationId: ORG_A };
    expect(authorize(manager, ACTIONS.READ, resource).reason).toBe('private_role_denied');
  });
});

describe('authorize: recursos institucionales', () => {
  const docA = { classification: C.INSTITUTIONAL, organizationId: ORG_A, published: true };
  const docB = { classification: C.INSTITUTIONAL, organizationId: ORG_B, published: true };

  test('gestor: solo su organización', () => {
    expect(allowed(manager, ACTIONS.MANAGE, docA)).toBe(true);
    expect(allowed(manager, ACTIONS.READ, docB)).toBe(false);
    const orphan = buildAccessContext({ userId: U2, sessionId: S1, role: 'insurer_manager', organizationId: null });
    expect(allowed(orphan, ACTIONS.READ, docA)).toBe(false);
    expect(allowed(manager, ACTIONS.READ, { classification: C.INSTITUTIONAL })).toBe(false);
  });

  test('administrador: solo metadatos; asegurado: solo lectura de lo publicado', () => {
    expect(allowed(admin, ACTIONS.READ_METADATA, docB)).toBe(true);
    expect(allowed(admin, ACTIONS.READ, docB)).toBe(false);
    expect(allowed(insured, ACTIONS.READ, docA)).toBe(true);
    expect(allowed(insured, ACTIONS.READ, { ...docA, published: false })).toBe(false);
    expect(allowed(insured, ACTIONS.MANAGE, docA)).toBe(false);
  });
});

describe('ayudantes de alcance', () => {
  test('assertAccess responde 404 ante lo ajeno', () => {
    const own = { classification: C.PERSONAL_PRIVATE, ownerUserId: U1 };
    expect(assertAccess(insured, ACTIONS.READ, own)).toBe(own);
    expect(() => assertAccess(admin, ACTIONS.READ, own)).toThrow(expect.objectContaining({ status: 404 }));
  });

  test('ownerScope y organizationScope toman el dueño del contexto', () => {
    expect(ownerScope(insured)).toEqual({ userId: U1 });
    expect(ownerScope(insured, 'ownerUserId')).toEqual({ ownerUserId: U1 });
    expect(() => ownerScope(admin)).toThrow(expect.objectContaining({ status: 404 }));
    expect(() => ownerScope(undefined)).toThrow(expect.objectContaining({ status: 404 }));
    expect(organizationScope(manager)).toEqual({ organizationId: ORG_A });
    expect(() => organizationScope(admin)).toThrow(expect.objectContaining({ status: 404 }));
  });

  test('agregados solo con cohorte mínima y alcance correcto', () => {
    expect(AGGREGATE_MIN_COHORT).toBe(5);
    expect(canPublishAggregate(manager, ORG_A, 5)).toBe(true);
    expect(canPublishAggregate(manager, ORG_A, 4)).toBe(false);
    expect(canPublishAggregate(manager, ORG_B, 50)).toBe(false);
    expect(canPublishAggregate(admin, ORG_B, 5)).toBe(true);
    expect(canPublishAggregate(insured, ORG_A, 50)).toBe(false);
    expect(canPublishAggregate(manager, ORG_A, 5.5)).toBe(false);
    expect(canPublishAggregate(null, ORG_A, 9)).toBe(false);
  });

  test('attachAccessContext deriva el contexto de req.auth', () => {
    const req = { auth: { userId: U1, sessionId: S1, role: 'insured', organizationId: null } };
    const next = jest.fn();
    attachAccessContext()(req, {}, next);
    expect(next).toHaveBeenCalledWith();
    expect(req.accessContext).toEqual({ ...insured, initiator: 'person' });
    const bad = {};
    attachAccessContext()(bad, {}, next);
    expect(next).toHaveBeenLastCalledWith(expect.objectContaining({ status: 401 }));
  });
});
