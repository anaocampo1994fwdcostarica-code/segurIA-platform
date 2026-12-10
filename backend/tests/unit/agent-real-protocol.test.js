// Protocolo con el proveedor REAL (adaptador + motor) con `fetch` guionizado: reproduce lo
// observado con DeepSeek en COV-01 (consultar_poliza, buscar_clausulas repetida con argumentos
// equivalentes, herramienta inexistente en el turno de cierre) y comprueba el contrato de
// mensajes, el tratamiento de argumentos inválidos y la contabilidad de tokens y presupuesto.
// Ninguna prueba sale a la red ni usa credenciales.
const mockBudget = { reserve: jest.fn(), settle: jest.fn() };
const mockSearch = jest.fn();
jest.mock('../../src/modules/insurance-intelligence/budget.service', () => mockBudget);
jest.mock('../../src/modules/platform-administration/integration-log.service', () => ({ record: jest.fn() }));
jest.mock('../../src/modules/insurance-intelligence/quota.service', () => ({ consume: jest.fn() }));
jest.mock('../../src/modules/identity-access/ai-consent.service', () => ({ assertGranted: jest.fn() }));
jest.mock('../../src/modules/insurance-intelligence/agent-memory.service', () => ({
  recordRun: jest.fn(),
  recall: jest.fn(async () => []),
  remember: jest.fn(),
}));
jest.mock('../../src/modules/insurance-intelligence/interaction.service', () => ({ findLatestResult: jest.fn() }));
jest.mock('../../src/modules/insurance-intelligence/agents/sources', () => ({
  searchClauses: mockSearch,
  searchKnowledge: jest.fn(async () => []),
  confirmedClauses: jest.fn(async () => []),
  liveSources: jest.fn(async () => null),
  signature: jest.fn(),
}));

const { costNano } = require('../../src/config/ai-pricing');
const { settle: settleOutcome } = require('../../src/modules/insurance-intelligence/agents/outcome');

const clause = {
  type: 'clause',
  id: 'clausula-1',
  kind: 'coverage',
  title: 'Hospitalización',
  text: 'COBERTURA: Hospitalización por accidente.',
  pageNumber: 1,
};
const ctx = Object.freeze({ userId: 'titular', role: 'insured' });
const scope = { version: { policyId: 'p', versionId: 'v', versionNumber: 1, policyType: 'medical' } };

function loadRuntime() {
  let runtime;
  jest.isolateModules(() => {
    const previous = { ...process.env };
    Object.assign(process.env, {
      LLM_PROVIDER: 'deepseek',
      DEEPSEEK_API_KEY: 'clave-sintetica-no-valida',
      AI_REAL_EXECUTION: 'automatic',
    });
    runtime = require('../../src/modules/insurance-intelligence/agents/runtime');
    process.env = previous;
  });
  return runtime;
}

/** Contrato OpenAI/DeepSeek de mensajes: cada tool_call tiene su `tool` con el mismo id, en orden. */
function protocolViolations(messages) {
  const problems = [];
  const pending = [];
  for (const message of messages) {
    if (message.role === 'tool') {
      const expected = pending.shift();
      if (!expected || message.tool_call_id !== expected) problems.push(`tool sin emparejar: ${message.tool_call_id}`);
      if (typeof message.content !== 'string' || !message.content) problems.push('contenido de tool vacío');
    } else {
      if (pending.length) problems.push('assistant con tool_calls sin respuesta');
      pending.length = 0;
    }
    for (const toolCall of message.tool_calls ?? []) {
      pending.push(toolCall.id);
      try {
        JSON.parse(toolCall.function.arguments);
      } catch {
        problems.push(`arguments no es JSON: ${toolCall.function.name}`);
      }
      if (message.content !== null) problems.push('assistant con tool_calls debe llevar content null');
    }
  }
  return problems;
}

const wire = [];
const toolCall = (id, name, args) => ({
  id,
  type: 'function',
  function: { name, arguments: typeof args === 'string' ? args : JSON.stringify(args) },
});
const completion = (calls, usage) => ({
  ok: true,
  status: 200,
  json: async () => ({
    model: 'deepseek-flash',
    choices: [{ finish_reason: 'tool_calls', message: { content: null, tool_calls: calls } }],
    usage,
  }),
});
const usageOf = (index) => ({ prompt_tokens: 1000 + index * 400, completion_tokens: 40 + index });

/** Cada paso del guion recibe el cuerpo que SegurIA envió y devuelve las llamadas del modelo. */
function provider(...steps) {
  let index = 0;
  jest.spyOn(global, 'fetch').mockImplementation(async (_url, options) => {
    const body = JSON.parse(options.body);
    wire.push(body);
    const step = steps[index];
    index += 1;
    if (!step) throw new Error('el guion terminó: llamada inesperada al proveedor');
    return completion(typeof step === 'function' ? step(body) : step, usageOf(index));
  });
}
const refOf = (body) => {
  const found = body.messages
    .filter((message) => message.role === 'tool')
    .map((message) => JSON.parse(message.content))
    .find((content) => content.resultados?.length);
  return found.resultados[0].ref;
};
const final = (body) => [
  toolCall('f1', 'finalizar_respuesta', {
    outcome: 'answered',
    points: [
      {
        statement: 'La póliza documenta cobertura de hospitalización por accidente.',
        citations: [{ ref: refOf(body), quote: clause.text }],
      },
    ],
  }),
];

beforeEach(() => {
  wire.length = 0;
  mockSearch.mockResolvedValue([clause]);
  mockBudget.reserve.mockImplementation(async (request) => ({
    id: 'r',
    model: request.model,
    amountNano: request.amountNano,
  }));
  mockBudget.settle.mockImplementation(async (reservation, { status, usage }) => ({
    status,
    chargedNano: costNano(reservation.model, usage),
  }));
});

const run = (extra = {}) =>
  loadRuntime().runAgent({
    agentId: 'coverage_ai',
    ctx,
    scope,
    objective: '¿Qué cobertura tengo por hospitalización por accidente?',
    ...extra,
  });

test('COV-01 real: consultar_poliza, búsquedas equivalentes y herramienta inexistente terminan con respuesta citada', async () => {
  provider(
    [toolCall('a1', 'consultar_poliza', {})],
    [toolCall('a2', 'buscar_clausulas', { consulta: 'Hospitalización por accidente' })],
    // Equivalente: otro orden, mayúsculas y sin acentos.
    [toolCall('a3', 'buscar_clausulas', { consulta: 'ACCIDENTE hospitalizacion' })],
    [toolCall('a4', 'buscar_clausulas', { consulta: 'hospitalización  accidente.' })],
    // Turno de cierre: el modelo insiste con una función que ya no se le ofrece.
    [toolCall('a5', 'buscar_clausulas', { consulta: 'hospitalización' })],
    final,
  );
  const result = await run();

  expect(result).toMatchObject({ kind: 'final', stopReason: 'final' });
  // La consulta equivalente se ejecutó UNA vez; la póliza otra.
  expect(mockSearch).toHaveBeenCalledTimes(1);
  expect(result.run.state).toMatchObject({ toolCalls: 2, repeats: 2, protocol: 1 });
  expect(result.run.steps.filter((s) => s.kind === 'tool').map((s) => s.code ?? 'ok')).toEqual([
    'ok',
    'ok',
    'REPEATED_CALL',
    'REPEATED_CALL',
    'UNKNOWN_TOOL',
  ]);
  // Dentro de los topes globales (7 decisiones, 10 llamadas).
  expect(wire).toHaveLength(6);
  expect(result.run.shared.decisions).toBeLessThanOrEqual(7);
  // El resultado final está fundamentado: la cita se verifica contra la evidencia reunida.
  const shaped = settleOutcome(result);
  expect(shaped.status).toBe('answered');
  expect(shaped.result.points[0].citations[0].quote).toBe(clause.text);
});

test('contrato de mensajes: nombre y id íntegros, tool_choice required, sin razonamiento y sin repetir tool_call_id', async () => {
  provider(
    [toolCall('x1', 'consultar_poliza', {})],
    [toolCall('x2', 'buscar_clausulas', { consulta: 'hospitalización' })],
    final,
  );
  await run();
  for (const body of wire) {
    expect(protocolViolations(body.messages)).toEqual([]);
    expect(body).toMatchObject({ tool_choice: 'required', thinking: { type: 'disabled' } });
    expect(body.tools.map((tool) => tool.function.name)).toEqual(expect.arrayContaining(['finalizar_respuesta']));
  }
  const last = wire.at(-1).messages;
  expect(last.filter((m) => m.role === 'assistant').map((m) => m.tool_calls[0].id)).toEqual(['x1', 'x2']);
  expect(last.filter((m) => m.role === 'tool').map((m) => m.tool_call_id)).toEqual(['x1', 'x2']);
  // El resultado llega legible: JSON con referencias y texto literal para citar.
  const search = JSON.parse(last.filter((m) => m.role === 'tool')[1].content);
  expect(search.resultados[0]).toMatchObject({ ref: 'C1', texto: clause.text });
});

test('en el turno de cierre solo se ofrecen las decisiones de control y se avisa dentro del resultado', async () => {
  provider(
    [toolCall('c1', 'buscar_clausulas', { consulta: 'ambulancia terrestre' })],
    [toolCall('c2', 'buscar_clausulas', { consulta: 'cirugía ambulatoria' })],
    [toolCall('c3', 'buscar_clausulas', { consulta: 'medicamentos genéricos' })],
    final,
  );
  await run();
  const names = (body) => body.tools.map((tool) => tool.function.name);
  expect(names(wire[2])).toContain('buscar_clausulas');
  expect(names(wire[3])).toEqual(['finalizar_respuesta', 'pedir_aclaracion', 'abstenerse']);
  const notice = (body) => {
    const last = body.messages.at(-1);
    return last.role === 'tool' ? JSON.parse(last.content).aviso_del_sistema : undefined;
  };
  const notices = wire.map(notice);
  expect(notices[2]).toContain('Le queda un turno');
  expect(notices[3]).toContain('no quedan turnos');
});

test('argumentos que no son JSON: error estructurado al modelo y el mensaje reenviado conserva JSON válido', async () => {
  provider(
    [toolCall('j1', 'buscar_clausulas', '{"consulta": "hospital')],
    [toolCall('j2', 'buscar_clausulas', { consulta: 'hospitalización' })],
    final,
  );
  const result = await run();
  expect(result.kind).toBe('final');
  const error = JSON.parse(wire[1].messages.at(-1).content);
  expect(error).toMatchObject({ codigo: 'INVALID_ARGUMENTS', parametros: ['consulta', 'tipos', 'fecha'] });
  expect(error.error).toContain('JSON válido');
  // Lo que se reenvía del mensaje assistant nunca es JSON inválido.
  expect(protocolViolations(wire[1].messages)).toEqual([]);
  expect(wire[1].messages.at(-2).tool_calls[0]).toMatchObject({ id: 'j1', function: { arguments: '{}' } });
  expect(result.run.state).toMatchObject({ protocol: 1, toolCalls: 1 });
});

test('contabilidad: tokens, llamadas y costo de todas las decisiones quedan en el medidor y la traza', async () => {
  provider(
    [toolCall('m1', 'consultar_poliza', {})],
    [toolCall('m2', 'buscar_clausulas', { consulta: 'hospitalización' })],
    final,
  );
  const result = await run();
  const usages = [1, 2, 3].map(usageOf);
  const sum = (key) => usages.reduce((total, usage) => total + usage[key], 0);
  expect(result.run.usage).toEqual({ input: sum('prompt_tokens'), output: sum('completion_tokens') });
  const snapshot = result.run.shared.meter.snapshot();
  expect(snapshot).toMatchObject({
    providerCalls: 3,
    retries: 0,
    inputTokens: sum('prompt_tokens'),
    outputTokens: sum('completion_tokens'),
  });
  const real = usages.reduce((total, usage) => total + costNano('deepseek-flash', usage), 0n);
  expect(snapshot.chargedNano).toBe(real.toString());
  // La reserva por intento cubre siempre el peor caso, nunca menos que lo cobrado.
  const reserved = mockBudget.reserve.mock.calls.reduce((total, [item]) => total + item.amountNano, 0n);
  expect(mockBudget.reserve).toHaveBeenCalledTimes(3);
  expect(reserved).toBeGreaterThan(real);
  expect(BigInt(snapshot.reservedNano)).toBe(reserved);
  expect(result.run.steps.at(-1)).toMatchObject({ kind: 'consumption', providerCalls: 3 });
});

test('un resultado repetido no se vuelve a pagar en herramientas pero sí cuenta como llamada del proveedor', async () => {
  provider(
    [toolCall('r1', 'buscar_clausulas', { consulta: 'hospitalización' })],
    [toolCall('r2', 'buscar_clausulas', { consulta: 'Hospitalización' })],
    final,
  );
  const result = await run();
  expect(mockSearch).toHaveBeenCalledTimes(1);
  expect(result.run.shared.meter.snapshot().providerCalls).toBe(3);
  expect(result.run.state.toolCalls).toBe(1);
});
