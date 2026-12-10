const { resolveBenefits } = require('../../src/modules/insurance-policies/benefit.service');

const source = (id, documentType) => ({ id, documentId: `file-${id}`, documentType });
const record = (id, state, amount) => ({
  id,
  benefitKey: 'suma_asegurada',
  name: 'Suma asegurada',
  selectionState: state,
  sourceContractDocumentId: id.startsWith('o') ? 'general' : 'certificate',
  plan: `${amount}`,
  limitAmount: amount,
});

test('tres planes ofrecidos y solo el certificado de 100 millones contratado', () => {
  const documents = {
    status: 'resolved_sources',
    applicable: [source('general', 'general_conditions'), source('certificate', 'individual_certificate')],
  };
  const answer = resolveBenefits(
    [
      record('offer100', 'offered', '100000000.00'),
      record('offer250', 'offered', '250000000.00'),
      record('offer500', 'offered', '500000000.00'),
      record('certificate100', 'contracted', '100000000.00'),
    ],
    documents,
    '2026-06-01',
  );
  expect(answer[0].status).toBe('contracted_documented');
  expect(answer[0].contracted.limitAmount).toBe('100000000.00');
  expect(answer[0].offered.map((item) => item.limitAmount)).toContain('500000000.00');
});

test('sin certificado individual una oferta general no acredita contratación', () => {
  const answer = resolveBenefits(
    [record('offer500', 'offered', '500000000.00')],
    {
      status: 'resolved_sources',
      applicable: [source('general', 'general_conditions')],
    },
    '2026-06-01',
  );
  expect(answer[0].status).toBe('contract_not_established');
  expect(answer[0].contracted).toBeNull();
});

test('una fuente incierta o dos certificados contradictorios impiden afirmar el beneficio', () => {
  const base = [record('certificate100', 'contracted', '100000000.00')];
  const applicable = [source('certificate', 'individual_certificate')];
  expect(resolveBenefits(base, { status: 'insufficient_evidence', applicable }, '2026-06-01')[0].status).toBe(
    'contract_not_established',
  );
  expect(
    resolveBenefits(
      [...base, record('certificate250', 'contracted', '250000000.00')],
      { status: 'resolved_sources', applicable },
      '2026-06-01',
    )[0].status,
  ).toBe('conflict');
});

test('una adenda parcial cambia solo el beneficio indicado y solo durante su vigencia', () => {
  const base = { ...record('certificate100', 'contracted', '100000000.00'), sourceContractDocumentId: 'certificate' };
  const amendment = {
    ...record('addendum250', 'contracted', '250000000.00'),
    sourceContractDocumentId: 'addendum',
    effectiveFrom: '2027-01-01',
    effectiveTo: '2027-12-31',
  };
  const prior = resolveBenefits(
    [base, amendment],
    {
      status: 'resolved_sources',
      applicable: [source('certificate', 'individual_certificate')],
    },
    '2026-06-01',
  );
  expect(prior[0].contracted.limitAmount).toBe('100000000.00');
  const during = resolveBenefits(
    [base, amendment],
    {
      status: 'resolved_sources',
      applicable: [
        source('certificate', 'individual_certificate'),
        {
          ...source('addendum', 'addendum'),
          modifiesDocumentId: 'certificate',
          affectedBenefitKeys: ['suma_asegurada'],
        },
      ],
    },
    '2027-06-01',
  );
  expect(during[0].contracted.limitAmount).toBe('250000000.00');
  const after = resolveBenefits(
    [base, amendment],
    {
      status: 'resolved_sources',
      applicable: [source('certificate', 'individual_certificate')],
    },
    '2028-01-01',
  );
  expect(after[0].contracted.limitAmount).toBe('100000000.00');
});

test('una cancelación explícita en adenda oculta el beneficio solo durante su vigencia', () => {
  const base = { ...record('certificate100', 'contracted', '100000000.00'), sourceContractDocumentId: 'certificate' };
  const cancellation = {
    ...record('addendum-cancel', 'not_contracted', '100000000.00'),
    sourceContractDocumentId: 'addendum',
    effectiveFrom: '2027-01-01',
    effectiveTo: '2027-12-31',
  };
  const certificate = source('certificate', 'individual_certificate');
  const addendum = {
    ...source('addendum', 'addendum'),
    modifiesDocumentId: 'certificate',
    affectedBenefitKeys: ['suma_asegurada'],
  };
  const prior = resolveBenefits(
    [base, cancellation],
    {
      status: 'resolved_sources',
      applicable: [certificate],
    },
    '2026-06-01',
  )[0];
  expect(prior.status).toBe('contracted_documented');
  expect(prior.contracted.id).toBe('certificate100');

  const during = resolveBenefits(
    [base, cancellation],
    {
      status: 'resolved_sources',
      applicable: [certificate, addendum],
    },
    '2027-06-01',
  )[0];
  expect(during.status).toBe('not_contracted_documented');
  expect(during.contracted).toBeNull();

  const after = resolveBenefits(
    [base, cancellation],
    {
      status: 'resolved_sources',
      applicable: [certificate],
    },
    '2028-01-01',
  )[0];
  expect(after.status).toBe('contracted_documented');
  expect(after.contracted.id).toBe('certificate100');
});
