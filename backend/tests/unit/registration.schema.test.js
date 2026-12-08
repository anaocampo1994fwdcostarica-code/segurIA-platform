const { parseRegistration } = require('../../src/modules/identity-access/registration.schema');

const decision = { legalDocumentVersionId: '00000000-0000-4000-8000-000000000001', decision: 'granted' };

describe('esquema de registro', () => {
  test('normaliza solo el correo y conserva la contraseña sin transformarla', () => {
    const parsed = parseRegistration({
      fullName: '  Persona Sintética  ',
      email: '  PERSONA@EXAMPLE.TEST ',
      password: 'contraseña suficientemente larga',
      legalDecisions: [decision],
    });
    expect(parsed).toEqual({
      fullName: 'Persona Sintética',
      email: 'persona@example.test',
      password: 'contraseña suficientemente larga',
      legalDecisions: [decision],
    });
  });

  test.each([
    [{ ...decision, role: 'platform_admin' }],
    [{ legalDocumentVersionId: decision.legalDocumentVersionId, decision: 'invalid' }],
  ])('rechaza decisiones o campos no permitidos', (legalDecisions) => {
    expect(() =>
      parseRegistration({
        fullName: 'Persona Sintética',
        email: 'persona@example.test',
        password: 'contraseña suficientemente larga',
        legalDecisions,
      }),
    ).toThrow('La solicitud de registro no es válida');
  });

  test('rechaza propiedades internas y contraseñas que exceden 72 bytes', () => {
    expect(() =>
      parseRegistration({
        fullName: 'Persona Sintética',
        email: 'persona@example.test',
        password: '🙂'.repeat(19),
        legalDecisions: [decision],
        role: 'insured',
      }),
    ).toThrow('La solicitud de registro no es válida');
  });

  test.each(['qwertyuiop1234567890', 'contraseñacontraseña'])(
    'rechaza contraseñas comunes o repetitivas (%s)',
    (password) => {
      let error;
      try {
        parseRegistration({
          fullName: 'Persona Sintética',
          email: 'persona@example.test',
          password,
          legalDecisions: [decision],
        });
      } catch (caught) {
        error = caught;
      }
      expect(error).toMatchObject({ status: 400, code: 'VALIDATION_ERROR' });
      expect(error.detalles.fields).toEqual([
        { path: 'password', message: 'La contraseña es demasiado común o repetitiva' },
      ]);
      expect(JSON.stringify(error.detalles)).not.toContain(password);
    },
  );
});
