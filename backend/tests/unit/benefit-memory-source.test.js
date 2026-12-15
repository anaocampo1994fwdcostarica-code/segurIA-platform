const benefits = require('../../src/modules/insurance-policies/benefit.service');
const sources = require('../../src/modules/insurance-intelligence/agents/sources');
const memoryPolicies = require('../../src/modules/insurance-intelligence/agents/memory-policies');
const memory = require('../../src/modules/insurance-intelligence/agent-memory.service');
const clauses = require('../../src/modules/insurance-policies/clause.service');

const version = { policyId: 'policy', policyType: 'travel', policyNumber: 'SINT-1' };
const ctx = { userId: 'owner', role: 'insured' };

afterEach(() => jest.restoreAllMocks());

test('la memoria contractual vuelve a resolver el beneficio por fecha y devuelve evidencia vigente', async () => {
  jest.spyOn(clauses, 'listForVersion').mockResolvedValue([]);
  jest.spyOn(benefits, 'resolveForDate').mockResolvedValue({
    benefits: [
      {
        status: 'contracted_documented',
        contracted: {
          id: 'benefit-1',
          name: 'Asistencia de viaje',
          sourceQuote: 'Asistencia contratada',
          sourcePage: 3,
        },
      },
    ],
  });

  const live = await sources.liveSources(ctx, version, { benefitIds: ['benefit-1'], contractAsOf: '2026-06-01' });
  expect(benefits.resolveForDate).toHaveBeenCalledWith(ctx, 'policy', '2026-06-01');
  expect(live).toEqual([
    expect.objectContaining({
      type: 'benefit',
      id: 'benefit-1',
      text: 'Asistencia contratada',
      pageNumber: 3,
    }),
  ]);
});

test('la memoria no recupera un beneficio para otra fecha ni si dejó de estar contratado', async () => {
  const recall = jest.spyOn(memory, 'recall').mockResolvedValue([]);
  await memoryPolicies.recall('coverage_ai', {
    ctx,
    scope: { version },
    shared: { userText: 'evento del 2027-06-01' },
  });
  let options = recall.mock.calls[0][3];
  expect(options.matches({ contractAsOf: '2026-06-01' }, { agent: 'coverage_ai' })).toBe(false);
  await memoryPolicies.recall('coverage_ai', {
    ctx,
    scope: { version },
    shared: { userText: 'evento del 2026-06-01' },
  });
  options = recall.mock.calls[1][3];
  expect(options.matches({ contractAsOf: '2026-06-01' }, { agent: 'coverage_ai' })).toBe(true);
  const stale = jest.spyOn(benefits, 'resolveForDate').mockResolvedValue({
    benefits: [
      {
        status: 'contract_not_established',
        contracted: null,
      },
    ],
  });
  await expect(
    sources.liveSources(ctx, version, {
      benefitIds: ['benefit-1'],
      contractAsOf: '2026-06-01',
    }),
  ).resolves.toBeNull();
  expect(stale).toHaveBeenCalled();
});
