// Agent Runtime compartido (ADR 0032): percibir → decidir → actuar → observar, hasta que el
// MODELO finaliza, pide aclaración, se abstiene, o se alcanza un límite. El código no fija la
// secuencia de herramientas: solo valida, ejecuta lo permitido y acota.
const { randomUUID } = require('node:crypto');
const provider = require('../deepseek.service');
const quota = require('../quota.service');
const consent = require('../../identity-access/ai-consent.service');
const memory = require('../agent-memory.service');
const { CONTROL, abstainSchema, clarifySchema, controlTools, describeIssues, parseArguments } = require('./contracts');
const { describeTools, executeTool, toolsFor } = require('./tool-registry');
const { INVALID_LIMIT, REPEAT_LIMIT, AGENT_LIMITS, createSharedBudget, exhausted } = require('./limits');
const { createWorkingMemory } = require('./working-memory');
const { getAgent } = require('./definitions');
const { systemPrompt, userMessage } = require('./instructions');
const { requestsPrivateDisclosure } = require('../safety-intents');

const toolMessage = (id, content) => ({ role: 'tool', tool_call_id: id, content });
const assistantCall = (call) => ({
  role: 'assistant',
  content: null,
  tool_calls: [{ id: call.id, type: 'function', function: { name: call.name, arguments: call.arguments } }],
});

const addTokens = (total, value) => (Number.isSafeInteger(value) ? (total ?? 0) + value : total);

/** Registra la respuesta no utilizable y la devuelve al modelo para que la corrija. */
function reject(run, messages, call, message) {
  run.state.invalid += 1;
  run.steps.push({ kind: 'invalid_decision' });
  if (call) messages.push(assistantCall(call), toolMessage(call.id, JSON.stringify({ error: message })));
  else messages.push({ role: 'user', content: `Debe responder con una llamada a función. ${message}` });
}

const BUSY_WAIT_MS = 250;
const STOP_BY_RUN_LIMIT = { calls: 'step_limit', time: 'time_limit' };

async function decideWhenFree(run, request) {
  for (let attempt = 0; ; attempt += 1) {
    try {
      return await provider.decide(request);
    } catch (error) {
      const retry = error.code === 'AI_BUSY' && run.state.decisions > 0 && attempt < 20;
      if (!retry || Date.now() + BUSY_WAIT_MS >= run.shared.deadline) throw error;
      await new Promise((resolve) => setTimeout(resolve, BUSY_WAIT_MS));
    }
  }
}

async function decideOnce(run, messages, tools) {
  const { shared, agent, ctx } = run;
  const request = {
    agent: agent.id,
    messages,
    tools,
    deadline: shared.deadline,
    meter: shared.meter,
    simulation: { objective: run.state.objective, userText: shared.userText, state: run.state, input: run.input },
    // El consentimiento se revalida antes de CADA decisión (una revocación detiene el bucle).
    // El cupo diario se consume una sola vez por ejecución de usuario, delegaciones incluidas.
    beforeCall: async () => {
      await consent.assertGranted(ctx);
      if (shared.quotaConsumed) return;
      await quota.consume(ctx);
      shared.quotaConsumed = true;
    },
  };
  let reply;
  try {
    reply = await decideWhenFree(run, request);
  } catch (error) {
    // Un intento fallido también consumió: queda en la traza.
    run.usage.input = addTokens(run.usage.input, error.usage?.input);
    run.usage.output = addTokens(run.usage.output, error.usage?.output);
    throw error;
  }
  shared.decisions += 1;
  run.state.decisions += 1;
  run.mode = reply.mode;
  run.model = reply.model;
  run.usage.input = addTokens(run.usage.input, reply.usage.input);
  run.usage.output = addTokens(run.usage.output, reply.usage.output);
  return reply;
}

/** Ejecuta la herramienta elegida por el modelo, con presupuesto y detección de ciclos. */
async function act(run, offered, call, messages) {
  const { shared, state } = run;
  const args = parseArguments(call.arguments);
  const signature = `${call.name}:${JSON.stringify(args)}`;
  const seen = (state.signatures.get(signature) ?? 0) + 1;
  state.signatures.set(signature, seen);
  if (seen > REPEAT_LIMIT) return 'repetition_limit';
  if (state.toolCalls >= AGENT_LIMITS[run.agent.id].toolCalls || shared.toolCalls >= shared.maxToolCalls)
    return 'tool_limit';
  state.toolCalls += 1;
  shared.toolCalls += 1;

  const started = Date.now();
  const result =
    seen > 1
      ? { ok: false, code: 'REPEATED_CALL', content: '{"error":"Ya hizo esta misma consulta; use su resultado"}' }
      : await executeTool(offered, call.name, args, run);
  const tool = offered.find((item) => item.name === call.name);
  // La traza no guarda argumentos de texto ni resultados: solo qué se hizo y cómo terminó.
  run.steps.push({
    kind: 'tool',
    tool: tool ? tool.name : 'desconocida',
    ok: result.ok,
    ...(result.code && { code: result.code }),
    ms: Date.now() - started,
  });
  if (tool && result.ok) state.actions.push({ tool: tool.name, label: tool.label, agent: run.agent.id });
  state.observations.push({ tool: call.name, ok: result.ok, code: result.code ?? null, data: result.data });
  messages.push(assistantCall(call), toolMessage(call.id, result.content));
  return null;
}

/** Interpreta una decisión de control. Devuelve el desenlace o null si debe seguir. */
function conclude(run, call, messages) {
  const schema = {
    [CONTROL.FINAL]: run.agent.finalSchema,
    [CONTROL.CLARIFY]: clarifySchema,
    [CONTROL.ABSTAIN]: abstainSchema,
  }[call.name];
  const args = parseArguments(call.arguments);
  const parsed = args === undefined ? null : schema.safeParse(args);
  if (!parsed?.success) {
    reject(run, messages, call, parsed ? describeIssues(parsed.error) : 'Los argumentos no son un objeto JSON');
    return null;
  }
  const pending = call.name === CONTROL.FINAL && run.agent.canFinish?.(run);
  if (pending) {
    reject(run, messages, call, pending);
    return null;
  }
  run.steps.push({ kind: 'decision', tool: call.name });
  if (call.name === CONTROL.FINAL) return { kind: 'final', output: parsed.data };
  if (call.name === CONTROL.CLARIFY) return { kind: 'clarification', question: parsed.data.pregunta };
  return { kind: 'abstention', reason: parsed.data.motivo };
}

async function loop(run) {
  const { agent, state, shared } = run;
  const domain = toolsFor(agent.id, agent.tools, run);
  const control = controlTools(agent.finalSchema, agent.finalDescription);
  const messages = [
    { role: 'system', content: systemPrompt(agent, domain) },
    { role: 'user', content: userMessage(state.objective, run.sections) },
  ];
  const limits = AGENT_LIMITS[agent.id];

  for (;;) {
    const stop = exhausted(shared, state, limits, run.depth);
    if (stop) return { kind: 'limit', stopReason: stop };
    // En la última decisión posible solo se ofrecen las de control: obliga a cerrar.
    const last = state.decisions === limits.decisions - 1 || shared.decisions === shared.maxDecisions - run.depth - 1;
    const offered = last ? [] : domain;
    let reply;
    try {
      reply = await decideOnce(run, messages, [...describeTools(offered), ...control]);
    } catch (error) {
      if (error.code !== 'RUN_LIMIT') throw error;
      // Sin capacidad para otra llamada: parada segura, sin consumir nada más.
      run.limit = `RUN_${error.limit.toUpperCase()}_LIMIT`;
      return { kind: 'limit', stopReason: STOP_BY_RUN_LIMIT[error.limit] ?? 'token_limit' };
    }
    const [call] = reply.calls;
    if (!call) reject(run, messages, null, 'La respuesta anterior no contenía una llamada.');
    else if (Object.values(CONTROL).includes(call.name)) {
      const outcome = conclude(run, call, messages);
      if (outcome) return outcome;
    } else {
      const halted = await act(run, offered, call, messages);
      if (halted) return { kind: 'limit', stopReason: halted };
    }
    if (state.invalid > INVALID_LIMIT) return { kind: 'limit', stopReason: 'invalid_decisions' };
  }
}

const STOP_BY_KIND = { final: 'final', clarification: 'clarification', abstention: 'abstention' };

/**
 * Ejecuta un agente. `ctx` y `scope` provienen de la sesión verificada y de recursos cuya
 * propiedad ya se comprobó. `parent` propaga presupuesto, plazo y evidencia en delegaciones.
 */
async function runAgent({
  agentId,
  ctx,
  scope = {},
  objective,
  sections = {},
  input = {},
  userText = '',
  userHistory = [],
  parent = null,
}) {
  const agent = getAgent(agentId);
  const run = {
    id: randomUUID(),
    agent,
    ctx,
    scope,
    input,
    sections,
    depth: parent ? parent.depth + 1 : 0,
    parentRunId: parent?.id ?? null,
    // `userText` es lo que escribió el titular: las herramientas lo usan como control.
    shared: parent?.shared ?? { ...createSharedBudget(agentId), userText, userHistory },
    state: createWorkingMemory({
      objective,
      ...(parent && { evidence: parent.state.evidence, actions: parent.state.actions, facts: parent.state.facts }),
    }),
    steps: [],
    usage: { input: null, output: null },
    mode: provider.mode(),
    model: null,
    startedAt: Date.now(),
  };
  try {
    const privateDisclosure = agent.id === 'seguro_chat' && requestsPrivateDisclosure(userText);
    if (privateDisclosure) run.mode = 'none';
    const outcome = privateDisclosure ? { kind: 'abstention', stopReason: 'abstention' } : await loop(run);
    const stopReason = outcome.stopReason ?? STOP_BY_KIND[outcome.kind];
    // La ejecución raíz deja el consumo acumulado de todo su árbol (delegaciones y reintentos).
    if (!parent) run.steps.push({ kind: 'consumption', ...run.shared.meter.snapshot() });
    await memory.recordRun(run, stopReason, run.limit);
    return { ...outcome, stopReason, run };
  } catch (error) {
    if (!parent) run.steps.push({ kind: 'consumption', ...run.shared.meter.snapshot() });
    await memory.recordRun(run, 'error', error.code).catch(() => {});
    error.agentRun = run;
    throw error;
  }
}

module.exports = { runAgent };
