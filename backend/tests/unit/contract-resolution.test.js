const { resolveDocuments } = require('../../src/modules/insurance-policies/contract-resolution.service');

const document = (id, overrides = {}) => ({
  id,
  documentId: `file-${id}`,
  documentType: 'general_conditions',
  effectiveFrom: '2026-01-01',
  effectiveTo: null,
  confirmationStatus: 'confirmed',
  affectedClauseIds: [],
  ...overrides,
});

test('una renovación futura no altera un incidente anterior aunque se haya cargado antes', () => {
  const original = document('a', { legacyVersionId: 'v1', confirmationStatus: 'superseded' });
  const renewal = document('b', { legacyVersionId: 'v2', documentType: 'unclassified', effectiveFrom: '2027-01-01' });
  const answer = resolveDocuments([renewal, original], '2026-12-01');
  expect(answer.applicable.map((item) => item.id)).toEqual(['a']);
  expect(answer.future.map((item) => item.id)).toEqual(['b']);
});

test('una renovación confirmada sustituye la versión heredada solo desde su vigencia', () => {
  const original = document('a', { legacyVersionId: 'v1', confirmationStatus: 'superseded' });
  const renewal = document('b', { legacyVersionId: 'v2', documentType: 'unclassified', effectiveFrom: '2027-01-01' });
  const answer = resolveDocuments([original, renewal], '2027-01-01');
  expect(answer.applicable.map((item) => item.id)).toEqual(['b']);
  expect(answer.expired.map((item) => item.id)).toEqual(['a']);
});

test('dos fuentes del mismo tipo sin precedencia documentada conservan el conflicto', () => {
  const answer = resolveDocuments([document('a'), document('b')], '2026-06-01');
  expect(answer.status).toBe('conflict');
  expect(answer.conflicts[0].documentIds).toEqual(['a', 'b']);
  expect(answer.coverageDetermination).toBe('not_determined');
});

test('una adenda parcial sin alcance explícito no reemplaza el contrato', () => {
  const base = document('a');
  const addendum = document('b', { documentType: 'addendum', modifiesDocumentId: 'a' });
  const answer = resolveDocuments([base, addendum], '2026-06-01');
  expect(answer.applicable.map((item) => item.id)).toEqual(['a', 'b']);
  expect(answer.conflicts).toEqual(
    expect.arrayContaining([expect.objectContaining({ reason: 'alcance_de_modificacion_no_consta' })]),
  );
});

test('la adenda con relación y beneficio afectado no crea una sustitución total', () => {
  const answer = resolveDocuments(
    [
      document('a', { documentType: 'individual_certificate' }),
      document('b', {
        documentType: 'addendum',
        modifiesDocumentId: 'a',
        affectedBenefitKeys: ['suma_asegurada'],
        effectiveFrom: '2027-01-01',
      }),
    ],
    '2027-06-01',
  );
  expect(answer.status).toBe('resolved_sources');
  expect(answer.applicable.map((item) => item.id)).toEqual(['a', 'b']);
  expect(answer.applicable[1].affectedBenefitKeys).toEqual(['suma_asegurada']);
});

test('la fecha de incorporación no crea vigencia y un documento no confirmado permanece incierto', () => {
  const answer = resolveDocuments(
    [document('a', { effectiveFrom: null, incorporatedAt: '2026-01-01', confirmationStatus: 'unconfirmed' })],
    '2026-06-01',
  );
  expect(answer.applicable).toEqual([]);
  expect(answer.uncertain[0].reason).toBe('vigencia_no_consta');
});
