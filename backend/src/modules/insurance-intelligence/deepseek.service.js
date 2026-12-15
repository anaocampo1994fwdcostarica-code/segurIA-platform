// ÚNICA puerta al proveedor de IA (ADR 0001). fetch nativo, sin SDK.
// Nunca registra prompts, respuestas ni la clave. Nunca sustituye un fallo por una simulación.
// Cada intento reserva presupuesto antes de salir y lo reconcilia después (ADR 0024).
const { randomUUID } = require('node:crypto');
const env = require('../../config/env');
const AppError = require('../../shared/errors/AppError');
const budget = require('./budget.service');
const { inputTokenBound } = require('../../config/ai-pricing');
const { createMeter } = require('./agents/meter');
const { AGENT_PROFILES } = require('./prompts');
const simulator = require('./llm-simulator');
const integrations = require('../platform-administration/integration-log.service');

const ENDPOINT = 'https://api.deepseek.com/chat/completions';
const RETRYABLE = new Set([429, 500, 502, 503, 504]);
// Rechazos previos a la generación: se asume que el proveedor no los factura.
const NOT_BILLED = new Set([400, 401, 402, 422, 429]);
// `required` solo es válido con el razonamiento desactivado (siempre lo está); `auto` deja al
// modelo responder en texto, que el motor trata como respuesta sin llamada.
const TOOL_CHOICES = new Set(['required', 'auto']);
const MIN_RETRY_MS = 5_000;
const MIN_CALL_MS = 1_000;
let active = 0;

const unavailable = () => new AppError(503, 'AI_UNAVAILABLE', 'El servicio de IA no está disponible');
const providerError = () => new AppError(502, 'AI_PROVIDER_ERROR', 'El proveedor de IA no respondió correctamente');
const truncated = () => new AppError(502, 'AI_TRUNCATED', 'La respuesta de la IA quedó incompleta');
const timeout = () => new AppError(504, 'AI_TIMEOUT', 'El proveedor de IA tardó demasiado en responder');
const isAbort = (error) => error?.name === 'TimeoutError' || error?.name === 'AbortError';

const mode = () => ({ disabled: 'disabled', simulated: 'simulated', deepseek: 'live' })[env.LLM_PROVIDER];

/**
 * ADR 0035: ¿puede salir una llamada al proveedor REAL? `initiator` es 'person' solo cuando la
 * solicitud la hizo una persona; arranque, reconciliación, reintentos y recuperados no lo llevan.
 * El simulador no consume y no necesita autorización. Un rechazo nunca cae al simulador.
 */
const isAuthorized = (initiator) =>
  env.LLM_PROVIDER !== 'deepseek' ||
  env.AI_REAL_EXECUTION === 'automatic' ||
  (env.AI_REAL_EXECUTION === 'manual' && initiator === 'person');

const notAuthorized = () =>
  new AppError(403, 'AI_REAL_NOT_AUTHORIZED', 'El procesamiento con IA real no está autorizado');

/** Proveedor y modelo efectivos, para que la interfaz los identifique sin ambigüedad. */
const describeProvider = () => ({
  mode: mode(),
  provider: { disabled: null, simulated: 'simulator', deepseek: 'deepseek' }[env.LLM_PROVIDER],
  model: env.LLM_PROVIDER === 'deepseek' ? env.LLM_MODEL : null,
  realExecution: env.AI_REAL_EXECUTION,
});

/** Interpreta una decisión de agente (tool calling nativo, ADR 0032). */
function readDecision(body) {
  const choice = body?.choices?.[0];
  if (choice?.finish_reason === 'length') return { outcome: 'truncated', error: truncated(), retry: true };
  if (!['tool_calls', 'stop'].includes(choice?.finish_reason))
    return { outcome: 'bad_finish', error: providerError(), retry: false };
  const raw = Array.isArray(choice.message?.tool_calls) ? choice.message.tool_calls : [];
  const calls = raw
    .filter((call) => typeof call?.id === 'string' && typeof call.function?.name === 'string')
    .map((call) => ({
      id: call.id.slice(0, 80),
      name: call.function.name.slice(0, 64),
      arguments: String(call.function.arguments ?? '').slice(0, 20_000),
    }));
  // Sin llamada no se reintenta aquí: el motor lo devuelve al modelo dentro de sus límites.
  return { outcome: 'ok', data: calls };
}

/** Un intento HTTP. Siempre indica cómo debe liquidarse la reserva. */
async function send(request, signal) {
  let response;
  try {
    response = await fetch(ENDPOINT, {
      method: 'POST',
      redirect: 'error',
      signal,
      headers: { Authorization: `Bearer ${env.DEEPSEEK_API_KEY}`, 'Content-Type': 'application/json' },
      body: JSON.stringify(request),
    });
  } catch (error) {
    const aborted = isAbort(error);
    return {
      status: 'uncertain',
      outcome: aborted ? 'timeout' : 'network',
      error: aborted ? timeout() : providerError(),
    };
  }
  if (!response.ok)
    return {
      status: NOT_BILLED.has(response.status) ? 'released' : 'uncertain',
      outcome: `http_${response.status}`,
      error: providerError(),
      retry: RETRYABLE.has(response.status),
    };
  let body;
  try {
    body = await response.json();
  } catch (error) {
    return { status: 'uncertain', outcome: 'unreadable', error: isAbort(error) ? timeout() : providerError() };
  }
  return {
    status: 'settled',
    usage: body?.usage,
    model: String(body?.model ?? env.LLM_MODEL).slice(0, 60),
    ...readDecision(body),
  };
}

const addUsage = (total, usage) => {
  const add = (sum, value) => (Number.isSafeInteger(value) ? (sum ?? 0) + value : sum);
  return { input: add(total.input, usage?.prompt_tokens), output: add(total.output, usage?.completion_tokens) };
};

/** Como máximo un reintento (AI_MAX_ATTEMPTS), dentro del mismo tiempo total; cada intento paga su reserva. */
async function callProvider({ agent, payload, maxTokens, inputTokens, beforeCall, timeLimitMs, meter }) {
  const duration = Math.max(1, Math.min(env.LLM_TIMEOUT_MS, timeLimitMs));
  const deadline = Date.now() + duration;
  const signal = AbortSignal.timeout(duration);
  const operationId = randomUUID();
  let limit = maxTokens;
  let usage = { input: null, output: null };
  let previous;

  for (let attempt = 1; attempt <= env.AI_MAX_ATTEMPTS; attempt += 1) {
    let ticket;
    let reservation;
    try {
      // Primero los límites de la ejecución, después la reserva del presupuesto global.
      ticket = meter.admit({ model: env.LLM_MODEL, inputBound: inputTokens, maxTokens: limit, retry: attempt > 1 });
      // Repetir una respuesta truncada sin poder ampliarla solo duplicaría el gasto.
      if (previous?.outcome === 'truncated' && ticket.maxTokens <= previous.maxTokens) {
        ticket.cancel();
        break;
      }
      reservation = await budget.reserve({
        operationId,
        attempt,
        agent,
        model: env.LLM_MODEL,
        thinking: false,
        amountNano: ticket.amountNano,
      });
    } catch (error) {
      ticket?.cancel();
      // Sin margen para el reintento se informa la causa original.
      if (previous) break;
      throw error;
    }
    if (attempt === 1 && beforeCall) {
      try {
        await beforeCall();
      } catch (error) {
        ticket.cancel();
        await budget.settle(reservation, { status: 'released', outcome: 'not_sent' });
        throw error;
      }
    }
    const result = await send(
      {
        model: env.LLM_MODEL,
        ...payload,
        // El razonamiento está activo por defecto en el proveedor y anula temperature.
        thinking: { type: 'disabled' },
        temperature: 0.1,
        max_tokens: ticket.maxTokens,
        stream: false,
      },
      signal,
    );
    // Si la liquidación falla, la reserva queda cobrada: nunca se subestima el gasto.
    const settled = await budget.settle(reservation, result).catch(() => ({ status: 'uncertain' }));
    ticket.close({ status: settled?.status ?? result.status, usage: result.usage, chargedNano: settled?.chargedNano });
    usage = addUsage(usage, result.usage);
    if (result.outcome === 'ok') return { data: result.data, model: result.model, usage };
    previous = { ...result, maxTokens: ticket.maxTokens };
    if (!result.retry || deadline - Date.now() < MIN_RETRY_MS) break;
    if (result.outcome === 'truncated') limit = ticket.maxTokens * 2;
  }
  throw Object.assign(previous.error, {
    usage,
    model: previous.model ?? env.LLM_MODEL,
    providerOutcome: previous.outcome,
  });
}

/**
 * Una decisión del modelo con herramientas. El razonamiento se desactiva siempre: con él, el
 * proveedor exige reenviar `reasoning_content`, que SegurIA no solicita, guarda ni reenvía.
 * `meter` es el consumo compartido de la ejecución completa.
 */
async function generateDecision({
  agent,
  messages,
  tools,
  maxTokens,
  beforeCall,
  deadline,
  simulation,
  toolChoice = 'required',
  meter = createMeter(),
  initiator,
}) {
  if (env.LLM_PROVIDER === 'disabled') throw unavailable();
  // Único punto de salida hacia el proveedor: sin autorización no se reserva ni se envía nada.
  if (!isAuthorized(initiator)) throw notAuthorized();
  const inputTokens = inputTokenBound(JSON.stringify(messages), JSON.stringify(tools));
  if (inputTokens > env.AI_MAX_INPUT_TOKENS)
    throw new AppError(422, 'AI_INPUT_TOO_LARGE', 'El contenido supera el límite permitido para la IA');
  if (active >= env.AI_MAX_CONCURRENCY)
    throw new AppError(429, 'AI_BUSY', 'Hay demasiadas consultas en curso. Intente de nuevo en un momento');
  const limit = maxTokens ?? AGENT_PROFILES[agent].maxTokens;
  active += 1;
  try {
    if (env.LLM_PROVIDER === 'simulated') {
      const ticket = meter.admit({ inputBound: inputTokens, maxTokens: limit });
      try {
        await beforeCall?.();
      } catch (error) {
        ticket.cancel();
        throw error;
      }
      const calls = simulator.decide(agent, { ...simulation, tools, messages });
      // El simulador no informa tokens: se contabiliza la cota de entrada y ninguna salida.
      ticket.close({ status: 'settled', usage: { prompt_tokens: inputTokens, completion_tokens: 0 } });
      return { calls, mode: 'simulated', model: 'simulador-local', usage: { input: null, output: null } };
    }
    // Con menos de un segundo la llamada se cortaría y se cobraría como incierta: no se envía.
    if (deadline && deadline - Date.now() < MIN_CALL_MS)
      throw Object.assign(new Error('Sin tiempo para otra llamada'), { code: 'RUN_LIMIT', limit: 'time' });
    const reply = await callProvider({
      agent,
      payload: { messages, tools, tool_choice: TOOL_CHOICES.has(toolChoice) ? toolChoice : 'required' },
      maxTokens: limit,
      inputTokens,
      beforeCall,
      timeLimitMs: deadline ? deadline - Date.now() : env.LLM_TIMEOUT_MS,
      meter,
    });
    return { calls: reply.data, model: reply.model, usage: reply.usage, mode: 'live' };
  } finally {
    active -= 1;
  }
}

/**
 * RF-26: cada solicitud deja un resultado saneado. Sin salida hacia el proveedor (apagado, sin
 * presupuesto, límites o requisito previo) queda como «blocked», no como fallo del proveedor.
 */
async function logged(request, run) {
  const log = (outcome, errorCode) =>
    integrations.record({
      service: 'deepseek',
      operation: request.agent,
      mode: env.LLM_PROVIDER === 'deepseek' ? 'live' : env.LLM_PROVIDER,
      outcome,
      errorCode,
    });
  try {
    const reply = await run(request);
    await log('success');
    return reply;
  } catch (error) {
    await log(error.providerOutcome ? 'failure' : 'blocked', error.providerOutcome ?? error.code);
    throw error;
  }
}

const decide = (request) => logged(request, generateDecision);

module.exports = { decide, describeProvider, isAuthorized, mode };
