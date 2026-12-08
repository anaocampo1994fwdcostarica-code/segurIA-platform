// La auditoría se prueba contra PostgreSQL (tests/integration/audit.test.js).
jest.mock('../../src/modules/platform-administration/audit.service', () => ({
  ...jest.requireActual('../../src/modules/platform-administration/audit.service'),
  record: jest.fn(),
}));
jest.mock('../../src/database/models', () => ({
  sequelize: { transaction: jest.fn() },
  User: { create: jest.fn() },
  UserConsent: { bulkCreate: jest.fn() },
}));
jest.mock('../../src/modules/identity-access/password.service', () => ({ hashPassword: jest.fn() }));
jest.mock('../../src/modules/identity-access/legal-document.service', () => ({
  evaluateRegistrationVersions: jest.fn(),
  findRegistrationVersions: jest.fn(),
  validateDecisions: jest.fn(),
}));
jest.mock('../../src/modules/identity-access/email-verification.service', () => ({
  createVerificationToken: jest.fn(),
}));
jest.mock('../../src/modules/notifications/notifications.service', () => ({
  sendVerificationEmail: jest.fn(),
  withEmailEmissionLock: jest.fn((recipient, operation) => operation()),
}));

const { UniqueConstraintError } = require('sequelize');
const { sequelize, User, UserConsent } = require('../../src/database/models');
const { hashPassword } = require('../../src/modules/identity-access/password.service');
const legal = require('../../src/modules/identity-access/legal-document.service');
const { createVerificationToken } = require('../../src/modules/identity-access/email-verification.service');
const { sendVerificationEmail } = require('../../src/modules/notifications/notifications.service');
const {
  GENERIC_REGISTRATION_RESPONSE,
  registerInsured,
} = require('../../src/modules/identity-access/registration.service');

const input = {
  fullName: 'Persona Sintética',
  email: 'persona@example.test',
  password: 'contraseña suficientemente larga',
  legalDecisions: [],
};
const transaction = { LOCK: { UPDATE: 'UPDATE' } };
const decisions = [
  { version: { id: 'terms', document: { documentType: 'terms_and_conditions' } }, decision: 'granted' },
  { version: { id: 'privacy', document: { documentType: 'privacy_notice' } }, decision: 'acknowledged' },
  { version: { id: 'optional', document: { documentType: 'specific_consent' } }, decision: 'declined' },
];

describe('registration service', () => {
  beforeEach(() => {
    sequelize.transaction.mockImplementation((callback) => callback(transaction));
    legal.findRegistrationVersions.mockResolvedValue(['version']);
    legal.evaluateRegistrationVersions.mockReturnValue(['version']);
    legal.validateDecisions.mockReturnValue(decisions);
    hashPassword.mockResolvedValue('bcrypt-hash');
    User.create.mockResolvedValue({ id: 'user-id' });
    UserConsent.bulkCreate.mockResolvedValue([]);
    createVerificationToken.mockResolvedValue({ token: 'x'.repeat(43), expiresAt: new Date() });
    sendVerificationEmail.mockResolvedValue({ disabled: true });
  });

  test('persiste solo el rol, estado y evidencias que fija el servidor', async () => {
    await expect(registerInsured(input)).resolves.toEqual(GENERIC_REGISTRATION_RESPONSE);
    expect(legal.findRegistrationVersions).toHaveBeenCalledWith({ transaction, lock: true });
    expect(User.create).toHaveBeenCalledWith(
      expect.objectContaining({
        role: 'insured',
        status: 'pending_email_verification',
        emailVerifiedAt: null,
        passwordHash: 'bcrypt-hash',
      }),
      { transaction },
    );
    expect(UserConsent.bulkCreate).toHaveBeenCalledWith(
      expect.arrayContaining([
        expect.objectContaining({ purpose: 'terms_and_conditions', decision: 'granted' }),
        expect.objectContaining({ purpose: 'privacy_notice', decision: 'presented' }),
        expect.objectContaining({ purpose: 'specific_consent', decision: 'revoked' }),
      ]),
      { transaction },
    );
  });

  test('devuelve la misma respuesta genérica ante correo duplicado y no crea consentimientos', async () => {
    User.create.mockRejectedValue(new UniqueConstraintError({ message: 'duplicate' }));
    await expect(registerInsured(input)).resolves.toEqual(GENERIC_REGISTRATION_RESPONSE);
    expect(UserConsent.bulkCreate).not.toHaveBeenCalled();
  });

  test('propaga errores de hashing, reglas legales y persistencia para que la transacción revierta', async () => {
    hashPassword.mockRejectedValueOnce(new Error('hash failed'));
    await expect(registerInsured(input)).rejects.toThrow('hash failed');
    legal.validateDecisions.mockImplementationOnce(() => {
      throw new Error('invalid legal');
    });
    await expect(registerInsured(input)).rejects.toThrow('invalid legal');
    UserConsent.bulkCreate.mockRejectedValueOnce(new Error('insert failed'));
    await expect(registerInsured(input)).rejects.toThrow('insert failed');
  });
});
