jest.mock('../../src/database/models', () => ({
  sequelize: { transaction: jest.fn() },
  EmailVerificationToken: { update: jest.fn(), create: jest.fn(), findOne: jest.fn() },
  User: { findByPk: jest.fn(), findOne: jest.fn() },
}));
const models = require('../../src/database/models');
const service = require('../../src/modules/identity-access/email-verification.service');
describe('tokens de verificación', () => {
  const tx = { LOCK: { UPDATE: 'UPDATE' } };
  beforeEach(() => {
    models.sequelize.transaction.mockImplementation((cb) => cb(tx));
    models.EmailVerificationToken.update.mockResolvedValue([]);
    models.EmailVerificationToken.create.mockResolvedValue({});
  });
  test('genera secreto base64url de 256 bits y solo persiste hash', async () => {
    const r = await service.createVerificationToken('u', { transaction: tx });
    expect(r.token).toHaveLength(43);
    expect(models.EmailVerificationToken.create).toHaveBeenCalledWith(
      expect.objectContaining({ tokenHash: service.tokenHash(r.token) }),
      expect.any(Object),
    );
  });
  test('valida formato antes de consultar', async () => {
    await expect(service.verifyEmail('bad')).rejects.toMatchObject({ code: 'INVALID_VERIFICATION_TOKEN' });
    expect(models.EmailVerificationToken.findOne).not.toHaveBeenCalled();
  });
  test('consume una vez y activa solo cuentas pendientes', async () => {
    const record = {
      id: 't',
      userId: 'u',
      usedAt: null,
      invalidatedAt: null,
      expiresAt: new Date(Date.now() + 60000),
      update: jest.fn(),
    };
    const user = { id: 'u', status: 'pending_email_verification', update: jest.fn() };
    models.EmailVerificationToken.findOne.mockResolvedValueOnce(record).mockResolvedValueOnce(record);
    models.User.findByPk.mockResolvedValue(user);
    await expect(service.verifyEmail('a'.repeat(43))).resolves.toMatchObject({ message: expect.any(String) });
    expect(user.update).toHaveBeenCalledWith(expect.objectContaining({ status: 'active' }), expect.any(Object));
  });
  test('no activa token usado, expirado o estado incompatible', async () => {
    for (const [record, user] of [
      [
        { usedAt: new Date(), invalidatedAt: null, expiresAt: new Date(Date.now() + 1e5) },
        { status: 'pending_email_verification' },
      ],
      [{ usedAt: null, invalidatedAt: null, expiresAt: new Date(0) }, { status: 'pending_email_verification' }],
      [{ usedAt: null, invalidatedAt: null, expiresAt: new Date(Date.now() + 1e5) }, { status: 'locked' }],
    ]) {
      models.EmailVerificationToken.findOne.mockReset();
      models.EmailVerificationToken.findOne.mockResolvedValue({ ...record, id: 't', userId: 'u' });
      models.User.findByPk.mockResolvedValue({ id: 'u', ...user });
      await expect(service.verifyEmail('b'.repeat(43))).rejects.toMatchObject({ code: 'INVALID_VERIFICATION_TOKEN' });
    }
  });
  test('reenvío solo crea token para cuenta pendiente', async () => {
    models.User.findOne.mockResolvedValue({ id: 'u', email: 'x@example.test', status: 'pending_email_verification' });
    await expect(service.resendVerification('x@example.test')).resolves.toEqual(
      expect.objectContaining({ email: 'x@example.test', token: expect.any(String) }),
    );
    models.User.findOne.mockResolvedValue({ status: 'active' });
    await expect(service.resendVerification('x@example.test')).resolves.toBeNull();
  });
});
