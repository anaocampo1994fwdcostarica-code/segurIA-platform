jest.mock('../../src/modules/identity-access/legal-document.service', () => ({ getRegistrationDocuments: jest.fn() }));
jest.mock('../../src/modules/identity-access/registration.schema', () => ({ parseRegistration: jest.fn() }));
jest.mock('../../src/modules/identity-access/registration.service', () => ({ registerInsured: jest.fn() }));

const legal = require('../../src/modules/identity-access/legal-document.service');
const schema = require('../../src/modules/identity-access/registration.schema');
const registration = require('../../src/modules/identity-access/registration.service');
const { listRegistrationDocuments, register } = require('../../src/modules/identity-access/registration.controller');

function response() {
  const res = {};
  res.status = jest.fn(() => res);
  res.json = jest.fn(() => res);
  return res;
}

describe('registration controller', () => {
  test('devuelve documentos legales serializados', async () => {
    legal.getRegistrationDocuments.mockResolvedValue([{ id: 'synthetic' }]);
    const res = response();
    await listRegistrationDocuments({}, res, jest.fn());
    expect(res.status).toHaveBeenCalledWith(200);
    expect(res.json).toHaveBeenCalledWith({ documents: [{ id: 'synthetic' }] });
  });

  test('delegar errores de documentos al middleware central', async () => {
    const error = new Error('documents unavailable');
    legal.getRegistrationDocuments.mockRejectedValue(error);
    const next = jest.fn();
    await listRegistrationDocuments({}, response(), next);
    expect(next).toHaveBeenCalledWith(error);
  });

  test('valida, registra y devuelve 202 sin revelar datos internos', async () => {
    schema.parseRegistration.mockReturnValue({ email: 'persona@example.test' });
    registration.registerInsured.mockResolvedValue({ message: 'generic' });
    const res = response();
    await register({ body: { email: 'PERSONA@EXAMPLE.TEST' } }, res, jest.fn());
    expect(schema.parseRegistration).toHaveBeenCalledWith({ email: 'PERSONA@EXAMPLE.TEST' });
    expect(res.status).toHaveBeenCalledWith(202);
    expect(res.json).toHaveBeenCalledWith({ message: 'generic' });
  });

  test('delegar errores de validación o persistencia', async () => {
    const error = new Error('invalid');
    schema.parseRegistration.mockImplementation(() => {
      throw error;
    });
    const next = jest.fn();
    await register({ body: {} }, response(), next);
    expect(next).toHaveBeenCalledWith(error);
  });
});
