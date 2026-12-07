// ÚNICA puerta al proveedor de IA (ADR 0001). fetch nativo, sin SDK.
// Nunca registra prompts, respuestas ni la clave. Nunca sustituye un fallo por una simulación.
const env = require('../../config/env');
const AppError = require('../../shared/errors/AppError');
const { simulate } = require('./llm-simulator');

const ENDPOINT = 'https://api.deepseek.com/chat/completions';
const RETRYABLE = new Set([429, 500, 502, 503, 504]);
const MAX_PROMPT_CHARS = 90_000;
let active = 0;

const unavailable = () => new AppError(503, 'AI_UNAVAILABLE', 'El servicio de IA no está disponible');
const providerError = () => new AppError(502, 'AI_PROVIDER_ERROR', 'El proveedor de IA no respondió correctamente');

const mode = () => ({ disabled: 'disabled', simulated: 'simulated', deepseek: 'live' })[env.LLM_PROVIDER];

async function callProvider({ system, user, maxTokens }) {
  // Presupuesto total único: los reintentos no amplían el tiempo de espera.
  const signal = AbortSignal.timeout(env.LLM_TIMEOUT_MS);
  for (let attempt = 1; ; attempt += 1) {
    let response;
    try {
      response = await fetch(ENDPOINT, {
        method: 'POST',
        redirect: 'error',
        signal,
        headers: { Authorization: `Bearer ${env.DEEPSEEK_API_KEY}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({
          model: env.LLM_MODEL,
          messages: [
            { role: 'system', content: system },
            { role: 'user', content: user },
          ],
          response_format: { type: 'json_object' },
          temperature: 0.1,
          max_tokens: Math.min(maxTokens, env.LLM_MAX_TOKENS),
          stream: false,
        }),
      });
    } catch (error) {
      if (error?.name === 'TimeoutError' || error?.name === 'AbortError')
        throw new AppError(504, 'AI_TIMEOUT', 'El proveedor de IA tardó demasiado en responder');
      throw providerError();
    }
    if (!response.ok) {
      if (attempt === 1 && RETRYABLE.has(response.status)) continue;
      throw providerError();
    }
    try {
      const body = await response.json();
      const choice = body.choices[0];
      if (choice.finish_reason === 'length') throw new Error('truncated');
      return {
        data: JSON.parse(choice.message.content),
        model: String(body.model ?? env.LLM_MODEL).slice(0, 60),
        usage: { input: body.usage?.prompt_tokens ?? null, output: body.usage?.completion_tokens ?? null },
      };
    } catch {
      throw providerError();
    }
  }
}

/**
 * Solicita una salida JSON. `simulationInput` alimenta solo el modo simulado.
 * @returns {{ data: unknown, mode: 'simulated'|'live', model: string, usage: object }}
 */
async function completeJson({ agent, system, user, maxTokens = 1024, simulationInput }) {
  if (env.LLM_PROVIDER === 'disabled') throw unavailable();
  if (system.length + user.length > MAX_PROMPT_CHARS)
    throw new AppError(422, 'AI_INPUT_TOO_LARGE', 'El contenido supera el límite permitido para la IA');
  if (active >= env.AI_MAX_CONCURRENCY)
    throw new AppError(429, 'AI_BUSY', 'Hay demasiadas consultas en curso. Intente de nuevo en un momento');
  active += 1;
  try {
    if (env.LLM_PROVIDER === 'simulated')
      return {
        data: simulate(agent, simulationInput),
        mode: 'simulated',
        model: 'simulador-local',
        usage: { input: null, output: null },
      };
    return { ...(await callProvider({ system, user, maxTokens })), mode: 'live' };
  } finally {
    active -= 1;
  }
}

module.exports = { completeJson, mode };
