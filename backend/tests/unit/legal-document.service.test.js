jest.mock('../../src/database/models', () => ({
  LegalDocument: { name: 'LegalDocument' },
  LegalDocumentVersion: { findAll: jest.fn() },
}));

const crypto = require('node:crypto');
const { LegalDocumentVersion } = require('../../src/database/models');
const AppError = require('../../src/shared/errors/AppError');
const service = require('../../src/modules/identity-access/legal-document.service');

const now = new Date('2026-12-02T12:00:00.000Z');
const hash = (content) => crypto.createHash('sha256').update(content).digest('hex');
function version(type, id, overrides = {}) {
  const content = overrides.content ?? `${type} synthetic content`;
  return {
    id,
    status: 'published',
    content,
    contentHash: hash(content),
    effectiveFrom: new Date('2026-12-01T00:00:00.000Z'),
    effectiveTo: null,
    document: { documentType: type, status: 'published', audience: 'registration', slug: `synthetic-${type}` },
    ...overrides,
  };
}
const required = () => [version('terms_and_conditions', 'terms'), version('privacy_notice', 'privacy')];

describe('legal-document service', () => {
  test('acepta exactamente una versión vigente e íntegra de cada documento obligatorio', () => {
    const versions = service.evaluateRegistrationVersions(
      [...required(), version('specific_consent', 'optional')],
      now,
    );
    expect(versions).toHaveLength(3);
    expect(service.serializeVersion(versions[0])).toMatchObject({ required: true, purpose: 'terms_and_conditions' });
  });

  test.each([
    [[], 'faltan documentos'],
    [[version('terms_and_conditions', 'terms')], 'falta aviso'],
    [[...required(), version('terms_and_conditions', 'other')], 'ambiguo'],
    [
      [...required(), version('specific_consent', 'optional', { contentHash: '0'.repeat(64) })],
      'opcional corrupto se omite',
    ],
  ])('controla versiones no aplicables: %s', (versions) => {
    if (versions.length === 3 && versions[2].id === 'optional') {
      expect(service.evaluateRegistrationVersions(versions, now)).toHaveLength(2);
    } else {
      expect(() => service.evaluateRegistrationVersions(versions, now)).toThrow(AppError);
    }
  });

  test('rechaza una versión requerida expirada, futura, borrador o con hash inválido', () => {
    for (const overrides of [
      { effectiveTo: new Date('2026-12-02T11:00:00.000Z') },
      { effectiveFrom: new Date('2026-12-03T00:00:00.000Z') },
      { status: 'draft' },
      { contentHash: '0'.repeat(64) },
    ]) {
      expect(() =>
        service.evaluateRegistrationVersions(
          [version('terms_and_conditions', 'terms', overrides), version('privacy_notice', 'privacy')],
          now,
        ),
      ).toThrow('Los documentos legales de registro no están disponibles');
    }
  });

  test('consulta versiones y bloquea filas dentro de una transacción', async () => {
    const transaction = { LOCK: { UPDATE: 'UPDATE' } };
    LegalDocumentVersion.findAll.mockResolvedValue(required());
    await expect(service.findRegistrationVersions({ transaction, lock: true })).resolves.toHaveLength(2);
    expect(LegalDocumentVersion.findAll).toHaveBeenCalledWith(expect.objectContaining({ transaction, lock: 'UPDATE' }));
  });

  test('lista documentos serializados y valida decisiones obligatorias y opcionales', async () => {
    const versions = [...required(), version('specific_consent', 'optional')];
    LegalDocumentVersion.findAll.mockResolvedValue(versions);
    await expect(service.getRegistrationDocuments()).resolves.toEqual(
      expect.arrayContaining([expect.objectContaining({ id: 'terms' })]),
    );
    expect(
      service.validateDecisions(
        [
          { legalDocumentVersionId: 'terms', decision: 'granted' },
          { legalDocumentVersionId: 'privacy', decision: 'acknowledged' },
          { legalDocumentVersionId: 'optional', decision: 'declined' },
        ],
        versions,
      ),
    ).toEqual(expect.arrayContaining([expect.objectContaining({ decision: 'declined' })]));
  });

  test.each([
    [[{ legalDocumentVersionId: 'terms', decision: 'acknowledged' }], 'decisión incorrecta'],
    [
      [
        { legalDocumentVersionId: 'missing', decision: 'granted' },
        { legalDocumentVersionId: 'privacy', decision: 'acknowledged' },
      ],
      'versión desconocida',
    ],
    [
      [
        { legalDocumentVersionId: 'terms', decision: 'granted' },
        { legalDocumentVersionId: 'terms', decision: 'granted' },
        { legalDocumentVersionId: 'privacy', decision: 'acknowledged' },
      ],
      'duplicada',
    ],
  ])('rechaza decisiones legales inválidas: %s', (decisions) => {
    expect(() => service.validateDecisions(decisions, required())).toThrow(AppError);
  });
});
