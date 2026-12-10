// El coaseguro nunca se convierte en copago fijo ni se ignora al estimar un gasto.
const { parametersFor } = require('../../src/modules/insurance-intelligence/orchestration/handlers/cost.handler');

const clause = (clauseType, quote, amount = null) => ({ clauseType, quote, amount, currency: amount && 'CRC' });
const base = [clause('deductible', 'Deducible CRC 1000', 1000), clause('limit', 'Límite CRC 9000', 9000)];

test('con coaseguro no se calcula el copago, aunque exista un copago fijo', () => {
  const parameters = parametersFor(
    [...base, clause('copay', 'Copago CRC 500', 500), clause('copay', 'Coaseguro 20 % hasta CRC 5000')],
    'CRC',
  );
  expect(parameters).toMatchObject({ copayPercent: null, copayFixed: null, deductible: '1000.00' });
});

test('sin coaseguro se mantiene el copago fijo documentado', () => {
  expect(parametersFor([...base, clause('copay', 'Copago CRC 500', 500)], 'CRC').copayFixed).toBe('500.00');
});
