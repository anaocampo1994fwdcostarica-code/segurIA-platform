const schema = require('../../src/modules/assistance/assistance.schema');

describe('contratos de Asistencia y directorio', () => {
  const provider = {
    name: 'Proveedor sintético',
    dataOrigin: 'synthetic',
    category: 'medical',
    sourceName: 'Fuente de prueba',
    sourceUrl: null,
    sourceUpdatedAt: '2026-12-01',
    effectiveFrom: '2026-12-01',
    verificationConfirmed: true,
  };

  test('requiere fuente, vigencia, origen y confirmación explícita', () => {
    expect(schema.createProvider.safeParse(provider).success).toBe(true);
    expect(schema.createProvider.safeParse({ ...provider, verificationConfirmed: false }).success).toBe(false);
    expect(schema.createProvider.safeParse({ ...provider, dataOrigin: 'unknown' }).success).toBe(false);
    expect(schema.createProvider.safeParse({ ...provider, sourceUpdatedAt: 'ayer' }).success).toBe(false);
  });

  test('impide modificar el origen de datos y exige reverificación al cambiar fuente', () => {
    expect(schema.updateProvider.safeParse({ dataOrigin: 'institutional' }).success).toBe(false);
    expect(schema.updateProvider.safeParse({ sourceName: 'Otra fuente' }).success).toBe(false);
    expect(schema.updateProvider.safeParse({ sourceName: 'Otra fuente', verificationConfirmed: true }).success).toBe(
      true,
    );
  });

  test('un cambio parcial no añade valores por defecto', () => {
    expect(schema.updateProvider.parse({ status: 'inactive' })).toEqual({ status: 'inactive' });
    expect(schema.createProvider.parse(provider)).toMatchObject({ services: [], visibility: 'insured' });
  });

  test('rechaza entradas que la base de datos o el navegador no deben aceptar', () => {
    expect(schema.createProvider.safeParse({ ...provider, name: 'A' }).success).toBe(false);
    expect(schema.createProvider.safeParse({ ...provider, effectiveUntil: '2026-11-30' }).success).toBe(false);
    expect(schema.createProvider.safeParse({ ...provider, sourceUrl: 'javascript:alert(1)' }).success).toBe(false);
    expect(schema.createProvider.safeParse({ ...provider, sourceUrl: 'https://example.test/f' }).success).toBe(true);
  });

  test('contactos requieren medio de contacto y confirmación', () => {
    const contact = {
      name: 'Contacto sintético',
      sourceName: 'Fuente de prueba',
      sourceUrl: null,
      sourceUpdatedAt: '2026-12-01',
      verificationConfirmed: true,
      phone: '555-0100',
    };
    expect(schema.createContact.safeParse(contact).success).toBe(true);
    expect(schema.createContact.safeParse({ ...contact, phone: undefined, email: undefined }).success).toBe(false);
    expect(schema.createContact.safeParse({ ...contact, verificationConfirmed: false }).success).toBe(false);
  });
});
