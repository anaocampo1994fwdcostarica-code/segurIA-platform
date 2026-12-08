// Preparación y cierre de la validación de Resend sin base de datos, red ni archivos privados.
jest.mock('../../src/modules/insurance-policies/policy.service', () => ({ create: jest.fn() }));
jest.mock('../../src/modules/identity-access/password.service', () => ({ hashPassword: jest.fn() }));

const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const policies = require('../../src/modules/insurance-policies/policy.service');
const password = require('../../src/modules/identity-access/password.service');
const subject = require('../../src/config/run-manual-resend-validation');

const identity = {
  database: 'seguria_manual',
  currentUser: 'seguria_manual_app',
  sessionUser: 'seguria_manual_app',
  marker: 'seguria:manual',
};
const versions = [
  { type: 'terms_and_conditions', id: 'v-terms' },
  { type: 'privacy_notice', id: 'v-privacy' },
];
const USER_ID = '11111111-1111-4111-8111-111111111111';

function fakeSequelize({ account = null, found = identity, legal = versions } = {}) {
  const inserts = [];
  return {
    inserts,
    transaction: async (work) => work({}),
    query: jest.fn(async (sql, options = {}) => {
      if (sql.includes('current_database')) return [[found]];
      if (sql.includes('FROM users u')) return [account ? [account] : []];
      if (sql.includes('legal_documents')) return [legal];
      inserts.push({ sql, replacements: options.replacements });
      return [sql.includes('INSERT INTO users') ? [{ id: USER_ID }] : []];
    }),
  };
}
const ready = {
  id: USER_ID,
  fullName: 'Destinatario Sintético Resend',
  role: 'insured',
  status: 'active',
  verified: true,
  policies: 1,
  notifications: 0,
  emailEnabled: true,
  renewalSoon: true,
};

beforeEach(() => password.hashPassword.mockResolvedValue('hash-sintetico'));

describe('prepare', () => {
  test('crea solo la cuenta sintética, sus consentimientos, la preferencia y una póliza oficial', async () => {
    const sequelize = fakeSequelize();
    await expect(subject.prepare(sequelize, new Date('2026-12-07T18:00:00Z'))).resolves.toBe('preparada');
    expect(sequelize.inserts.map(({ sql }) => sql.match(/INSERT INTO (\w+)/)[1])).toEqual([
      'users',
      'user_consents',
      'user_consents',
      'notification_preferences',
    ]);
    expect(sequelize.inserts[0].replacements.email).toBe('delivered+seguria@resend.dev');
    const [ctx, body, file] = policies.create.mock.calls[0];
    expect(ctx.userId).toBe(USER_ID);
    expect(body.renewalDate).toBe('2026-12-27');
    expect(file.mimetype).toBe('application/pdf');
  });

  test('es idempotente cuando la cuenta ya está completa', async () => {
    const sequelize = fakeSequelize({ account: ready });
    await expect(subject.prepare(sequelize)).resolves.toBe('ya-preparada');
    expect(sequelize.inserts).toHaveLength(0);
    expect(policies.create).not.toHaveBeenCalled();
  });

  test.each([
    ['una cuenta ajena', { account: { ...ready, fullName: 'Otra persona' } }],
    ['una cuenta sin verificar', { account: { ...ready, verified: false } }],
    ['otra base', { found: { ...identity, database: 'seguria_dev' } }],
    ['textos legales ausentes', { legal: [] }],
  ])('rechaza %s sin crear nada', async (_name, options) => {
    const sequelize = fakeSequelize(options);
    await expect(subject.prepare(sequelize)).rejects.toThrow();
    expect(sequelize.inserts).toHaveLength(0);
    expect(policies.create).not.toHaveBeenCalled();
  });
});

describe('comprobación previa', () => {
  const valid = {
    APP_ENV: 'manual',
    EMAIL_PROVIDER: 'resend',
    EMAIL_RESEND_VALIDATION: true,
    EMAIL_TEST_RECIPIENT: 'delivered+seguria@resend.dev',
    EMAIL_FROM: 'SegurIA <onboarding@resend.dev>',
    EMAIL_AUTH_RESEND_DEV_APPROVED: false,
    MANUAL_CAPTURE_ENABLED: false,
    RESEND_API_KEY: 'clave-sintetica',
  };

  test('acepta la configuración prevista y no devuelve valores', () => {
    const checks = subject.checkSendConfiguration(valid);
    expect(Object.values(checks).every((value) => value === true)).toBe(true);
    expect(JSON.stringify(checks)).not.toContain('clave-sintetica');
  });

  test.each([
    ['EMAIL_FROM', 'SegurIA <no-reply@example.test>', 'remitenteDePruebas'],
    ['EMAIL_AUTH_RESEND_DEV_APPROVED', true, 'tokensSinAprobar'],
    ['EMAIL_TEST_RECIPIENT', 'delivered@resend.dev', 'destinatarioExacto'],
    ['RESEND_API_KEY', '', 'hayClave'],
  ])('detecta %s incorrecto', (name, value, check) => {
    expect(subject.checkSendConfiguration({ ...valid, [name]: value })[check]).toBe(false);
  });

  test('exige que los dos correos con token queden bloqueados sin usar la red', async () => {
    const blocked = jest.fn().mockResolvedValue({ accepted: false, blocked: true });
    const mailer = { sendPasswordResetEmail: blocked, sendVerificationEmail: blocked };
    await expect(subject.checkTokensBlocked(mailer)).resolves.toBe(true);
    const leaky = async () => fetch('https://api.resend.com/emails');
    const original = global.fetch;
    await expect(subject.checkTokensBlocked({ ...mailer, sendVerificationEmail: leaky })).resolves.toBe(false);
    expect(global.fetch).toBe(original);
  });
});

describe('cierre', () => {
  const before = [
    'APP_ENV=manual',
    'RESEND_API_KEY=clave-sintetica',
    'EMAIL_PROVIDER=resend',
    'EMAIL_TEST_RECIPIENT=delivered+seguria@resend.dev',
    'JWT_ACCESS_SECRET=otro-valor',
    '  export RESEND_API_KEY = clave-repetida',
  ].join('\r\n');

  test('vacía todas las apariciones de la clave y conserva lo demás', () => {
    const after = subject.closeEnvContent(before);
    expect(after).not.toMatch(/clave-/);
    expect(after).toContain('APP_ENV=manual\r\nRESEND_API_KEY=\r\nEMAIL_PROVIDER=disabled');
    expect(after).toContain('JWT_ACCESS_SECRET=otro-valor');
    expect(after).toContain('EMAIL_RESEND_VALIDATION=false\r\n');
    expect(after).toContain('EMAIL_AUTH_RESEND_DEV_APPROVED=false\r\n');
    expect(subject.closeEnvContent(after)).toBe(after);
  });

  test.each(['', '﻿'])('reemplaza el archivo sin dejar copias temporales (prefijo %j)', (bom) => {
    const directory = fs.mkdtempSync(path.join(os.tmpdir(), 'seguria-resend-'));
    const file = path.join(directory, 'entorno-sintetico');
    try {
      // La clave en la primera línea, con y sin BOM.
      fs.writeFileSync(
        file,
        `${bom}RESEND_API_KEY=clave-inicial
${before}`,
      );
      subject.close(file);
      expect(fs.readFileSync(file, 'utf8')).not.toMatch(/clave-/);
      expect(fs.readdirSync(directory)).toEqual(['entorno-sintetico']);
    } finally {
      fs.rmSync(directory, { recursive: true, force: true });
    }
  });
});

test('rechaza una acción desconocida', async () => {
  await expect(subject.main(['enviar'])).rejects.toThrow('prepare, preflight o close');
});
