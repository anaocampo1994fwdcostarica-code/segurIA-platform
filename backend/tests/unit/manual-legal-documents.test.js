jest.mock('../../src/config/manual-migration-config', () => ({
  assertManualTransactionIdentity: jest.fn().mockResolvedValue(undefined),
  loadManualMigrationEnv: jest.fn(() => ({ APP_ENV: 'manual' })),
}));

jest.mock('pg', () => ({ Client: jest.fn() }));

const guard = require('../../src/config/manual-migration-config');
const seeder = require('../../src/database/seeders-manual/manual-legal-documents');
jest.mock('../../src/database/models', () => ({
  LegalDocument: { name: 'LegalDocument' },
  LegalDocumentVersion: { name: 'LegalDocumentVersion' },
}));
const legalService = require('../../src/modules/identity-access/legal-document.service');
const { Client } = require('pg');
const {
  isSeederRecorded,
  operationArgs,
  SEED_FILE,
  withManualAdvisoryLock,
} = require('../../src/config/run-manual-seed');

function createQueryInterface() {
  const state = { documents: [], versions: [], consents: [], failInsert: false };
  const sequelize = {
    query: jest.fn(async (sql) => {
      if (sql.includes('pg_advisory_xact_lock')) return [[]];
      if (sql.includes('current_database')) {
        return [
          [
            {
              database: 'seguria_manual',
              currentUser: 'seguria_manual_migrator',
              sessionUser: 'seguria_manual_migrator',
              marker: 'seguria:manual',
            },
          ],
        ];
      }
      if (sql.includes('FROM legal_documents')) return [state.documents];
      if (sql.includes('FROM legal_document_versions')) return [state.versions];
      if (sql.includes('FROM user_consents')) return [state.consents];
      throw new Error(`Consulta no simulada: ${sql}`);
    }),
    transaction: jest.fn(async (callback) => callback({ id: 'transaction' })),
  };
  const queryInterface = {
    sequelize,
    bulkInsert: jest.fn(async (table, rows) => {
      if (state.failInsert) throw new Error('insert failure');
      state[table === 'legal_documents' ? 'documents' : 'versions'].push(...rows);
    }),
    bulkDelete: jest.fn(async (table, where) => {
      const key = table === 'legal_documents' ? 'documents' : 'versions';
      state[key] = state[key].filter((row) => !where.id.includes(row.id));
    }),
    state,
  };
  return queryInterface;
}

describe('manual legal documents seeder', () => {
  afterEach(() => {
    guard.loadManualMigrationEnv.mockClear();
    guard.assertManualTransactionIdentity.mockClear();
  });

  test('define documentos sintéticos reservados con hashes SHA-256 válidos', () => {
    expect(seeder.MANUAL_DOCUMENTS).toHaveLength(3);
    const specific = seeder.MANUAL_DOCUMENTS.find((document) => document.documentType === 'specific_consent');
    expect(specific.purpose).toBe('specific_consent');
    expect(specific.content).toContain('DOCUMENTO SINT\u00c9TICO DE PRUEBA \u2014 SIN VALIDEZ JUR\u00cdDICA.');
    expect(seeder.expectedDocument(specific).audience).toBe('registration');
    for (const document of seeder.MANUAL_DOCUMENTS) {
      expect(document.content).toContain('DOCUMENTO SINTÉTICO DE PRUEBA — SIN VALIDEZ JURÍDICA.');
      expect(seeder.contentHash(document.content)).toMatch(/^[a-f0-9]{64}$/);
    }
  });

  test('ejecuta las guardas y crea documentos y versiones dentro de una transacción', async () => {
    const queryInterface = createQueryInterface();
    await seeder.up(queryInterface);
    expect(guard.loadManualMigrationEnv).toHaveBeenCalledTimes(1);
    expect(guard.assertManualTransactionIdentity).toHaveBeenCalledTimes(1);
    expect(queryInterface.sequelize.transaction).toHaveBeenCalledTimes(1);
    expect(queryInterface.bulkInsert).toHaveBeenCalledTimes(6);
    expect(queryInterface.state.documents).toHaveLength(3);
    expect(queryInterface.state.versions).toHaveLength(3);
  });

  test('es idempotente y no duplica el conjunto esperado', async () => {
    const queryInterface = createQueryInterface();
    await seeder.up(queryInterface);
    queryInterface.bulkInsert.mockClear();
    await seeder.up(queryInterface);
    expect(queryInterface.bulkInsert).not.toHaveBeenCalled();
    expect(queryInterface.state.documents).toHaveLength(3);
    expect(queryInterface.state.versions).toHaveLength(3);
  });

  test('completa el seeder registrado sin reemplazar documentos sintéticos anteriores', async () => {
    const queryInterface = createQueryInterface();
    await seeder.up(queryInterface);
    const previousDocuments = queryInterface.state.documents.filter((row) => row.document_type !== 'specific_consent');
    const previousVersions = queryInterface.state.versions.filter(
      (row) => row.legal_document_id !== 'b5000000-0000-4000-8000-000000000003',
    );
    queryInterface.state.documents = previousDocuments;
    queryInterface.state.versions = previousVersions;
    queryInterface.bulkInsert.mockClear();

    await seeder.up(queryInterface);

    expect(queryInterface.bulkInsert).toHaveBeenCalledTimes(2);
    expect(queryInterface.state.documents).toEqual(expect.arrayContaining(previousDocuments));
    expect(queryInterface.state.versions).toEqual(expect.arrayContaining(previousVersions));
    expect(queryInterface.state.documents).toHaveLength(3);
    expect(queryInterface.state.versions).toHaveLength(3);
  });

  test('valida el conjunto completo sin realizar inserciones', async () => {
    const queryInterface = createQueryInterface();
    await seeder.up(queryInterface);
    queryInterface.bulkInsert.mockClear();
    await seeder.validateExistingSet(queryInterface, { id: 'validation' });
    expect(queryInterface.bulkInsert).not.toHaveBeenCalled();
  });

  test('rechaza una versión con hash alterado durante la validación', async () => {
    const queryInterface = createQueryInterface();
    await seeder.up(queryInterface);
    queryInterface.state.versions[0].content_hash = '0'.repeat(64);
    await expect(seeder.validateExistingSet(queryInterface, { id: 'validation' })).rejects.toThrow(
      'content_hash inesperado',
    );
  });

  test('rechaza documentos incompletos durante la validación', async () => {
    const queryInterface = createQueryInterface();
    await seeder.up(queryInterface);
    queryInterface.state.documents.pop();
    await expect(seeder.validateExistingSet(queryInterface, { id: 'validation' })).rejects.toThrow('incompleto');
  });

  test('rechaza conflictos sin escribir', async () => {
    const queryInterface = createQueryInterface();
    queryInterface.state.documents.push({
      id: seeder.MANUAL_DOCUMENT_IDS[0],
      document_type: 'privacy_notice',
      slug: seeder.MANUAL_DOCUMENTS[0].slug,
      audience: 'registration',
      status: 'published',
    });
    await expect(seeder.up(queryInterface)).rejects.toThrow('documento ajeno');
    expect(queryInterface.bulkInsert).not.toHaveBeenCalled();
  });

  test('propaga un fallo de inserción para que la transacción aborte', async () => {
    const queryInterface = createQueryInterface();
    queryInterface.state.failInsert = true;
    await expect(seeder.up(queryInterface)).rejects.toThrow('insert failure');
  });

  test('revierte únicamente el conjunto propio cuando no hay referencias', async () => {
    const queryInterface = createQueryInterface();
    await seeder.up(queryInterface);
    queryInterface.bulkDelete.mockClear();
    await seeder.down(queryInterface);
    expect(queryInterface.bulkDelete).toHaveBeenCalledTimes(2);
    expect(queryInterface.state.documents).toHaveLength(0);
    expect(queryInterface.state.versions).toHaveLength(0);
  });

  test('rechaza la reversión si existen consentimientos', async () => {
    const queryInterface = createQueryInterface();
    await seeder.up(queryInterface);
    queryInterface.state.consents.push({ legal_document_version_id: seeder.MANUAL_VERSION_IDS[0] });
    await expect(seeder.down(queryInterface)).rejects.toThrow('consentimientos');
    expect(queryInterface.bulkDelete).not.toHaveBeenCalled();
  });

  test('protege el historial de specific_consent frente a undo', async () => {
    const queryInterface = createQueryInterface();
    await seeder.up(queryInterface);
    const specific = seeder.MANUAL_DOCUMENTS.find((document) => document.documentType === 'specific_consent');
    queryInterface.state.consents.push({ legal_document_version_id: specific.versionId });

    await expect(seeder.down(queryInterface)).rejects.toThrow('consentimientos');
    expect(queryInterface.bulkDelete).not.toHaveBeenCalled();
    expect(queryInterface.state.documents).toHaveLength(3);
    expect(queryInterface.state.versions).toHaveLength(3);
  });

  test('es compatible con las reglas reales del servicio de documentos', () => {
    const versions = seeder.MANUAL_DOCUMENTS.map((document) => {
      const row = seeder.expectedVersion(document, seeder.EFFECTIVE_FROM);
      return {
        ...row,
        effectiveFrom: row.effective_from,
        effectiveTo: row.effective_to,
        contentHash: row.content_hash,
        status: row.status,
        document: {
          documentType: document.documentType,
          status: 'published',
          audience: 'registration',
          slug: document.slug,
        },
      };
    });
    expect(legalService.evaluateRegistrationVersions(versions, new Date('2026-12-02T00:00:00.000Z'))).toHaveLength(3);
  });

  test('el wrapper solo acepta seed y undo fijos', () => {
    expect(operationArgs(['seed'])).toEqual(expect.arrayContaining(['db:seed', '--seed', SEED_FILE]));
    expect(operationArgs(['undo'])).toEqual(expect.arrayContaining(['db:seed:undo', '--seed', SEED_FILE]));
    expect(operationArgs(['seed', '--config', 'otro.js'])).toBeNull();
  });

  test('consulta el seguimiento por el nombre exacto del seeder', async () => {
    const client = { query: jest.fn().mockResolvedValue({ rows: [{ '?column?': 1 }] }) };
    await expect(isSeederRecorded(client)).resolves.toBe(true);
    expect(client.query).toHaveBeenCalledWith(expect.stringContaining('SequelizeData'), [SEED_FILE]);
  });

  test('mantiene el bloqueo advisory hasta completar la operación y lo libera al final', async () => {
    const client = {
      connect: jest.fn(),
      query: jest.fn().mockResolvedValue({ rows: [] }),
      end: jest.fn().mockResolvedValue(undefined),
    };
    Client.mockImplementationOnce(() => client);
    await expect(
      withManualAdvisoryLock(
        {
          DB_HOST: '127.0.0.1',
          DB_PORT: 5432,
          DB_NAME: 'seguria_manual',
          DB_MIGRATOR_USER: 'seguria_manual_migrator',
          DB_MIGRATOR_PASSWORD: 'synthetic-password',
        },
        async (lockedClient) => {
          expect(lockedClient).toBe(client);
          return 'ok';
        },
      ),
    ).resolves.toBe('ok');
    expect(client.query).toHaveBeenCalledTimes(2);
    expect(client.end).toHaveBeenCalledTimes(1);
  });
});
