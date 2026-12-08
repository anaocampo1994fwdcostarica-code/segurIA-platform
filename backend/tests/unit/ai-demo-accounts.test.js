// ADR 0030: en demo solo las cuentas sintéticas pueden usar la IA.
const mockUser = { findOne: jest.fn() };
const mockEnv = { APP_ENV: 'demo' };
jest.mock('../../src/config/env', () => mockEnv);
jest.mock('../../src/database/models', () => ({
  sequelize: {},
  LegalDocument: {},
  LegalDocumentVersion: { findAll: jest.fn().mockResolvedValue([]) },
  User: mockUser,
  UserConsent: { findOne: jest.fn().mockResolvedValue(null) },
}));
jest.mock('../../src/modules/platform-administration/audit.service', () => ({ record: jest.fn() }));
jest.mock('../../src/shared/access/access-context', () => ({
  ownerScope: (ctx, key = 'userId') => ({ [key]: ctx.userId }),
}));
const consent = require('../../src/modules/identity-access/ai-consent.service');

const ctx = { userId: 'u-1' };

test.each(['persona@correo.com', 'persona@example.test.evil.com', 'persona@noexample.test'])(
  'rechaza la cuenta %s antes de mirar el consentimiento',
  async (email) => {
    mockUser.findOne.mockResolvedValue({ email });
    await expect(consent.assertGranted(ctx)).rejects.toMatchObject({ code: 'AI_DEMO_SYNTHETIC_ONLY' });
  },
);

test('una cuenta sintética continúa y aún necesita consentimiento', async () => {
  mockUser.findOne.mockResolvedValue({ email: 'titular@demo.example.test' });
  await expect(consent.assertGranted(ctx)).rejects.toMatchObject({ code: 'AI_CONSENT_REQUIRED' });
});
