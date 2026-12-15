// Las preguntas generales de ExclusionAI y CoverageAI usan el lector de SeguroChat, sin modelo.
jest.mock('../../src/modules/insurance-intelligence/interaction.service', () => ({
  assertCanRun: jest.fn(),
  record: jest.fn(async () => ({ id: 'i1' })),
}));
jest.mock('../../src/modules/insurance-policies/policy.service', () => ({
  getOwnVersion: jest.fn(async () => ({ versionId: 'v1', versionNumber: 1, policyId: 'p1' })),
}));
jest.mock('../../src/modules/insurance-intelligence/agents/execute', () => ({
  execute: jest.fn(async () => ({ status: 'answered', mode: 'simulated', result: { points: [] } })),
}));
jest.mock('../../src/modules/insurance-intelligence/agents/sources', () => ({ confirmedClauses: jest.fn() }));
jest.mock('../../src/modules/insurance-intelligence/chat-answers', () => {
  const actual = jest.requireActual('../../src/modules/insurance-intelligence/chat-answers');
  return { isGeneralQuestion: actual.isGeneralQuestion, answerFromData: jest.fn() };
});

const { execute } = require('../../src/modules/insurance-intelligence/agents/execute');
const sources = require('../../src/modules/insurance-intelligence/agents/sources');
const chat = require('../../src/modules/insurance-intelligence/chat-answers');
const answers = require('../../src/modules/insurance-intelligence/answer.service');

const ask = (fn, question) => fn({ userId: 'u' }, { policyId: 'p1', versionId: 'v1', question });

beforeEach(() => {
  jest.clearAllMocks();
  sources.confirmedClauses.mockResolvedValue([{ id: 'c1' }]);
  chat.answerFromData.mockResolvedValue({ status: 'answered', result: { points: [{ statement: 'Exclusión 1' }] } });
});

test.each([
  ['askExclusions', '¿Qué exclusiones tiene mi póliza?'],
  ['askExclusions', '¿Qué períodos de espera tengo?'],
  ['askCoverage', '¿Qué cubre mi seguro?'],
])('%s responde «%s» sin modelo', async (method, question) => {
  const reply = await ask(answers[method], question);
  expect(reply).toMatchObject({ mode: 'none', status: 'answered' });
  expect(reply.result.points).toHaveLength(1);
  expect(execute).not.toHaveBeenCalled();
});

test.each([
  ['askExclusions', '¿Excluye la cirugía bariátrica?'],
  ['askCoverage', '¿Qué cubre la hospitalización?'],
  ['askExclusions', 'Tengo dolor en el pecho, ¿qué enfermedad tengo?'],
])('%s sigue por el motor ante una pregunta concreta', async (method, question) => {
  await ask(answers[method], question);
  expect(execute).toHaveBeenCalled();
});

test('sin cláusulas confirmadas no responde desde el PDF', async () => {
  sources.confirmedClauses.mockResolvedValue([]);
  await ask(answers.askExclusions, '¿Qué exclusiones tiene mi póliza?');
  expect(chat.answerFromData).not.toHaveBeenCalled();
  expect(execute).toHaveBeenCalled();
});
