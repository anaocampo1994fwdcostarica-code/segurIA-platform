// Explicación de CostAdvisor: el modelo redacta sobre el cálculo ya hecho y no puede cambiar montos.
jest.mock('../../src/database/models', () => ({ AiInteraction: { findOne: jest.fn() } }));
jest.mock('../../src/shared/crypto/field-crypto', () => ({ decryptJson: jest.fn() }));
jest.mock('../../src/modules/insurance-policies/policy.service', () => ({ getOwnPolicyReference: jest.fn() }));
jest.mock('../../src/modules/insurance-intelligence/interaction.service', () => ({
  assertCanRun: jest.fn(),
  record: jest.fn(),
  recordFailure: jest.fn(),
}));
jest.mock('../../src/modules/insurance-intelligence/deepseek.service', () => ({ decide: jest.fn() }));
jest.mock('../../src/shared/access/access-context', () => ({ ownerScope: (ctx) => ({ userId: ctx.userId }) }));

const { AiInteraction } = require('../../src/database/models');
const { decryptJson } = require('../../src/shared/crypto/field-crypto');
const interactions = require('../../src/modules/insurance-intelligence/interaction.service');
const provider = require('../../src/modules/insurance-intelligence/deepseek.service');
const service = require('../../src/modules/insurance-intelligence/cost-explanation.service');
const simulator = require('../../src/modules/insurance-intelligence/agent-simulator');

const ctx = { userId: 'u1' };
const data = {
  serviceName: 'Hospitalización',
  calculation: {
    currency: 'CRC',
    modality: 'in',
    amount: '2000000.00',
    recognizedAmount: '2000000.00',
    insurerPays: '1732500.00',
    patientPays: '267500.00',
    lines: [{ key: 'deductible', amount: '75000.00' }],
  },
  conditions: [
    { key: 'coinsurance', label: 'Coaseguro', value: 10, page: 3, quote: '10% a cargo del asegurado' },
    { key: 'coverage', label: 'Cobertura', value: 90, page: 3, quote: '10% a cargo del asegurado' },
    { key: 'tariff', label: 'Tarifa reconocida', value: null, page: null, quote: null },
  ],
};
const reply = (args) => ({
  mode: 'simulated',
  model: 'simulador-local',
  usage: { input: null, output: null },
  calls: [{ id: 'c1', name: 'finalizar_respuesta', arguments: JSON.stringify(args) }],
});
const cite = [{ ref: 'C1', quote: '10% a cargo del asegurado' }];
const stored = () => interactions.record.mock.calls[0][1];

beforeEach(() => {
  jest.clearAllMocks();
  AiInteraction.findOne.mockResolvedValue({ id: 'calc-1', policyVersionId: 'v1', resultEncrypted: 'x' });
  decryptJson.mockReturnValue(data);
});

test('el simulador explica con los montos calculados, con cita, página y modo simulado', async () => {
  provider.decide.mockImplementation(async ({ simulation }) => ({
    ...reply({}),
    calls: simulator.decide('cost_advisor', { ...simulation, tools: [{ function: { name: 'finalizar_respuesta' } }] }),
  }));
  const result = await service.explain(ctx, 'p1', 'calc-1');
  expect(result).toMatchObject({ status: 'answered', mode: 'simulated' });
  expect(result.explanation.join(' ')).toContain('₡1 732 500');
  expect(result.explanation.join(' ')).toContain('₡267 500');
  expect(result.citations).toEqual([expect.objectContaining({ pageNumber: 3 })]);
  expect(stored()).toMatchObject({ agent: 'cost_advisor', isSimulated: true, status: 'answered' });
  expect(stored().result).toMatchObject({ explanationOf: 'calc-1' });
  expect(stored().result.calculation).toBeUndefined();
});

test.each([
  ['un monto que no está en el cálculo', { explanation: ['Pagaría ₡1 800 000.'], citations: cite }],
  ['una garantía de pago', { explanation: ['Le garantizamos el pago.'], citations: cite }],
  ['una cita inventada', { explanation: ['A su cargo ₡267 500.'], citations: [{ ref: 'C1', quote: 'todo cubierto' }] }],
  ['ninguna cita', { explanation: ['A su cargo ₡267 500.'], citations: [] }],
])('descarta una explicación con %s', async (_case, args) => {
  provider.decide.mockResolvedValue(reply(args));
  const result = await service.explain(ctx, 'p1', 'calc-1');
  expect(result).toMatchObject({ status: 'blocked_by_validator', explanation: [], citations: [] });
});

test('sin autorización de IA no llama al modelo', async () => {
  interactions.assertCanRun.mockRejectedValueOnce(Object.assign(new Error('sin permiso'), { status: 403 }));
  await expect(service.explain(ctx, 'p1', 'calc-1')).rejects.toMatchObject({ status: 403 });
  expect(provider.decide).not.toHaveBeenCalled();
});

test('un cálculo ajeno o inexistente responde 404 sin llamar al modelo', async () => {
  AiInteraction.findOne.mockResolvedValue(null);
  await expect(service.explain(ctx, 'p1', 'calc-1')).rejects.toMatchObject({ status: 404 });
  expect(provider.decide).not.toHaveBeenCalled();
});
