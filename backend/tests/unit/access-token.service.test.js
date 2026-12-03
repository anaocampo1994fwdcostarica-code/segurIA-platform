const crypto = require('node:crypto');
const jwt = require('jsonwebtoken');
const {
  ACCESS_TOKEN_TTL_SECONDS,
  createAccessToken,
  verifyAccessToken,
} = require('../../src/modules/identity-access/access-token.service');
const {
  generateOpaqueToken,
  hashOpaqueToken,
  isOpaqueToken,
} = require('../../src/modules/identity-access/opaque-token');

const key = Buffer.from(process.env.JWT_ACCESS_SECRET, 'base64url');
const subject = {
  userId: '00000000-0000-4000-8000-0000000000a1',
  sessionId: '00000000-0000-4000-8000-0000000000b1',
  role: 'insured',
};
const now = () => Math.floor(Date.now() / 1000);
const baseClaims = () => ({
  sub: subject.userId,
  sid: subject.sessionId,
  role: subject.role,
  jti: crypto.randomUUID(),
  iss: 'seguria-api',
  aud: 'seguria-web',
  iat: now(),
  exp: now() + 600,
});
const sign = (claims, options = {}) => jwt.sign(claims, key, { algorithm: 'HS256', noTimestamp: true, ...options });
const b64 = (value) => Buffer.from(JSON.stringify(value)).toString('base64url');

function reasonOf(token) {
  try {
    verifyAccessToken(token);
  } catch (error) {
    expect(error).toMatchObject({ status: 401, code: 'UNAUTHENTICATED', message: 'Autenticación requerida' });
    return error.reason;
  }
  throw new Error('el token fue aceptado');
}

describe('access tokens JWT', () => {
  test('emite y verifica un token válido con claims mínimos', () => {
    const token = createAccessToken(subject);
    const [header] = token.split('.');
    expect(JSON.parse(Buffer.from(header, 'base64url'))).toEqual({ alg: 'HS256', typ: 'JWT' });
    const decoded = jwt.decode(token);
    expect(Object.keys(decoded).sort()).toEqual(['aud', 'exp', 'iat', 'iss', 'jti', 'role', 'sid', 'sub']);
    expect(decoded.exp - decoded.iat).toBe(ACCESS_TOKEN_TTL_SECONDS);
    expect(verifyAccessToken(token)).toEqual({ ...subject, tokenId: decoded.jti });
  });

  test('cada token tiene un jti distinto', () => {
    expect(jwt.decode(createAccessToken(subject)).jti).not.toBe(jwt.decode(createAccessToken(subject)).jti);
  });

  test('no emite tokens con sujetos inválidos', () => {
    expect(() => createAccessToken({ ...subject, role: 'superuser' })).toThrow();
    expect(() => createAccessToken({ ...subject, userId: 'no-uuid' })).toThrow();
    expect(() => createAccessToken({ ...subject, email: 'persona@example.test' })).toThrow();
  });

  test('rechaza tokens ausentes o malformados', () => {
    expect(reasonOf(undefined)).toBe('malformed');
    expect(reasonOf('abc')).toBe('malformed');
    expect(reasonOf(`${'a'.repeat(2100)}.b.c`)).toBe('malformed');
    expect(reasonOf('a.b.c')).toBe('invalid');
  });

  test('rechaza token expirado', () => {
    expect(reasonOf(sign({ ...baseClaims(), iat: now() - 1000, exp: now() - 100 }))).toBe('expired');
  });

  test('rechaza firma incorrecta', () => {
    const other = crypto.randomBytes(32);
    expect(reasonOf(jwt.sign(baseClaims(), other, { algorithm: 'HS256', noTimestamp: true }))).toBe('invalid');
  });

  test('rechaza alg none', () => {
    const unsigned = `${b64({ alg: 'none', typ: 'JWT' })}.${b64(baseClaims())}.`;
    expect(reasonOf(unsigned)).toBe('malformed');
    expect(reasonOf(`${unsigned}c2ln`)).toBe('invalid');
  });

  test.each(['HS384', 'HS512'])('rechaza el algoritmo simétrico %s aunque la clave sea correcta', (algorithm) => {
    expect(reasonOf(sign(baseClaims(), { algorithm }))).toBe('invalid');
  });

  test('rechaza RS256', () => {
    const { privateKey } = crypto.generateKeyPairSync('rsa', { modulusLength: 2048 });
    expect(reasonOf(jwt.sign(baseClaims(), privateKey, { algorithm: 'RS256', noTimestamp: true }))).toBe('invalid');
  });

  test.each([
    ['issuer', { iss: 'otro-emisor' }],
    ['audience', { aud: 'otra-audiencia' }],
  ])('rechaza %s incorrecto', (_, override) => {
    expect(reasonOf(sign({ ...baseClaims(), ...override }))).toBe('invalid');
  });

  test.each([
    ['sub no UUID', { sub: 'usuario' }],
    ['sid ausente', { sid: undefined }],
    ['rol desconocido', { role: 'superuser' }],
    ['jti ausente', { jti: undefined }],
    ['claim adicional con datos personales', { email: 'persona@example.test' }],
    ['vigencia superior a 15 minutos', { exp: now() + 3600 }],
    ['exp no posterior a iat', { iat: now() + 10, exp: now() + 10 }],
  ])('rechaza claims inválidos: %s', (_, override) => {
    const claims = { ...baseClaims(), ...override };
    for (const name of Object.keys(claims)) if (claims[name] === undefined) delete claims[name];
    expect(reasonOf(sign(claims))).toBe('claims');
  });
});

describe('tokens opacos', () => {
  test('generan 32 bytes en base64url y solo exponen su hash SHA-256', () => {
    const token = generateOpaqueToken();
    expect(isOpaqueToken(token)).toBe(true);
    expect(Buffer.from(token, 'base64url')).toHaveLength(32);
    expect(generateOpaqueToken()).not.toBe(token);
    const digest = hashOpaqueToken(token);
    expect(digest).toMatch(/^[0-9a-f]{64}$/);
    expect(digest).toBe(crypto.createHash('sha256').update(token).digest('hex'));
    expect(digest).not.toContain(token);
  });

  test.each([undefined, '', 'corto', `${'a'.repeat(42)}=`, 'a'.repeat(44)])(
    'rechaza formatos inválidos (%p)',
    (value) => {
      expect(isOpaqueToken(value)).toBe(false);
      expect(() => hashOpaqueToken(value)).toThrow(TypeError);
    },
  );
});
