// Adaptador del proveedor con fetch simulado: ninguna prueba sale a la red.
const KEY = 'clave-sintetica-no-valida';

const mockBudget = { reserve: jest.fn(), settle: jest.fn() };
jest.mock('../../src/modules/insurance-intelligence/budget.service', () => mockBudget);

beforeEach(() => {
  mockBudget.reserve.mockImplementation(async (request) => ({
    id: 'r',
    model: request.model,
    amountNano: request.amountNano,
  }));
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

const live = (extra) =>
  load({ LLM_PROVIDER: 'deepseek', DEEPSEEK_API_KEY: KEY, AI_REAL_EXECUTION: 'automatic', ...extra });
const request = {
  agent: 'seguro_chat',
  messages: [{ role: 'user', content: 'u' }],
  tools: [{ type: 'function', function: { name: 'abstenerse', parameters: { type: 'object' } } }],
  simulation: { objective: 'x', userText: '', input: {}, state: null },
};
const call = { id: 'c1', type: 'function', function: { name: 'abstenerse', arguments: '{"motivo":"sin datos"}' } };
const response = (body, status = 200) => ({ ok: status < 400, status, json: async () => body });
const reply = (calls = [call], finish = 'tool_calls', usage = { prompt_tokens: 3, completion_tokens: 2 }) =>
  response({
    model: 'deepseek-flash',
    choices: [{ finish_reason: finish, message: { content: null, tool_calls: calls, reasoning_content: 'privado' } }],
    usage,
  });
const sent = (spy, index) => JSON.parse(spy.mock.calls[index][1].body);
const settlements = () => mockBudget.settle.mock.calls.map(([, result]) => [result.status, result.outcome]);
const failureOf = (promise) =>
  promise.then(
    () => null,
    (error) => error,
  );

test('deshabilitado: responde indisponible sin llamar a la red', async () => {
  const spy = jest.spyOn(global, 'fetch');
  const service = load({ LLM_PROVIDER: 'disabled' });
  expect(service.mode()).toBe('disabled');
  await expect(service.decide(request)).rejects.toMatchObject({ status: 503, code: 'AI_UNAVAILABLE' });
  expect(spy).not.toHaveBeenCalled();
});

test('decisión real: herramientas obligatorias, sin razonamiento ni modo JSON, con límites y reserva', async () => {
  const spy = jest.spyOn(global, 'fetch').mockResolvedValue(reply());
  const result = await live().decide({ ...request, maxTokens: 99_999 });
  const [url, options] = spy.mock.calls[0];
  expect(url).toBe('https://api.deepseek.com/chat/completions');
  expect(options.redirect).toBe('error');
  expect(sent(spy, 0)).toMatchObject({
    tool_choice: 'required',
    thinking: { type: 'disabled' },
    temperature: 0.1,
    max_tokens: 8192,
    model: 'deepseek-flash',
    tools: request.tools,
  });
  expect(sent(spy, 0)).not.toHaveProperty('response_format');
  expect(result).toMatchObject({ mode: 'live', usage: { input: 3, output: 2 } });
  expect(result.calls).toEqual([{ id: 'c1', name: 'abstenerse', arguments: '{"motivo":"sin datos"}' }]);
  expect(JSON.stringify(result)).not.toContain('privado');
  expect(mockBudget.reserve).toHaveBeenCalled();
  expect(settlements()).toEqual([['settled', 'ok']]);
});

test('reintenta una sola vez ante 429/5xx y no reintenta un 401', async () => {
  const spy = jest.spyOn(global, 'fetch').mockResolvedValue(response({}, 429));
  await expect(live().decide(request)).rejects.toMatchObject({ status: 502 });
  expect(spy).toHaveBeenCalledTimes(2);
  expect(mockBudget.reserve.mock.calls.map(([item]) => item.attempt)).toEqual([1, 2]);
  expect(settlements()).toEqual([
    ['released', 'http_429'],
    ['released', 'http_429'],
  ]);
  spy.mockClear().mockResolvedValue(response({}, 401));
  await expect(live().decide(request)).rejects.toMatchObject({ code: 'AI_PROVIDER_ERROR' });
  expect(spy).toHaveBeenCalledTimes(1);
});

test('con AI_MAX_ATTEMPTS=1 se detiene al primer error, sin reintento', async () => {
  const spy = jest.spyOn(global, 'fetch').mockResolvedValue(response({}, 429));
  await expect(live({ AI_MAX_ATTEMPTS: '1' }).decide(request)).rejects.toMatchObject({ status: 502 });
  expect(spy).toHaveBeenCalledTimes(1);
  expect(mockBudget.reserve.mock.calls.map(([item]) => item.attempt)).toEqual([1]);
});

test('AI_MAX_RUN_CALLS limita las llamadas de una ejecución', async () => {
  const spy = jest.spyOn(global, 'fetch').mockResolvedValue(reply());
  const service = live({ AI_MAX_RUN_CALLS: '1' });
  let meter;
  jest.isolateModules(() => {
    const previous = { ...process.env };
    process.env.AI_MAX_RUN_CALLS = '1';
    meter = require('../../src/modules/insurance-intelligence/agents/meter').createMeter();
    process.env = previous;
  });
  await service.decide({ ...request, meter });
  await expect(service.decide({ ...request, meter })).rejects.toMatchObject({ code: 'RUN_LIMIT', limit: 'calls' });
  expect(spy).toHaveBeenCalledTimes(1);
});

test.each([
  ['tiempo agotado', () => Promise.reject(Object.assign(new Error(), { name: 'TimeoutError' })), 'AI_TIMEOUT'],
  ['red caída', () => Promise.reject(new TypeError('fetch failed')), 'AI_PROVIDER_ERROR'],
  ['salida truncada', () => Promise.resolve(reply([call], 'length')), 'AI_TRUNCATED'],
  ['filtrada', () => Promise.resolve(reply([call], 'content_filter')), 'AI_PROVIDER_ERROR'],
])('%s: error controlado sin filtrar detalles', async (_name, implementation, code) => {
  jest.spyOn(global, 'fetch').mockImplementation(implementation);
  const error = await failureOf(live().decide(request));
  expect(error.code).toBe(code);
  expect(error.message).not.toContain(KEY);
});

test('sin llamada a función se devuelve vacía y el motor decide', async () => {
  jest.spyOn(global, 'fetch').mockResolvedValue(reply(null, 'stop'));
  await expect(live().decide(request)).resolves.toMatchObject({ calls: [] });
});

test('tras un truncamiento amplía el tope de salida y suma el consumo; nunca hay un tercer intento', async () => {
  const spy = jest.spyOn(global, 'fetch').mockResolvedValue(reply([call], 'length'));
  const error = await failureOf(live().decide(request));
  expect(error).toMatchObject({ code: 'AI_TRUNCATED', usage: { input: 6, output: 4 } });
  expect(spy).toHaveBeenCalledTimes(2);
  expect([sent(spy, 0).max_tokens, sent(spy, 1).max_tokens]).toEqual([2048, 4096]);
});

test('truncada sin margen para ampliar: no repite la misma petición', async () => {
  const spy = jest.spyOn(global, 'fetch').mockResolvedValue(reply([call], 'length'));
  await expect(live({ LLM_MAX_TOKENS: '2048' }).decide(request)).rejects.toMatchObject({ code: 'AI_TRUNCATED' });
  expect(spy).toHaveBeenCalledTimes(1);
  expect(mockBudget.reserve).toHaveBeenCalledTimes(1);
});

test('sin presupuesto no se llama al proveedor; sin saldo para reintentar se informa la causa', async () => {
  const AppError = require('../../src/shared/errors/AppError');
  const exhausted = new AppError(429, 'AI_BUDGET_EXHAUSTED', 'sin saldo');
  const spy = jest.spyOn(global, 'fetch').mockResolvedValue(response({}, 500));
  const beforeCall = jest.fn();
  mockBudget.reserve.mockRejectedValueOnce(exhausted);
  await expect(live().decide({ ...request, beforeCall })).rejects.toMatchObject({ code: 'AI_BUDGET_EXHAUSTED' });
  expect(spy).not.toHaveBeenCalled();
  expect(beforeCall).not.toHaveBeenCalled();
  mockBudget.reserve.mockResolvedValueOnce({ id: 'r' }).mockRejectedValueOnce(exhausted);
  await expect(live().decide(request)).rejects.toMatchObject({ code: 'AI_PROVIDER_ERROR' });
  expect(spy).toHaveBeenCalledTimes(1);
});

test('liquida según lo que se sabe del cobro', async () => {
  const settled = () => mockBudget.settle.mock.calls.at(-1)[1];
  jest.spyOn(global, 'fetch').mockResolvedValue(response({}, 401));
  await failureOf(live().decide(request));
  expect(settled()).toMatchObject({ status: 'released', outcome: 'http_401' });
  global.fetch.mockResolvedValue(response({}, 500));
  await failureOf(live().decide(request));
  expect(settled()).toMatchObject({ status: 'uncertain', outcome: 'http_500' });
  global.fetch.mockResolvedValue({ ok: true, status: 200, json: () => Promise.reject(new Error()) });
  await failureOf(live().decide(request));
  expect(settled()).toMatchObject({ status: 'uncertain', outcome: 'unreadable' });
  global.fetch.mockResolvedValue(reply([call], 'content_filter'));
  await failureOf(live().decide(request));
  expect(settled()).toMatchObject({ status: 'settled', outcome: 'bad_finish' });
});

test('la cuota se consume tras reservar; si la rechaza, se libera la reserva y no se llama', async () => {
  const spy = jest.spyOn(global, 'fetch');
  const beforeCall = jest.fn().mockRejectedValue(Object.assign(new Error(), { code: 'AI_QUOTA_EXCEEDED' }));
  await expect(live().decide({ ...request, beforeCall })).rejects.toMatchObject({ code: 'AI_QUOTA_EXCEEDED' });
  expect(mockBudget.settle.mock.calls.at(-1)[1]).toMatchObject({ status: 'released', outcome: 'not_sent' });
  expect(spy).not.toHaveBeenCalled();
});

test('un fallo al liquidar no pierde la respuesta válida', async () => {
  jest.spyOn(global, 'fetch').mockResolvedValue(reply());
  mockBudget.settle.mockRejectedValue(new Error('base caída'));
  await expect(live().decide(request)).resolves.toMatchObject({ mode: 'live' });
});

test('identifica proveedor y modelo efectivos sin exponer la clave', () => {
  expect(live().describeProvider()).toEqual({
    mode: 'live',
    provider: 'deepseek',
    model: 'deepseek-flash',
    realExecution: 'automatic',
  });
  expect(load({ LLM_PROVIDER: 'simulated' }).describeProvider()).toEqual({
    mode: 'simulated',
    provider: 'simulator',
    model: null,
    realExecution: 'off',
  });
  expect(load({ LLM_PROVIDER: 'disabled' }).describeProvider()).toMatchObject({ provider: null });
});

test('limita el tamaño de entrada y la concurrencia sin salir a la red', async () => {
  let release;
  const spy = jest.spyOn(global, 'fetch').mockImplementation(() => new Promise((resolve) => (release = resolve)));
  const service = live({ AI_MAX_CONCURRENCY: '1' });
  await expect(
    service.decide({ ...request, messages: [{ role: 'user', content: 'x'.repeat(200_000) }] }),
  ).rejects.toMatchObject({ code: 'AI_INPUT_TOO_LARGE' });
  expect(spy).not.toHaveBeenCalled();
  const first = service.decide(request);
  await new Promise((resolve) => setImmediate(resolve));
  await expect(service.decide(request)).rejects.toMatchObject({ status: 429, code: 'AI_BUSY' });
  release(reply());
  await expect(first).resolves.toMatchObject({ mode: 'live' });
});

// Límites acumulados por ejecución (ADR 0032): el medidor se comparte entre decisiones.
describe('consumo acumulado de una ejecución', () => {
  const meterOf = (limits) => {
    const { createMeter } = require('../../src/modules/insurance-intelligence/agents/meter');
    return createMeter(limits);
  };

  test('cada reintento cuenta como llamada y el tope lo impide', async () => {
    const spy = jest.spyOn(global, 'fetch').mockResolvedValue(response({}, 503));
    const meter = meterOf({ providerCalls: 3 });
    const service = live();
    await failureOf(service.decide({ ...request, meter }));
    expect(meter.snapshot()).toMatchObject({ providerCalls: 2, retries: 1 });
    // Queda una llamada: el reintento no sale y se informa el fallo original.
    await expect(service.decide({ ...request, meter })).rejects.toMatchObject({ code: 'AI_PROVIDER_ERROR' });
    expect(spy).toHaveBeenCalledTimes(3);
    await expect(service.decide({ ...request, meter })).rejects.toMatchObject({ code: 'RUN_LIMIT', limit: 'calls' });
    expect(spy).toHaveBeenCalledTimes(3);
    expect(mockBudget.reserve).toHaveBeenCalledTimes(3);
  });

  test('recorta la salida al remanente y no llama cuando ya no cabe una respuesta', async () => {
    const spy = jest
      .spyOn(global, 'fetch')
      .mockResolvedValue(reply([call], 'tool_calls', { prompt_tokens: 3, completion_tokens: 1800 }));
    const meter = meterOf({ outputTokens: 4000 });
    const service = live();
    await service.decide({ ...request, meter });
    await service.decide({ ...request, meter });
    await expect(service.decide({ ...request, meter })).resolves.toBeDefined();
    expect(sent(spy, 2).max_tokens).toBe(400);
    await expect(service.decide({ ...request, meter })).rejects.toMatchObject({ code: 'RUN_LIMIT', limit: 'output' });
    expect(spy).toHaveBeenCalledTimes(3);
  });

  test('uso desconocido: se cuenta el peor caso; rechazo no facturado: nada', async () => {
    const service = live();
    jest.spyOn(global, 'fetch').mockResolvedValue(reply([call], 'tool_calls', undefined));
    mockBudget.settle.mockImplementation(async (reservation) => ({
      status: 'uncertain',
      chargedNano: reservation.amountNano,
    }));
    const unknown = meterOf();
    await service.decide({ ...request, meter: unknown });
    const worst = unknown.snapshot();
    expect(worst.outputTokens).toBe(2048);
    expect(worst.inputTokens).toBeGreaterThan(256);
    expect(worst.chargedNano).toBe(worst.reservedNano);

    global.fetch.mockResolvedValue(response({}, 401));
    mockBudget.settle.mockImplementation(async () => ({ status: 'released', chargedNano: 0n }));
    const released = meterOf();
    await failureOf(service.decide({ ...request, meter: released }));
    expect(released.snapshot()).toMatchObject({ providerCalls: 1, inputTokens: 0, outputTokens: 0, chargedNano: '0' });
  });

  test('error de red: el costo reservado queda consumido', async () => {
    jest.spyOn(global, 'fetch').mockRejectedValue(new TypeError('fetch failed'));
    mockBudget.settle.mockImplementation(async (reservation, result) => ({
      status: result.status,
      chargedNano: reservation.amountNano,
    }));
    const meter = meterOf();
    await failureOf(live().decide({ ...request, meter }));
    const used = meter.snapshot();
    expect(used.providerCalls).toBe(1);
    expect(BigInt(used.chargedNano)).toBeGreaterThan(0n);
    expect(used.chargedNano).toBe(used.reservedNano);
  });

  test('sin presupuesto de la ejecución no se reserva ni se llama', async () => {
    const spy = jest.spyOn(global, 'fetch');
    const meter = meterOf({ costNano: 1000n });
    await expect(live().decide({ ...request, meter })).rejects.toMatchObject({ code: 'RUN_LIMIT', limit: 'cost' });
    await expect(live().decide({ ...request, meter: meterOf({ inputTokens: 10 }) })).rejects.toMatchObject({
      limit: 'input',
    });
    expect(mockBudget.reserve).not.toHaveBeenCalled();
    expect(spy).not.toHaveBeenCalled();
  });

  test('decisiones concurrentes no sobrepasan el tope compartido', async () => {
    const spy = jest.spyOn(global, 'fetch').mockResolvedValue(reply());
    const meter = meterOf({ providerCalls: 1 });
    const service = live({ AI_MAX_CONCURRENCY: '2' });
    const results = await Promise.allSettled([
      service.decide({ ...request, meter }),
      service.decide({ ...request, meter }),
    ]);
    expect(results.map((item) => item.status).sort()).toEqual(['fulfilled', 'rejected']);
    expect(spy).toHaveBeenCalledTimes(1);
  });
});

test('tool_choice: required por defecto; `auto` solo si se pide explícitamente y un valor ajeno vuelve a required', async () => {
  const spy = jest.spyOn(global, 'fetch').mockResolvedValue(reply());
  const service = live();
  await service.decide(request);
  await service.decide({ ...request, toolChoice: 'auto' });
  await service.decide({ ...request, toolChoice: { type: 'function', function: { name: 'x' } } });
  expect([0, 1, 2].map((index) => sent(spy, index).tool_choice)).toEqual(['required', 'auto', 'required']);
});

test('varias llamadas en una respuesta se conservan para que el motor procese la primera con su id', async () => {
  const second = { ...call, id: 'c2' };
  jest.spyOn(global, 'fetch').mockResolvedValue(reply([call, second]));
  const result = await live().decide(request);
  expect(result.calls.map((item) => item.id)).toEqual(['c1', 'c2']);
});
