// Política de TRUST_PROXY (ADR 0020): nunca `true` hacia Express.
const { isIpOrCidr, parseTrustProxy } = require('../../src/config/trust-proxy');

describe('parseTrustProxy', () => {
  test.each([
    [undefined, false],
    ['', false],
    ['false', false],
    ['0', false],
    ['1', 1],
    ['3', 3],
    [' 2 ', 2],
    ['10.0.0.1', ['10.0.0.1']],
    ['10.0.0.0/8, 192.168.1.1', ['10.0.0.0/8', '192.168.1.1']],
    ['::1/128,fd00::/8', ['::1/128', 'fd00::/8']],
  ])('%p → %p', (raw, expected) => {
    expect(parseTrustProxy(raw, 'development')).toEqual({ value: expected });
  });

  // Regresión 2.0.2: 'true' ya no se traduce a 1 salto en ningún entorno.
  test.each(['true', 'TRUE', 'True', ' true ', '\ttRuE\n'])(
    '%p es ambiguo y se rechaza en todos los entornos',
    (raw) => {
      for (const appEnv of [undefined, 'development', 'manual', 'production', 'demo']) {
        const result = parseTrustProxy(raw, appEnv);
        expect(result.value).toBe(false);
        expect(result.problem).toMatch(/ambiguo/);
      }
    },
  );

  test('sin valor queda en false también en demo', () => {
    expect(parseTrustProxy(undefined, 'demo')).toEqual({ value: false });
  });

  test.each([
    '4',
    '99',
    'yes',
    'loopback',
    '10.0.0.1,',
    '10.0.0.0/33',
    '::1/129',
    '10.0.0.1/8/1',
    '1.2.3.4/x',
    '-1',
    '0.0.0.0/0',
    '::/0',
    '10.0.0.1/00',
  ])('rechaza %p', (raw) => {
    const result = parseTrustProxy(raw, 'development');
    expect(result.value).toBe(false);
    expect(result.problem).toBeDefined();
  });

  test('isIpOrCidr', () => {
    expect(isIpOrCidr('127.0.0.1')).toBe(true);
    expect(isIpOrCidr('nombre')).toBe(false);
  });
});

describe('config/security con TRUST_PROXY', () => {
  const BASE_ENV = { ...process.env };
  afterEach(() => {
    process.env = { ...BASE_ENV };
  });

  function loadSecurity(overrides) {
    process.env = { ...BASE_ENV, ...overrides };
    let security;
    jest.isolateModules(() => {
      security = require('../../src/config/security');
    });
    return security;
  }

  test('predeterminado false; lista de IP se conserva como arreglo', () => {
    expect(loadSecurity({}).TRUST_PROXY).toBe(false);
    expect(loadSecurity({ TRUST_PROXY: '10.0.0.0/8' }).TRUST_PROXY).toEqual(['10.0.0.0/8']);
  });

  test('límite global: 100 por defecto, 1000 solo en el entorno manual y el valor explícito manda', () => {
    for (const APP_ENV of ['development', 'demo', 'production']) {
      expect(loadSecurity({ APP_ENV, RATE_LIMIT_MAX: undefined }).RATE_LIMIT_MAX).toBe(100);
    }
    expect(loadSecurity({ APP_ENV: 'manual', RATE_LIMIT_MAX: undefined }).RATE_LIMIT_MAX).toBe(1000);
    expect(loadSecurity({ APP_ENV: 'manual', RATE_LIMIT_MAX: '50' }).RATE_LIMIT_MAX).toBe(50);
  });

  test("valor inválido o 'true' (en cualquier entorno) impiden cargar la configuración", () => {
    expect(() => loadSecurity({ TRUST_PROXY: 'todo' })).toThrow(/TRUST_PROXY/);
    expect(() => loadSecurity({ RATE_LIMIT_MAX: '0' })).toThrow(/seguridad inválida/);
    expect(() => loadSecurity({ TRUST_PROXY: 'true', APP_ENV: 'demo' })).toThrow(/ambiguo/);
    expect(() => loadSecurity({ TRUST_PROXY: 'True', APP_ENV: 'development' })).toThrow(/ambiguo/);
    expect(() => loadSecurity({ TRUST_PROXY: ' TRUE ' })).toThrow(/ambiguo/);
  });
});
