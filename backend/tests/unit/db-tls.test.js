// TLS y pool de PostgreSQL (ADR 0020). Sin red: la CA es una forma PEM sintética.
const {
  buildPoolOptions,
  buildSslOptions,
  isPemCertificate,
  resolveCa,
  SSL_MODES,
} = require('../../src/config/db-tls');

const FAKE_PEM = '-----BEGIN CERTIFICATE-----\nMIIBszCCAVmgAwIBAgIUZmFrZQ==\n-----END CERTIFICATE-----\n';

describe('db-tls', () => {
  test('solo existen los modos disable y verify-full (no hay modo sin verificación)', () => {
    expect(SSL_MODES).toEqual(['disable', 'verify-full']);
  });

  test('verify-full: CA, rejectUnauthorized true y servername = host', () => {
    expect(buildSslOptions({ mode: 'verify-full', ca: FAKE_PEM, host: 'h.example' })).toEqual({
      ca: FAKE_PEM,
      rejectUnauthorized: true,
      servername: 'h.example',
    });
  });

  test('disable no agrega opciones TLS (comportamiento local intacto)', () => {
    expect(buildSslOptions({ mode: 'disable', ca: FAKE_PEM, host: 'h' })).toBeUndefined();
  });

  test('verify-full sin CA se rechaza', () => {
    expect(() => buildSslOptions({ mode: 'verify-full', host: 'h' })).toThrow(/sin CA/);
  });

  test.each([
    [FAKE_PEM, true],
    [FAKE_PEM.replace(/\n/g, '\r\n'), true],
    [FAKE_PEM.replace(/\n/g, '\\n'), true],
    [FAKE_PEM + FAKE_PEM, true],
    ['-----BEGIN PRIVATE KEY-----\nMIIB\n-----END PRIVATE KEY-----\n', false],
    ['no es un certificado', false],
    ['-----BEGIN CERTIFICATE-----\n-----END CERTIFICATE-----\n', false],
    [undefined, false],
  ])('isPemCertificate(%#) = %s', (value, expected) => {
    expect(isPemCertificate(value)).toBe(expected);
  });

  test('resolveCa exige exactamente una fuente válida', () => {
    expect(resolveCa({}).problems[0]).toMatch(/requiere DB_SSL_CA_FILE o DB_SSL_CA_PEM/);
    expect(resolveCa({ file: 'a.crt', pem: FAKE_PEM }).problems[0]).toMatch(/solo uno/);
    expect(resolveCa({ pem: 'basura' }).problems[0]).toMatch(/forma PEM/);
    expect(resolveCa({ pem: FAKE_PEM })).toEqual({ ca: FAKE_PEM, problems: [] });
  });

  test('resolveCa lee el archivo relativo a baseDir y no muestra contenido al fallar', () => {
    const read = jest.fn().mockReturnValue(FAKE_PEM);
    expect(resolveCa({ file: 'ca.crt', baseDir: '/base' }, read).ca).toBe(FAKE_PEM);
    expect(read.mock.calls[0][0]).toMatch(/ca\.crt$/);
    const failing = () => {
      throw new Error('ENOENT secreto');
    };
    expect(resolveCa({ file: 'x.crt' }, failing)).toEqual({ problems: ['DB_SSL_CA_FILE no se pudo leer'] });
  });

  test('buildPoolOptions acota los valores y conserva los predeterminados históricos', () => {
    expect(buildPoolOptions({})).toEqual({ max: 10, min: 0, idle: 10_000, acquire: 10_000 });
    expect(buildPoolOptions({ max: 500, idle: 1, acquire: 999_999 })).toEqual({
      max: 50,
      min: 0,
      idle: 1000,
      acquire: 60_000,
    });
  });
});

describe('resolveCa con ruta absoluta (formato de la CA de Supabase)', () => {
  const fs = require('node:fs');
  const os = require('node:os');
  const path = require('node:path');
  // PEM SINTÉTICO con CRLF y líneas de 64 caracteres, como un .crt descargado en Windows.
  const body = Buffer.alloc(300, 7)
    .toString('base64')
    .match(/.{1,64}/g)
    .join('\r\n');
  const SYNTHETIC_CRT = `-----BEGIN CERTIFICATE-----\r\n${body}\r\n-----END CERTIFICATE-----\r\n`;

  test('lee un archivo .crt por ruta absoluta, ignora baseDir y normaliza CRLF', () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'seguria-ca-'));
    const file = path.join(dir, 'supabase-prod-ca-2021.crt');
    fs.writeFileSync(file, SYNTHETIC_CRT);
    try {
      const result = resolveCa({ file, baseDir: path.join(dir, 'otro') });
      expect(result.problems).toEqual([]);
      expect(result.ca).toBe(SYNTHETIC_CRT.replace(/\r\n/g, '\n'));
    } finally {
      fs.rmSync(dir, { recursive: true, force: true });
    }
  });

  (process.platform === 'win32' ? test : test.skip)('ruta Windows con %LOCALAPPDATA% se usa tal cual', () => {
    const file = 'C:\\Users\\demo\\AppData\\Local\\SegurIA\\certs\\supabase-prod-ca-2021.crt';
    const readFile = jest.fn(() => SYNTHETIC_CRT);
    expect(resolveCa({ file, baseDir: 'D:\\otro' }, readFile).problems).toEqual([]);
    expect(readFile).toHaveBeenCalledWith(file, 'utf8');
  });

  test('archivo ilegible: el error nombra la variable, no la ruta ni el contenido', () => {
    const readFile = () => {
      throw new Error('ENOENT');
    };
    expect(resolveCa({ file: 'C:\\no\\existe.crt' }, readFile).problems).toEqual(['DB_SSL_CA_FILE no se pudo leer']);
  });
});
