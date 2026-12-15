// Explicación de PolicyReader: redacta sobre las cláusulas ya leídas, con página y sin inventar.
jest.mock('../../src/modules/insurance-policies/policy.service', () => ({ getOwnVersion: jest.fn() }));
jest.mock('../../src/modules/insurance-intelligence/interaction.service', () => ({
  assertCanRun: jest.fn(),
  record: jest.fn(),
  recordFailure: jest.fn(),
}));
jest.mock('../../src/modules/insurance-intelligence/deepseek.service', () => ({ decide: jest.fn() }));
jest.mock('../../src/modules/insurance-intelligence/policy-reader.service', () => ({
  getAnalysis: jest.fn(),
  EXPLAIN: 'Explique con sencillez.',
}));

const interactions = require('../../src/modules/insurance-intelligence/interaction.service');
const provider = require('../../src/modules/insurance-intelligence/deepseek.service');
const reader = require('../../src/modules/insurance-intelligence/policy-reader.service');
const service = require('../../src/modules/insurance-intelligence/policy-explanation.service');
const simulator = require('../../src/modules/insurance-intelligence/agent-simulator');

const clauses = [
  { clauseType: 'deductible', title: 'Deducible', pageNumber: 3, quote: 'Deducible anual local ₡75.000 por asegurado' },
  { clauseType: 'coverage', title: 'Hospitalización', pageNumber: 4, quote: 'Hospitalización: habitación estándar' },
];
const reply = (summary) => ({
  mode: 'simulated',
  model: 'simulador-local',
  usage: { input: null, output: null },
  calls: [{ id: 'c', name: 'finalizar_respuesta', arguments: JSON.stringify({ summary }) }],
});

beforeEach(() => {
  jest.clearAllMocks();
  reader.getAnalysis.mockResolvedValue({ clauses });
});

test('el simulador explica por tema, con la página de cada cláusula y modo simulado', async () => {
  provider.decide.mockImplementation(async ({ simulation }) => ({
    ...reply([]),
    calls: simulator.decide('policy_reader', { ...simulation, tools: [{ function: { name: 'finalizar_respuesta' } }] }),
  }));
  const result = await service.explain({ userId: 'u' }, 'p', 'v');
  expect(result).toMatchObject({ status: 'answered', mode: 'simulated' });
  expect(result.points.map((point) => [point.topic, point.pages])).toEqual([
    ['covers', [4]],
    ['you_pay', [3]],
  ]);
  expect(interactions.record.mock.calls[0][1]).toMatchObject({
    agent: 'policy_reader',
    promptVersion: 'policy-explanation.v1',
    isSimulated: true,
  });
});

test('descarta frases con cifras ajenas a su cita, promesas o índices inexistentes', async () => {
  provider.decide.mockResolvedValue(
    reply([
      { statement: 'El deducible es de ₡90.000.', clauseIndexes: [1] },
      { statement: 'Le garantizamos la hospitalización.', clauseIndexes: [0] },
      { statement: 'Cubre hospitalización.', clauseIndexes: [7] },
      { topic: 'you_pay', statement: 'El deducible es de ₡75.000.', clauseIndexes: [1] },
    ]),
  );
  const result = await service.explain({ userId: 'u' }, 'p', 'v');
  expect(result.points).toEqual([{ topic: 'you_pay', statement: 'El deducible es de ₡75.000.', pages: [3] }]);
});

test('sin lectura previa no llama al modelo', async () => {
  reader.getAnalysis.mockResolvedValue({ clauses: [] });
  await expect(service.explain({ userId: 'u' }, 'p', 'v')).rejects.toMatchObject({ status: 422 });
  expect(provider.decide).not.toHaveBeenCalled();
});

test('sin autorización de IA no llama al modelo', async () => {
  interactions.assertCanRun.mockRejectedValueOnce(Object.assign(new Error('sin permiso'), { status: 403 }));
  await expect(service.explain({ userId: 'u' }, 'p', 'v')).rejects.toMatchObject({ status: 403 });
  expect(provider.decide).not.toHaveBeenCalled();
});
