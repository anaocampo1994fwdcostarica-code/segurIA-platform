// Agent Runtime compartido (ADR 0032): percibir → decidir → actuar → observar, hasta que el
// MODELO finaliza, pide aclaración, se abstiene, o se alcanza un límite. El código no fija la
// secuencia de herramientas: solo valida, ejecuta lo permitido y acota.
const { randomUUID } = require('node:crypto');
const provider = require('../deepseek.service');
const quota = require('../quota.service');
const consent = require('../../identity-access/ai-consent.service');
const memory = require('../agent-memory.service');
const { CONTROL, abstainSchema, clarifySchema, controlTools, describeIssues, parseArguments } = require('./contracts');
const { describeTools, executeTool, inspectCall, toolsFor } = require('./tool-registry');
const {
  INVALID_LIMIT,
  PROTOCOL_LIMIT,
  RECOVERY_LIMIT,
  REPEAT_LIMIT,
  AGENT_LIMITS,
  createSharedBudget,
  exhausted,
} = require('./limits');
const { callSignature } = require('./call-signature');
const { createWorkingMemory } = require('./working-memory');
const { reviewOutput } = require('./shape');
const { getAgent } = require('./definitions');
const { closingNotice, systemPrompt, userMessage } = require('./instructions');
const memoryPolicies = require('./memory-policies');
const interactions = require('../interaction.service');
const { requestsPrivateDisclosure } = require('../safety-intents');

const toolMessage = (id, content) => ({ role: 'tool', tool_call_id: id, content });
// El mensaje assistant se reenvía ÍNTEGRO (mismo id y nombre) para que el proveedor empareje
// `tool_call_id`. Unos argumentos que no son JSON no se reenvían tal cual: el proveedor puede
// rechazar el historial completo, así que se sustituyen por «{}» (el error ya se informó).
const assistantCall = (call) => ({
  role: 'assistant',
  content: null,
  tool_calls: [
    {
      id: call.id,
      type: 'function',
      function: { name: call.name, arguments: parseArguments(call.arguments) === undefined ? '{}' : call.arguments },
    },
  ],
});

/** Añade un aviso del sistema al resultado (siempre un objeto JSON) sin alterar el resto. */
function withNotice(content, notice) {
  try {
    const value = JSON.parse(content);
    return value && typeof value === 'object' && !Array.isArray(value)
      ? JSON.stringify({ ...value, aviso_del_sistema: notice })
      : content;
  } catch {
    return content;
  }
}

/** Resumen del resultado anterior para no reenviarlo completo cuando el modelo repite. */
function summarize(content) {
  try {
    const value = JSON.parse(content);
    if (Array.isArray(value?.resultados))
      return value.resultados.map((item) => ({ ...item, texto: String(item.texto ?? '').slice(0, 240) }));
  } catch {
    // Sin estructura conocida: se recorta el texto.
  }
  return String(content).slice(0, 1500);
}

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
    toolChoice: 'required',
    initiator: ctx.initiator,
    simulation: { objective: run.state.objective, userText: shared.userText, state: run.state, input: run.input },
    // El consentimiento se revalida antes de CADA decisión (una revocación detiene el bucle).
    // El cupo diario se consume una sola vez por ejecución de usuario, delegaciones incluidas.
    beforeCall: async () => {
      await consent.assertGranted(ctx);
      // Los eventos automáticos se limitan con AGENT_AUTO_DAILY_LIMIT, no con la cuota explícita.
      if (shared.quotaConsumed || ctx.automatic) return;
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

/**
 * Decisiones propias que cuentan contra el tope del agente: las de corrección (repetición
 * respondida o error de protocolo, hasta RECOVERY_LIMIT) no gastan pasos productivos, pero SÍ
 * cuentan en el tope global de decisiones, en las 10 llamadas y en los tokens y costo.
 */
const productive = (state) => ({ decisions: state.decisions - state.free });

/** Registra un turno de corrección si aún queda cupo de correcciones. */
function recover(state) {
  if (state.free < RECOVERY_LIMIT) state.free += 1;
}

/** Decisiones que aún caben (propias y globales); la última se reserva para cerrar. */
const turnsLeft = (run, limits) =>
  Math.min(
    limits.decisions - productive(run.state).decisions,
    run.shared.maxDecisions - run.depth - run.shared.decisions,
  );

/** ¿El próximo turno es el de síntesis, sin herramientas de consulta? */
const isClosingTurn = (run, limits) => Boolean(run.state.closing) || turnsLeft(run, limits) <= 1;

const TOOL_TURN_NOTICE =
  'Le queda un turno con herramientas; el siguiente solo admitirá finalizar_respuesta, pedir_aclaracion o abstenerse.';

/**
 * Avisa al modelo, dentro del último mensaje (el resultado de su llamada), de que el siguiente
 * turno es el de cierre, o de que queda uno con herramientas. Sin mensajes de rol adicionales.
 */
function announce(run, messages, limits) {
  const { state } = run;
  let notice = null;
  if (isClosingTurn(run, limits)) {
    if (!state.closingAnnounced) notice = closingNotice(state.closing);
    state.closingAnnounced = true;
  } else if (turnsLeft(run, limits) === 2) notice = TOOL_TURN_NOTICE;
  if (!notice) return;
  const last = messages.at(-1);
  if (last.role === 'tool') last.content = withNotice(last.content, notice);
  else messages.push({ role: 'user', content: notice });
}

/**
 * Error de protocolo: nombre inexistente, JSON o argumentos inválidos. Se devuelve al modelo con
 * un error estructurado y la lista de funciones válidas; no consume herramientas, pero sí está
 * acotado (PROTOCOL_LIMIT) y queda en la traza.
 */
function protocolError(run, messages, call, tool, failure) {
  run.state.protocol += 1;
  recover(run.state);
  run.steps.push({ kind: 'tool', tool: tool ? tool.name : 'desconocida', ok: false, code: failure.code, ms: 0 });
  run.state.observations.push({ tool: call.name, ok: false, code: failure.code, data: undefined });
  messages.push(assistantCall(call), toolMessage(call.id, failure.content));
  return run.state.protocol > PROTOCOL_LIMIT ? 'invalid_decisions' : null;
}

/** Ejecuta la herramienta elegida por el modelo, con presupuesto y detección de ciclos. */
async function act(run, offered, call, messages) {
  const { shared, state } = run;
  const limits = AGENT_LIMITS[run.agent.id];
  const args = parseArguments(call.arguments);
  const inspected = inspectCall(offered, call.name, args);
  if (inspected.failure) return protocolError(run, messages, call, inspected.tool, inspected.failure);
  const { tool } = inspected;

  // Consulta equivalente a una ya resuelta: no se vuelve a ejecutar ni a contar como herramienta.
  const signature = callSignature(tool, inspected.args);
  const previous = state.results.get(signature);
  if (previous) {
    state.repeats += 1;
    recover(state);
    run.steps.push({ kind: 'tool', tool: tool.name, ok: true, code: 'REPEATED_CALL', ms: 0 });
    messages.push(
      assistantCall(call),
      toolMessage(
        call.id,
        JSON.stringify({
          aviso:
            'Ya obtuvo este resultado en esta conversación. Use el resultado anterior y responda, o cambie de tema.',
          codigo: 'REPEATED_CALL',
          resultado_anterior: previous.summary,
        }),
      ),
    );
    if (state.repeats >= REPEAT_LIMIT) state.closing = 'repeated';
    return null;
  }

  if (state.toolCalls >= limits.toolCalls || shared.toolCalls >= shared.maxToolCalls) {
    // Sin más consultas: el siguiente turno es de cierre con lo ya recopilado.
    state.closing = 'tool_limit';
    run.steps.push({ kind: 'tool', tool: tool.name, ok: false, code: 'TOOL_LIMIT', ms: 0 });
    messages.push(
      assistantCall(call),
      toolMessage(
        call.id,
        JSON.stringify({
          error: 'Se alcanzó el límite de consultas',
          codigo: 'TOOL_LIMIT',
          accion: 'Finalice con lo obtenido.',
        }),
      ),
    );
    return null;
  }
  state.toolCalls += 1;
  shared.toolCalls += 1;

  const started = Date.now();
  const result = await executeTool(offered, call.name, args, run);
  // La traza no guarda argumentos de texto ni resultados: solo qué se hizo y cómo terminó.
  run.steps.push({
    kind: 'tool',
    tool: tool.name,
    ok: result.ok,
    ...(result.code && { code: result.code }),
    ms: Date.now() - started,
  });
  if (result.ok) {
    state.actions.push({ tool: tool.name, label: tool.label, agent: run.agent.id });
    state.results.set(signature, { summary: summarize(result.content) });
  }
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
  // El modelo decide si la usa: solo se le informa de que existe (sin su contenido) para que pueda elegir
  // consultar_memoria cuando la consulta continúe o compare algo previo.
  if (domain.some((tool) => tool.name === 'recuperar_analisis_anterior')) {
    let latest = null;
    try {
      latest = await interactions.findLatestResult(run.ctx, 'policy_reader', run.scope.version.versionId);
    } catch {
      latest = null;
    }
    if (latest)
      messages[1].content = userMessage(state.objective, {
        ...run.sections,
        memoria_disponible:
          'Existe un análisis anterior de esta misma versión. Si la consulta continúa o compara, llame a recuperar_analisis_anterior antes de responder; las citas se toman siempre de las páginas.',
      });
  }
  if (domain.some((tool) => tool.name === 'consultar_memoria')) {
    const previous = await memoryPolicies.recall(agent.id, run).catch(() => []);
    if (previous.length > 0)
      messages[1].content = userMessage(state.objective, {
        ...run.sections,
        memoria_disponible: `Existen ${previous.length} episodio(s) previos de este titular sobre este recurso. Si la consulta continúa o compara algo anterior, llame a consultar_memoria antes de responder.`,
      });
  }

  for (;;) {
    const stop = exhausted(shared, productive(state), limits, run.depth);
    if (stop) return { kind: 'limit', stopReason: stop };
    // En la última decisión posible, o tras repeticiones o el tope de consultas, solo se ofrecen
    // las de control: es el turno de SINTETIZAR con lo recopilado (la salida se valida igual).
    const offered = isClosingTurn(run, limits) ? [] : domain;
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
    announce(run, messages, limits);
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
    // Motivos (solo cantidades) por los que se descartaron puntos: sin textos ni citas.
    if (outcome.kind === 'final' && Array.isArray(outcome.output?.points)) {
      try {
        run.steps.push({ kind: 'validation', ...reviewOutput(outcome.output, run.state.evidence.all()).counts });
      } catch {
        run.steps.push({ kind: 'validation', error: true });
      }
    }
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
