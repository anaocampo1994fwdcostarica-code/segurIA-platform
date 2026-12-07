// Adaptador del proveedor con fetch simulado: ninguna prueba sale a la red.
const KEY = 'clave-sintetica-no-valida';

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
    model: 'deepseek-chat',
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
  expect(JSON.parse(options.body)).toMatchObject({ max_tokens: 4096, response_format: { type: 'json_object' } });
});

test('reintenta una sola vez ante 429/5xx y no reintenta un 401', async () => {
  const spy = jest.spyOn(global, 'fetch').mockResolvedValue(response({}, 429));
  await expect(live().completeJson(input)).rejects.toMatchObject({ status: 502 });
  expect(spy).toHaveBeenCalledTimes(2);
  spy.mockClear().mockResolvedValue(response({}, 401));
  await expect(live().completeJson(input)).rejects.toMatchObject({ code: 'AI_PROVIDER_ERROR' });
  expect(spy).toHaveBeenCalledTimes(1);
});

test.each([
  ['tiempo agotado', () => Promise.reject(Object.assign(new Error(), { name: 'TimeoutError' })), 'AI_TIMEOUT'],
  ['red caída', () => Promise.reject(new TypeError('fetch failed')), 'AI_PROVIDER_ERROR'],
  ['salida truncada', () => Promise.resolve(completion('{}', 'length')), 'AI_PROVIDER_ERROR'],
  ['JSON inválido', () => Promise.resolve(completion('no json')), 'AI_PROVIDER_ERROR'],
])('%s: error controlado sin filtrar detalles', async (_name, implementation, code) => {
  jest.spyOn(global, 'fetch').mockImplementation(implementation);
  const error = await live()
    .completeJson(input)
    .catch((caught) => caught);
  expect(error.code).toBe(code);
  expect(error.message).not.toContain(KEY);
});

test('limita el tamaño de entrada y la concurrencia', async () => {
  let release;
  jest.spyOn(global, 'fetch').mockImplementation(() => new Promise((resolve) => (release = resolve)));
  const service = live({ AI_MAX_CONCURRENCY: '1' });
  await expect(service.completeJson({ ...input, user: 'x'.repeat(100_000) })).rejects.toMatchObject({
    code: 'AI_INPUT_TOO_LARGE',
  });
  const first = service.completeJson(input);
  await expect(service.completeJson(input)).rejects.toMatchObject({ status: 429, code: 'AI_BUSY' });
  release(completion('{}'));
  await expect(first).resolves.toMatchObject({ mode: 'live' });
});
