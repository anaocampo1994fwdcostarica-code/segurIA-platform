// Adaptador del proveedor con fetch simulado: ninguna prueba sale a la red.
const KEY = 'clave-sintetica-no-valida';
const { z } = require('zod');

const mockBudget = { reserve: jest.fn(), settle: jest.fn() };
jest.mock('../../src/modules/insurance-intelligence/budget.service', () => mockBudget);

beforeEach(() => {
  mockBudget.reserve.mockImplementation(async (request) => ({ id: 'r', model: request.model, amountNano: 1n }));
  mockBudget.settle.mockImplementation(async () => {});
});

function load(variables) {
  let service;
  jest.isolateModules(() => {
    const previous = { ...process.env };
    Object.assign(process.env, variables);
    service = require('../../src/modules/insurance-intelligence/deepseek.service');
    process.env = previous;
  });
  return service;
}

const live = (extra) => load({ LLM_PROVIDER: 'deepseek', DEEPSEEK_API_KEY: KEY, ...extra });
const input = { agent: 'seguro_chat', system: 's', user: 'u', simulationInput: { question: 'x', evidence: [] } };
const response = (body, status = 200) => ({ ok: status < 400, status, json: async () => body });
const completion = (content, finish = 'stop') =>
  response({
    model: 'deepseek-flash',
    choices: [{ finish_reason: finish, message: { content } }],
    usage: { prompt_tokens: 3, completion_tokens: 2 },
  });

afterEach(() => {
  delete global.fetch.mockRestore;
});

test('deshabilitado: responde indisponible sin llamar a la red', async () => {
  const spy = jest.spyOn(global, 'fetch');
  const service = load({ LLM_PROVIDER: 'disabled' });
  expect(service.mode()).toBe('disabled');
  await expect(service.completeJson(input)).rejects.toMatchObject({ status: 503, code: 'AI_UNAVAILABLE' });
  expect(spy).not.toHaveBeenCalled();
});

test('simulado: identifica el modo y no usa la red', async () => {
  const spy = jest.spyOn(global, 'fetch');
  const service = load({ LLM_PROVIDER: 'simulated' });
  await expect(service.completeJson(input)).resolves.toMatchObject({ mode: 'simulated', model: 'simulador-local' });
  expect(spy).not.toHaveBeenCalled();
});

test('real: envía JSON con límites y devuelve uso', async () => {
  const spy = jest.spyOn(global, 'fetch').mockResolvedValue(completion('{"a":1}'));
  const service = live();
  await expect(service.completeJson({ ...input, maxTokens: 99999 })).resolves.toMatchObject({
    data: { a: 1 },
    mode: 'live',
    usage: { input: 3, output: 2 },
  });
  const [url, options] = spy.mock.calls[0];
  expect(url).toBe('https://api.deepseek.com/chat/completions');
  expect(options.redirect).toBe('error');
  expect(JSON.parse(options.body)).toMatchObject({ max_tokens: 8192, response_format: { type: 'json_object' } });
});

test('reintenta una sola vez ante 429/5xx y no reintenta un 401', async () => {
  const spy = jest.spyOn(global, 'fetch').mockResolvedValue(response({}, 429));
  await expect(live().completeJson(input)).rejects.toMatchObject({ status: 502 });
  expect(spy).toHaveBeenCalledTimes(2);
  expect(mockBudget.settle.mock.calls.map(([, result]) => result.status)).toEqual(['released', 'released']);
  spy.mockClear().mockResolvedValue(response({}, 401));
  await expect(live().completeJson(input)).rejects.toMatchObject({ code: 'AI_PROVIDER_ERROR' });
  expect(spy).toHaveBeenCalledTimes(1);
});

test.each([
  ['tiempo agotado', () => Promise.reject(Object.assign(new Error(), { name: 'TimeoutError' })), 'AI_TIMEOUT'],
  ['red caída', () => Promise.reject(new TypeError('fetch failed')), 'AI_PROVIDER_ERROR'],
  ['salida truncada', () => Promise.resolve(completion('{}', 'length')), 'AI_TRUNCATED'],
  ['JSON inválido', () => Promise.resolve(completion('no json')), 'AI_PROVIDER_ERROR'],
])('%s: error controlado sin filtrar detalles', async (_name, implementation, code) => {
  jest.spyOn(global, 'fetch').mockImplementation(implementation);
  const error = await live()
    .completeJson(input)
    .catch((caught) => caught);
  expect(error.code).toBe(code);
  expect(error.message).not.toContain(KEY);
});

const sent = (spy, call) => JSON.parse(spy.mock.calls[call][1].body);
const schema = z.strictObject({ a: z.number() });

test.each([
  ['truncada', completion('{"a":1}', 'length'), 'truncated'],
  ['vacía', completion('   '), 'empty'],
  ['con JSON inválido', completion('{"ok":Q}'), 'bad_json'],
  ['fuera de esquema', completion('{"b":1}'), 'bad_schema'],
])('respuesta %s: un reintento, y cada intento se reserva y liquida', async (_name, bad, outcome) => {
  const spy = jest.spyOn(global, 'fetch').mockResolvedValueOnce(bad).mockResolvedValueOnce(completion('{"a":2}'));
  const reply = await live().completeJson({ ...input, schema });
  expect(reply).toMatchObject({ data: { a: 2 }, usage: { input: 6, output: 4 } });
  expect(spy).toHaveBeenCalledTimes(2);
  expect(mockBudget.reserve.mock.calls.map(([request]) => request.attempt)).toEqual([1, 2]);
  expect(mockBudget.settle.mock.calls.map(([, result]) => [result.status, result.outcome])).toEqual([
    ['settled', outcome],
    ['settled', 'ok'],
  ]);
});

test('tras un truncamiento amplía el tope de salida; nunca hay un tercer intento', async () => {
  const spy = jest.spyOn(global, 'fetch').mockResolvedValue(completion('{', 'length'));
  const error = await live()
    .completeJson(input)
    .catch((caught) => caught);
  expect(error).toMatchObject({ code: 'AI_TRUNCATED', usage: { input: 6, output: 4 } });
  expect(spy).toHaveBeenCalledTimes(2);
  expect([sent(spy, 0).max_tokens, sent(spy, 1).max_tokens]).toEqual([2048, 4096]);
});

test('esquema incumplido dos veces: error de contrato', async () => {
  jest.spyOn(global, 'fetch').mockResolvedValue(completion('{"b":1}'));
  await expect(live().completeJson({ ...input, schema })).rejects.toMatchObject({ code: 'AI_INVALID_RESPONSE' });
});

test('sin presupuesto no se llama al proveedor; sin saldo para reintentar se informa la causa', async () => {
  const AppError = require('../../src/shared/errors/AppError');
  const exhausted = new AppError(429, 'AI_BUDGET_EXHAUSTED', 'sin saldo');
  const spy = jest.spyOn(global, 'fetch').mockResolvedValue(completion('no json'));
  mockBudget.reserve.mockRejectedValueOnce(exhausted);
  await expect(live().completeJson(input)).rejects.toMatchObject({ code: 'AI_BUDGET_EXHAUSTED' });
  expect(spy).not.toHaveBeenCalled();
  mockBudget.reserve.mockResolvedValueOnce({ id: 'r' }).mockRejectedValueOnce(exhausted);
  await expect(live().completeJson(input)).rejects.toMatchObject({ code: 'AI_PROVIDER_ERROR' });
  expect(spy).toHaveBeenCalledTimes(1);
});

test('liquida según lo que se sabe del cobro', async () => {
  const settled = () => mockBudget.settle.mock.calls.at(-1)[1];
  jest.spyOn(global, 'fetch').mockResolvedValue(response({}, 401));
  await live()
    .completeJson(input)
    .catch(() => {});
  expect(settled()).toMatchObject({ status: 'released', outcome: 'http_401' });
  global.fetch.mockResolvedValue(response({}, 500));
  await live()
    .completeJson(input)
    .catch(() => {});
  expect(settled()).toMatchObject({ status: 'uncertain', outcome: 'http_500' });
  global.fetch.mockResolvedValue({ ok: true, status: 200, json: () => Promise.reject(new Error()) });
  await live()
    .completeJson(input)
    .catch(() => {});
  expect(settled()).toMatchObject({ status: 'uncertain', outcome: 'unreadable' });
  global.fetch.mockResolvedValue(completion('{}', 'content_filter'));
  await live()
    .completeJson(input)
    .catch(() => {});
  expect(settled()).toMatchObject({ status: 'settled', outcome: 'bad_finish' });
});

test('la cuota se consume tras reservar; si la rechaza, se libera la reserva y no se llama', async () => {
  const spy = jest.spyOn(global, 'fetch');
  const beforeCall = jest.fn().mockRejectedValue(Object.assign(new Error(), { code: 'AI_QUOTA_EXCEEDED' }));
  await expect(live().completeJson({ ...input, beforeCall })).rejects.toMatchObject({ code: 'AI_QUOTA_EXCEEDED' });
  expect(mockBudget.settle.mock.calls.at(-1)[1]).toMatchObject({ status: 'released', outcome: 'not_sent' });
  expect(spy).not.toHaveBeenCalled();
});

test('sin presupuesto no se consume cuota', async () => {
  const beforeCall = jest.fn();
  mockBudget.reserve.mockRejectedValueOnce(new Error('sin saldo'));
  await expect(live().completeJson({ ...input, beforeCall })).rejects.toThrow('sin saldo');
  expect(beforeCall).not.toHaveBeenCalled();
});

test('truncada sin margen para ampliar: no repite la misma petición', async () => {
  const spy = jest.spyOn(global, 'fetch').mockResolvedValue(completion('{', 'length'));
  await expect(live({ LLM_MAX_TOKENS: '2048' }).completeJson(input)).rejects.toMatchObject({ code: 'AI_TRUNCATED' });
  expect(spy).toHaveBeenCalledTimes(1);
});

test('un fallo al liquidar no pierde la respuesta válida', async () => {
  jest.spyOn(global, 'fetch').mockResolvedValue(completion('{"a":1}'));
  mockBudget.settle.mockRejectedValue(new Error('base caída'));
  await expect(live().completeJson(input)).resolves.toMatchObject({ data: { a: 1 } });
});

test('razonamiento: activo salvo para los agentes configurados sin él', async () => {
  const spy = jest.spyOn(global, 'fetch').mockResolvedValue(completion('{}'));
  await live({ AI_THINKING_DISABLED_AGENTS: '' }).completeJson(input);
  expect(sent(spy, 0)).not.toHaveProperty('thinking');
  expect(sent(spy, 0)).not.toHaveProperty('temperature');
  await live({ AI_THINKING_DISABLED_AGENTS: 'seguro_chat' }).completeJson(input);
  expect(sent(spy, 1)).toMatchObject({ thinking: { type: 'disabled' }, temperature: 0.1, model: 'deepseek-flash' });
});

test('identifica proveedor y modelo efectivos sin exponer la clave', () => {
  expect(live().describeProvider()).toEqual({ mode: 'live', provider: 'deepseek', model: 'deepseek-flash' });
  expect(load({ LLM_PROVIDER: 'simulated' }).describeProvider()).toEqual({
    mode: 'simulated',
    provider: 'simulator',
    model: null,
  });
  expect(load({ LLM_PROVIDER: 'disabled' }).describeProvider()).toMatchObject({ provider: null });
});

test('limita el tamaño de entrada y la concurrencia', async () => {
  let release;
  jest.spyOn(global, 'fetch').mockImplementation(() => new Promise((resolve) => (release = resolve)));
  const service = live({ AI_MAX_CONCURRENCY: '1' });
  await expect(service.completeJson({ ...input, user: 'x'.repeat(100_000) })).rejects.toMatchObject({
    code: 'AI_INPUT_TOO_LARGE',
  });
  const first = service.completeJson(input);
  await new Promise((resolve) => setImmediate(resolve));
  await expect(service.completeJson(input)).rejects.toMatchObject({ status: 429, code: 'AI_BUSY' });
  release(completion('{}'));
  await expect(first).resolves.toMatchObject({ mode: 'live' });
});

// ADR 0032: decisiones de agente con tool calling nativo.
const decisionRequest = {
  agent: 'seguro_chat',
  messages: [{ role: 'user', content: 'u' }],
  tools: [{ type: 'function', function: { name: 'abstenerse', parameters: { type: 'object' } } }],
};
const toolCalls = (calls, finish = 'tool_calls') =>
  response({
    model: 'deepseek-flash',
    choices: [{ finish_reason: finish, message: { content: null, tool_calls: calls, reasoning_content: 'privado' } }],
    usage: { prompt_tokens: 3, completion_tokens: 2 },
  });
const call = { id: 'c1', type: 'function', function: { name: 'abstenerse', arguments: '{"motivo":"sin datos"}' } };

test('decisión real: herramientas obligatorias, sin razonamiento ni modo JSON, con reserva de presupuesto', async () => {
  const spy = jest.spyOn(global, 'fetch').mockResolvedValue(toolCalls([call]));
  const reply = await live({ AI_THINKING_DISABLED_AGENTS: '' }).decide(decisionRequest);
  const body = JSON.parse(spy.mock.calls[0][1].body);
  expect(body).toMatchObject({ tool_choice: 'required', thinking: { type: 'disabled' }, tools: decisionRequest.tools });
  expect(body).not.toHaveProperty('response_format');
  expect(reply.calls).toEqual([{ id: 'c1', name: 'abstenerse', arguments: '{"motivo":"sin datos"}' }]);
  expect(JSON.stringify(reply)).not.toContain('privado');
  expect(mockBudget.reserve).toHaveBeenCalled();
  expect(mockBudget.settle).toHaveBeenCalled();
});

test('decisión real: sin llamada se devuelve vacía; truncada o filtrada es un error controlado', async () => {
  jest.spyOn(global, 'fetch').mockResolvedValue(toolCalls(undefined, 'stop'));
  await expect(live().decide(decisionRequest)).resolves.toMatchObject({ calls: [] });
  jest.spyOn(global, 'fetch').mockResolvedValue(toolCalls([call], 'content_filter'));
  await expect(live().decide(decisionRequest)).rejects.toMatchObject({ code: 'AI_PROVIDER_ERROR' });
  jest.spyOn(global, 'fetch').mockResolvedValue(toolCalls([call], 'length'));
  await expect(live({ LLM_MAX_TOKENS: '2048' }).decide(decisionRequest)).rejects.toMatchObject({
    code: 'AI_TRUNCATED',
  });
});

test('decisión: proveedor apagado, entrada excesiva y presupuesto agotado no salen a la red', async () => {
  const spy = jest.spyOn(global, 'fetch');
  await expect(load({ LLM_PROVIDER: 'disabled' }).decide(decisionRequest)).rejects.toMatchObject({
    code: 'AI_UNAVAILABLE',
  });
  await expect(
    live().decide({ ...decisionRequest, messages: [{ role: 'user', content: 'x'.repeat(200_000) }] }),
  ).rejects.toMatchObject({ code: 'AI_INPUT_TOO_LARGE' });
  const AppError = require('../../src/shared/errors/AppError');
  mockBudget.reserve.mockRejectedValueOnce(new AppError(429, 'AI_BUDGET_EXHAUSTED', 'sin saldo'));
  await expect(live().decide(decisionRequest)).rejects.toMatchObject({ code: 'AI_BUDGET_EXHAUSTED' });
  expect(spy).not.toHaveBeenCalled();
});
