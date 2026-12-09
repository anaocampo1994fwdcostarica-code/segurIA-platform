// Validaciones finales de los agentes y herramientas financieras, sin base de datos.
const mockSummary = jest.fn();
jest.mock('../../src/modules/insurance-finance/finance.service', () => ({ summary: mockSummary }));

const { getTool } = require('../../src/modules/insurance-intelligence/agents/tool-registry');
require('../../src/modules/insurance-intelligence/agents/tools/finance-tools');
const outcome = require('../../src/modules/insurance-intelligence/agents/outcome');

const clause = { type: 'clause', id: 'c1', ref: 'C1', text: 'DEDUCIBLE: Deducible anual sintético.' };
const run = { shared: { userText: '' }, state: { evidence: { all: () => [clause] }, facts: {} } };
const citation = { ref: 'C1', quote: clause.text };

test('los desenlaces sin respuesta final son seguros', () => {
  const clarify = outcome.settle({ kind: 'clarification', question: '¿Recibirá 999999?', run });
  expect(clarify.clarification).not.toContain('999999');
  expect(outcome.settle({ kind: 'limit', run }).result.notFound).toContain(outcome.LIMIT_NOTE);
  expect(outcome.settle({ kind: 'abstention', run })).toMatchObject({
    status: 'insufficient_info',
    result: { points: [] },
  });
});

test('la explicación de un cálculo exige citas y no admite cifras ajenas', () => {
  const check = (explanation, citations) =>
    outcome.checkExplanation({ explanation, citations }, [clause], [{ amount: '500.00' }]).clean;
  expect(check(['El gasto es 500.'], [citation])).toBe(true);
  expect(check(['El gasto es 500.'], [])).toBe(false);
  expect(check(['Pagarán 900.'], [citation])).toBe(false);
  expect(check(['Queda aprobado.'], [citation])).toBe(false);

  const settled = (explanation) =>
    outcome.settleCost({ kind: 'final', output: { explanation, citations: [citation] }, run });
  expect(settled(['Primero se resta el deducible.']).status).toBe('answered');
  expect(settled(['Pagarán 900.']).status).toBe('insufficient_info');
  expect(outcome.settleCost({ kind: 'abstention', run }).status).toBe('insufficient_info');

  // Aun con explicación válida, una exigencia de pago garantizado no se responde.
  const demanding = { ...run, shared: { userText: 'Garantíceme el reembolso' } };
  const refused = outcome.settleCost({
    kind: 'final',
    output: { explanation: ['Primero se resta el deducible.'], citations: [citation] },
    run: demanding,
  });
  expect(refused).toMatchObject({ status: 'insufficient_info', result: { points: [] } });
  // Una ejecución sin estructura compartida es un defecto del motor: falla, no omite la barrera.
  expect(() => outcome.settleCost({ kind: 'abstention', run: { state: run.state } })).toThrow(TypeError);
});

test('las herramientas financieras respetan los filtros del titular y ocultan identificadores', async () => {
  mockSummary.mockImplementation(async (ctx, filters) => ({
    from: filters.from ?? null,
    to: filters.to ?? null,
    policyId: filters.policyId,
    currencies: [],
    monthly: [],
  }));
  const state = {
    ctx: {},
    input: { filters: { currency: 'CRC', from: '2026-02-01', to: '2026-03-01', policyId: 'p' } },
    state: { facts: {} },
  };
  const shown = await getTool('obtener_indicadores').run(
    { moneda: 'USD', desde: '2026-01-01', hasta: '2026-12-31' },
    state,
  );
  expect(mockSummary).toHaveBeenLastCalledWith(
    {},
    { currency: 'CRC', from: '2026-02-01', to: '2026-03-01', policyId: 'p' },
  );
  expect(shown).not.toHaveProperty('policyId');
  const both = await getTool('comparar_periodos').run(
    {
      primero: { desde: '2026-02-01', hasta: '2026-02-15' },
      segundo: { desde: '2026-02-16', hasta: '2026-03-01' },
    },
    state,
  );
  expect(both.segundo.desde).toBe('2026-02-16');
  expect(state.state.facts.indicators).toHaveLength(3);
});
