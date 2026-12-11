// Verificación de citas al consultar el análisis: local, sin IA y sin depender de la confirmación.
const documents = require('../../src/modules/document-management/document.service');
const policies = require('../../src/modules/insurance-policies/policy.service');
const { withCitationCheck } = require('../../src/modules/insurance-intelligence/policy-reader.service');

const clause = (id, pageNumber, quote) => ({ id, pageNumber, quote, confirmed: false });
const analysis = {
  status: 'needs_review',
  clauses: [
    clause('a', 1, 'Deducible: CRC 100000 por año.'),
    clause('b', 2, 'Deducible: CRC 100000 por año.'),
    clause('c', 1, 'Texto que no consta.'),
  ],
};
const check = (value = analysis) => withCitationCheck({}, 'p', 'v', value);

beforeEach(() => {
  jest.spyOn(policies, 'getOwnVersion').mockResolvedValue({ documentId: 'd', policyNumber: 'SINT-1' });
});
afterEach(() => jest.restoreAllMocks());

test('solo verifica la cita que figura en el texto de su propia página', async () => {
  jest.spyOn(documents, 'extractOwnPolicyPages').mockResolvedValue({
    pages: [
      { pageNumber: 1, text: 'Deducible:   CRC 100000 por año.' },
      { pageNumber: 2, text: 'Otra página.' },
    ],
    characterCount: 40,
  });
  const result = await check();
  expect(result.clauses.map((c) => c.quoteVerified)).toEqual([true, false, false]);
  expect(result.status).toBe('needs_review');
});

test('si el documento no se puede leer, ninguna cita se presenta como verificada', async () => {
  jest.spyOn(documents, 'extractOwnPolicyPages').mockRejectedValue(new Error('ilegible'));
  const result = await check();
  expect(result.clauses.every((c) => c.quoteVerified === false)).toBe(true);
});

test('sin cláusulas no abre el documento', async () => {
  const read = jest.spyOn(documents, 'extractOwnPolicyPages');
  await check({ status: 'not_started', clauses: [] });
  expect(read).not.toHaveBeenCalled();
});

test('regresión: el estado mostrado y el que valida la confirmación salen de la misma regla', () => {
  const { analysisStatus } = require('../../src/modules/insurance-intelligence/policy-reader.service');
  const pending = { hasPending: true, hasCurrent: false };
  // Reanálisis interrumpido o fallido con resultado anterior: sigue siendo confirmable.
  expect(analysisStatus({ status: 'processing', stale: true }, pending)).toBe('needs_review');
  expect(analysisStatus({ status: 'failed' }, pending)).toBe('needs_review');
  expect(analysisStatus({ status: 'processing', stale: false }, pending)).toBe('processing');
  expect(analysisStatus({ status: 'failed' }, { hasPending: false, hasCurrent: true })).toBe('succeeded');
  expect(analysisStatus({ status: 'failed' }, { hasPending: false, hasCurrent: false })).toBe('failed');
  expect(analysisStatus(null, { hasPending: false, hasCurrent: false })).toBe('not_started');
});
