const crypto = require('node:crypto');
const { assertManualTransactionIdentity, loadManualMigrationEnv } = require('../../config/manual-migration-config');

const MANUAL_SEEDER_NAME = 'manual-legal-documents';
const MANUAL_DOCUMENTS = Object.freeze([
  {
    id: 'b5000000-0000-4000-8000-000000000001',
    versionId: 'b5000000-0000-4000-8000-000000000101',
    documentType: 'terms_and_conditions',
    slug: 'manual-synthetic-terms-and-conditions',
    purpose: 'terms_and_conditions',
    version: 'manual-synthetic-1.0',
    content:
      'DOCUMENTO SINTÉTICO DE PRUEBA — SIN VALIDEZ JURÍDICA.\n\nEstos términos ficticios describen el uso de prueba de SegurIA. La persona usuaria puede consultar el contenido antes de continuar y este texto no crea obligaciones legales.',
  },
  {
    id: 'b5000000-0000-4000-8000-000000000002',
    versionId: 'b5000000-0000-4000-8000-000000000102',
    documentType: 'privacy_notice',
    slug: 'manual-synthetic-privacy-notice',
    purpose: 'privacy_notice',
    version: 'manual-synthetic-1.0',
    content:
      'DOCUMENTO SINTÉTICO DE PRUEBA — SIN VALIDEZ JURÍDICA.\n\nEste aviso ficticio explica que los datos de esta prueba se utilizan únicamente para validar el registro y la verificación de correo de SegurIA.',
  },
  {
    id: 'b5000000-0000-4000-8000-000000000003',
    versionId: 'b5000000-0000-4000-8000-000000000103',
    documentType: 'specific_consent',
    slug: 'manual-synthetic-specific-consent',
    purpose: 'specific_consent',
    version: 'manual-synthetic-1.0',
    content:
      'DOCUMENTO SINTÉTICO DE PRUEBA — SIN VALIDEZ JURÍDICA.\n\nEste texto ficticio permite probar el otorgamiento y la revocación de un consentimiento específico en SegurIA. No autoriza tratamientos de datos reales, no describe una finalidad comercial real y no crea obligaciones legales.',
  },
]);

const MANUAL_DOCUMENT_IDS = Object.freeze(MANUAL_DOCUMENTS.map((document) => document.id));
const MANUAL_VERSION_IDS = Object.freeze(MANUAL_DOCUMENTS.map((document) => document.versionId));
const EFFECTIVE_FROM = new Date('2026-01-01T00:00:00.000Z');
const ADVISORY_LOCK_KEY = 2026120301;

function contentHash(content) {
  return crypto.createHash('sha256').update(content, 'utf8').digest('hex');
}

function expectedDocument(document, now = new Date()) {
  return {
    id: document.id,
    document_type: document.documentType,
    slug: document.slug,
    audience: 'registration',
    status: 'published',
    created_at: now,
    updated_at: now,
  };
}

function expectedVersion(document, now = new Date()) {
  return {
    id: document.versionId,
    legal_document_id: document.id,
    version: document.version,
    content: document.content,
    content_hash: contentHash(document.content),
    status: 'published',
    published_at: EFFECTIVE_FROM,
    effective_from: EFFECTIVE_FROM,
    effective_to: null,
    created_at: now,
    updated_at: now,
  };
}

function assertExact(value, expected, label) {
  for (const [key, expectedValue] of Object.entries(expected)) {
    if (value[key] instanceof Date) {
      if (new Date(value[key]).getTime() !== expectedValue.getTime()) {
        throw new Error(`${label} tiene ${key} inesperado.`);
      }
    } else if (value[key] !== expectedValue) {
      throw new Error(`${label} tiene ${key} inesperado.`);
    }
  }
}

function assertDocumentConflict(existing, expected) {
  assertExact(
    existing,
    {
      id: expected.id,
      document_type: expected.document_type,
      slug: expected.slug,
      audience: 'registration',
      status: 'published',
    },
    `Documento ${expected.slug}`,
  );
}

function assertVersionConflict(existing, expected) {
  assertExact(
    existing,
    {
      id: expected.id,
      legal_document_id: expected.legal_document_id,
      version: expected.version,
      content: expected.content,
      content_hash: expected.content_hash,
      status: 'published',
      published_at: EFFECTIVE_FROM,
      effective_from: EFFECTIVE_FROM,
      effective_to: null,
    },
    `Versión ${expected.version}`,
  );
}

function rowsFor(sqlResult) {
  return Array.isArray(sqlResult) && Array.isArray(sqlResult[0]) ? sqlResult[0] : [];
}

async function findExisting(queryInterface, transaction) {
  const [documentsResult] = await queryInterface.sequelize.query(
    `SELECT id, document_type, slug, audience, status
       FROM legal_documents
      WHERE audience = 'registration'
        AND document_type IN (:documentTypes)`,
    { replacements: { documentTypes: MANUAL_DOCUMENTS.map(({ documentType }) => documentType) }, transaction },
  );
  const [versionsResult] = await queryInterface.sequelize.query(
    `SELECT id, legal_document_id, version, content, content_hash, status,
            published_at, effective_from, effective_to
       FROM legal_document_versions
      WHERE id IN (:versionIds) OR legal_document_id IN (:documentIds)`,
    {
      replacements: { versionIds: MANUAL_VERSION_IDS, documentIds: MANUAL_DOCUMENT_IDS },
      transaction,
    },
  );
  return { documents: rowsFor([documentsResult]), versions: rowsFor([versionsResult]) };
}

function assertCompleteSet(existing) {
  if (existing.documents.length !== MANUAL_DOCUMENTS.length || existing.versions.length !== MANUAL_DOCUMENTS.length) {
    throw new Error('El conjunto sintético está incompleto o contiene objetos inesperados.');
  }

  for (const document of MANUAL_DOCUMENTS) {
    const expectedDocumentValue = expectedDocument(document, EFFECTIVE_FROM);
    const foundDocument = findDocument(existing.documents, expectedDocumentValue);
    if (!foundDocument) throw new Error(`Falta el documento reservado ${document.slug}.`);
    assertDocumentConflict(foundDocument, expectedDocumentValue);

    const expectedVersionValue = expectedVersion(document, EFFECTIVE_FROM);
    const foundVersion = findVersion(existing.versions, expectedVersionValue);
    if (!foundVersion) throw new Error(`Falta la versión reservada ${document.version}.`);
    assertVersionConflict(foundVersion, expectedVersionValue);
  }
}

async function validateExistingSet(queryInterface, transaction) {
  const existing = await findExisting(queryInterface, transaction);
  for (const existingDocument of existing.documents) {
    const expected = MANUAL_DOCUMENTS.find((document) => document.documentType === existingDocument.document_type);
    if (expected && (existingDocument.id !== expected.id || existingDocument.slug !== expected.slug)) {
      throw new Error(`Existe un documento ajeno del tipo ${existingDocument.document_type}.`);
    }
  }
  assertCompleteSet(existing);
}

function findDocument(existing, expected) {
  const byId = existing.find((row) => row.id === expected.id);
  const bySlug = existing.find((row) => row.slug === expected.slug);
  if (byId && bySlug && byId.id !== bySlug.id) {
    throw new Error(`Conflicto de identificadores reservado para ${expected.slug}.`);
  }
  return byId || bySlug;
}

function findVersion(existing, expected) {
  const byId = existing.find((row) => row.id === expected.id);
  const byDocument = existing.filter((row) => row.legal_document_id === expected.legal_document_id);
  if (byId && byDocument.some((row) => row.id !== byId.id)) {
    throw new Error(`Existe más de una versión para ${expected.legal_document_id}.`);
  }
  return byId || byDocument[0];
}

async function assertManualEnvironment() {
  return loadManualMigrationEnv();
}

async function up(queryInterface) {
  const config = await assertManualEnvironment();
  return queryInterface.sequelize.transaction(async (transaction) => {
    await queryInterface.sequelize.query('SELECT pg_advisory_xact_lock(:lockKey)', {
      replacements: { lockKey: ADVISORY_LOCK_KEY },
      transaction,
    });
    await assertManualTransactionIdentity(config, queryInterface.sequelize, transaction);
    const existing = await findExisting(queryInterface, transaction);
    const now = new Date();

    for (const existingDocument of existing.documents) {
      const expected = MANUAL_DOCUMENTS.find((document) => document.documentType === existingDocument.document_type);
      if (expected && (existingDocument.id !== expected.id || existingDocument.slug !== expected.slug)) {
        throw new Error(`Existe un documento ajeno del tipo ${existingDocument.document_type}.`);
      }
    }

    for (const document of MANUAL_DOCUMENTS) {
      const expected = expectedDocument(document, now);
      const found = findDocument(existing.documents, expected);
      if (found) assertDocumentConflict(found, expected);
    }

    for (const document of MANUAL_DOCUMENTS) {
      const expected = expectedVersion(document, now);
      const found = findVersion(existing.versions, expected);
      if (found) assertVersionConflict(found, expected);
    }

    for (const document of MANUAL_DOCUMENTS) {
      const expected = expectedDocument(document, now);
      if (!findDocument(existing.documents, expected)) {
        await queryInterface.bulkInsert('legal_documents', [expected], { transaction });
      }
    }

    for (const document of MANUAL_DOCUMENTS) {
      const expected = expectedVersion(document, now);
      if (!findVersion(existing.versions, expected)) {
        await queryInterface.bulkInsert('legal_document_versions', [expected], { transaction });
      }
    }
  });
}

async function down(queryInterface) {
  const config = await assertManualEnvironment();
  return queryInterface.sequelize.transaction(async (transaction) => {
    await queryInterface.sequelize.query('SELECT pg_advisory_xact_lock(:lockKey)', {
      replacements: { lockKey: ADVISORY_LOCK_KEY },
      transaction,
    });
    await assertManualTransactionIdentity(config, queryInterface.sequelize, transaction);
    const existing = await findExisting(queryInterface, transaction);
    if (existing.documents.length === 0 && existing.versions.length === 0) return;

    if (existing.documents.length !== MANUAL_DOCUMENTS.length || existing.versions.length !== MANUAL_DOCUMENTS.length) {
      throw new Error('El conjunto sintético está incompleto; no se revierte parcialmente.');
    }

    for (const document of MANUAL_DOCUMENTS) {
      const expectedDocumentValue = expectedDocument(document, EFFECTIVE_FROM);
      const foundDocument = findDocument(existing.documents, expectedDocumentValue);
      if (!foundDocument) throw new Error(`Falta el documento reservado ${document.slug}.`);
      assertDocumentConflict(foundDocument, expectedDocumentValue);

      const expectedVersionValue = expectedVersion(document, EFFECTIVE_FROM);
      const foundVersion = findVersion(existing.versions, expectedVersionValue);
      if (!foundVersion) throw new Error(`Falta la versión reservada ${document.version}.`);
      assertVersionConflict(foundVersion, expectedVersionValue);
    }

    await queryInterface.sequelize.query(
      `SELECT id
         FROM legal_document_versions
        WHERE id IN (:versionIds)
        FOR UPDATE`,
      { replacements: { versionIds: MANUAL_VERSION_IDS }, transaction },
    );

    const [references] = await queryInterface.sequelize.query(
      `SELECT 1
         FROM user_consents
        WHERE legal_document_version_id IN (:versionIds)
        LIMIT 1`,
      { replacements: { versionIds: MANUAL_VERSION_IDS }, transaction },
    );
    if (references.length > 0) {
      throw new Error('Existen consentimientos referenciando documentos sintéticos; no se eliminan referencias.');
    }

    await queryInterface.bulkDelete('legal_document_versions', { id: MANUAL_VERSION_IDS }, { transaction });
    await queryInterface.bulkDelete('legal_documents', { id: MANUAL_DOCUMENT_IDS }, { transaction });
  });
}

module.exports = {
  MANUAL_DOCUMENTS,
  MANUAL_DOCUMENT_IDS,
  MANUAL_SEEDER_NAME,
  MANUAL_VERSION_IDS,
  ADVISORY_LOCK_KEY,
  assertDocumentConflict,
  assertCompleteSet,
  assertVersionConflict,
  contentHash,
  down,
  expectedDocument,
  expectedVersion,
  EFFECTIVE_FROM,
  findExisting,
  up,
  validateExistingSet,
};
