// ÚNICA puerta al proveedor de IA (ADR 0001). fetch nativo, sin SDK.
// Nunca registra prompts, respuestas ni la clave. Nunca sustituye un fallo por una simulación.
// Cada intento reserva presupuesto antes de salir y lo reconcilia después (ADR 0024).
const { randomUUID } = require('node:crypto');
const env = require('../../config/env');
const AppError = require('../../shared/errors/AppError');
const budget = require('./budget.service');
const { estimateNano, inputTokenBound } = require('../../config/ai-pricing');
const { AGENT_PROFILES } = require('./prompts');
const { simulate } = require('./llm-simulator');
const integrations = require('../platform-administration/integration-log.service');

const ENDPOINT = 'https://api.deepseek.com/chat/completions';
const RETRYABLE = new Set([429, 500, 502, 503, 504]);
// Rechazos previos a la generación: se asume que el proveedor no los factura.
const NOT_BILLED = new Set([400, 401, 402, 422, 429]);
const MIN_RETRY_MS = 5_000;
let active = 0;

const unavailable = () => new AppError(503, 'AI_UNAVAILABLE', 'El servicio de IA no está disponible');
const providerError = () => new AppError(502, 'AI_PROVIDER_ERROR', 'El proveedor de IA no respondió correctamente');
const invalidResponse = () => new AppError(502, 'AI_INVALID_RESPONSE', 'La respuesta de la IA no fue válida');
const truncated = () => new AppError(502, 'AI_TRUNCATED', 'La respuesta de la IA quedó incompleta');
const timeout = () => new AppError(504, 'AI_TIMEOUT', 'El proveedor de IA tardó demasiado en responder');
const isAbort = (error) => error?.name === 'TimeoutError' || error?.name === 'AbortError';

const mode = () => ({ disabled: 'disabled', simulated: 'simulated', deepseek: 'live' })[env.LLM_PROVIDER];

/** Proveedor y modelo efectivos, para que la interfaz los identifique sin ambigüedad. */
const describeProvider = () => ({
  mode: mode(),
  provider: { disabled: null, simulated: 'simulator', deepseek: 'deepseek' }[env.LLM_PROVIDER],
  model: env.LLM_PROVIDER === 'deepseek' ? env.LLM_MODEL : null,
});

/** Interpreta una respuesta 2xx. Devuelve los datos o el motivo por el que no sirve. */
function readChoice(body, schema) {
  const choice = body?.choices?.[0];
  if (choice?.finish_reason === 'length') return { outcome: 'truncated', error: truncated(), retry: true };
  if (choice?.finish_reason !== 'stop') return { outcome: 'bad_finish', error: providerError(), retry: false };
  const content = choice.message?.content;
  if (typeof content !== 'string' || !content.trim()) return { outcome: 'empty', error: providerError(), retry: true };
  let data;
  try {
    data = JSON.parse(content);
  } catch {
    return { outcome: 'bad_json', error: providerError(), retry: true };
  }
  if (!schema) return { outcome: 'ok', data };
  const parsed = schema.safeParse(data);
  if (!parsed.success) return { outcome: 'bad_schema', error: invalidResponse(), retry: true };
  return { outcome: 'ok', data: parsed.data };
}

/** Un intento HTTP. Siempre indica cómo debe liquidarse la reserva. */
async function send(request, signal, schema) {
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
    ...readChoice(body, schema),
  };
}

const addUsage = (total, usage) => {
  const add = (sum, value) => (Number.isSafeInteger(value) ? (sum ?? 0) + value : sum);
  return { input: add(total.input, usage?.prompt_tokens), output: add(total.output, usage?.completion_tokens) };
};

/** Como máximo un reintento, dentro del mismo tiempo total; cada intento paga su reserva. */
async function callProvider({ agent, system, user, maxTokens, schema, inputTokens, beforeCall }) {
  const deadline = Date.now() + env.LLM_TIMEOUT_MS;
  const signal = AbortSignal.timeout(env.LLM_TIMEOUT_MS);
  const thinking = !env.AI_THINKING_DISABLED_AGENTS.includes(agent);
  const operationId = randomUUID();
  let limit = Math.min(maxTokens, env.LLM_MAX_TOKENS);
  let usage = { input: null, output: null };
  let previous;

  for (let attempt = 1; attempt <= 2; attempt += 1) {
    let reservation;
    try {
      reservation = await budget.reserve({
        operationId,
        attempt,
        agent,
        model: env.LLM_MODEL,
        thinking,
        amountNano: estimateNano(env.LLM_MODEL, { inputTokens, maxTokens: limit }),
      });
    } catch (error) {
      // Sin presupuesto para el reintento se informa la causa original, no la falta de saldo.
      if (previous) break;
      throw error;
    }
    if (attempt === 1 && beforeCall) {
      try {
        await beforeCall();
      } catch (error) {
        await budget.settle(reservation, { status: 'released', outcome: 'not_sent' });
        throw error;
      }
    }
    const result = await send(
      {
        model: env.LLM_MODEL,
        messages: [
          { role: 'system', content: system },
          { role: 'user', content: user },
        ],
        response_format: { type: 'json_object' },
        // El razonamiento está activo por defecto en el proveedor y anula temperature.
        ...(!thinking && { thinking: { type: 'disabled' }, temperature: 0.1 }),
        max_tokens: limit,
        stream: false,
      },
      signal,
      schema,
    );
    // Si la liquidación falla, la reserva queda cobrada: nunca se subestima el gasto.
    await budget.settle(reservation, result).catch(() => {});
    usage = addUsage(usage, result.usage);
    if (result.outcome === 'ok') return { data: result.data, model: result.model, usage };
    previous = result;
    if (!result.retry || deadline - Date.now() < MIN_RETRY_MS) break;
    if (result.outcome === 'truncated') {
      // Sin margen para ampliar, repetir la misma petición solo duplicaría el gasto.
      if (limit >= env.LLM_MAX_TOKENS) break;
      limit = Math.min(limit * 2, env.LLM_MAX_TOKENS);
    }
  }
  throw Object.assign(previous.error, {
    usage,
    model: previous.model ?? env.LLM_MODEL,
    providerOutcome: previous.outcome,
  });
}

/**
 * Solicita una salida JSON conforme a `schema`. `simulationInput` alimenta solo el modo simulado.
 * @returns {{ data: unknown, mode: 'simulated'|'live', model: string, usage: object }}
 */
async function generate({ agent, system, user, maxTokens, schema, simulationInput, beforeCall }) {
  if (env.LLM_PROVIDER === 'disabled') throw unavailable();
  const inputTokens = inputTokenBound(system, user);
  if (inputTokens > env.AI_MAX_INPUT_TOKENS)
    throw new AppError(422, 'AI_INPUT_TOO_LARGE', 'El contenido supera el límite permitido para la IA');
  if (active >= env.AI_MAX_CONCURRENCY)
    throw new AppError(429, 'AI_BUSY', 'Hay demasiadas consultas en curso. Intente de nuevo en un momento');
  active += 1;
  try {
    if (env.LLM_PROVIDER === 'simulated') {
      await beforeCall?.();
      const data = simulate(agent, simulationInput);
      const parsed = schema ? schema.safeParse(data) : { success: true, data };
      if (!parsed.success) throw Object.assign(invalidResponse(), { providerOutcome: 'bad_schema' });
      return { data: parsed.data, mode: 'simulated', model: 'simulador-local', usage: { input: null, output: null } };
    }
    const reply = await callProvider({
      agent,
      system,
      user,
      maxTokens: maxTokens ?? AGENT_PROFILES[agent].maxTokens,
      schema,
      inputTokens,
      beforeCall,
    });
    return { ...reply, mode: 'live' };
  } finally {
    active -= 1;
  }
}

/**
 * RF-26: cada solicitud deja un resultado saneado. Sin salida hacia el proveedor (apagado, sin
 * presupuesto, límites o requisito previo) queda como «blocked», no como fallo del proveedor.
 */
async function completeJson(request) {
  const log = (outcome, errorCode) =>
    integrations.record({
      service: 'deepseek',
      operation: request.agent,
      mode: env.LLM_PROVIDER === 'deepseek' ? 'live' : env.LLM_PROVIDER,
      outcome,
      errorCode,
    });
  try {
    const reply = await generate(request);
    await log('success');
    return reply;
  } catch (error) {
    await log(error.providerOutcome ? 'failure' : 'blocked', error.providerOutcome ?? error.code);
    throw error;
  }
}

module.exports = { completeJson, describeProvider, mode };
