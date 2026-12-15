// Medidor de consumo de UNA ejecución completa, delegaciones y reintentos incluidos (ADR 0032).
// Cada intento hacia el proveedor se admite ANTES de salir sumando su peor caso, y al cerrar se
// sustituye por lo real. Sin métricas legibles queda el peor caso (tratamiento conservador).
// El presupuesto global y su reconciliación atómica siguen en budget.service (ADR 0024).
const env = require('../../../config/env');
const { estimateNano } = require('../../../config/ai-pricing');

// Por debajo de esto una respuesta quedaría truncada: no merece gastar la llamada.
const MIN_OUTPUT_TOKENS = 256;

const RUN_LIMITS = Object.freeze({
  providerCalls: env.AI_MAX_RUN_CALLS,
  inputTokens: env.AI_MAX_INPUT_TOKENS * 2,
  outputTokens: 24_576,
  costNano: 100_000_000n, // 0,10 USD
});

const limitError = (limit) =>
  Object.assign(new Error(`Límite de la ejecución: ${limit}`), { code: 'RUN_LIMIT', limit });
const isCount = (value) => Number.isSafeInteger(value) && value >= 0;

function createMeter(overrides = {}) {
  const max = { ...RUN_LIMITS, ...overrides };
  const used = { providerCalls: 0, retries: 0, inputTokens: 0, outputTokens: 0, reservedNano: 0n, chargedNano: 0n };

  /**
   * Admite un intento. `model` null = simulado (sin costo). Devuelve el tope de salida recortado
   * al remanente y las dos formas de cerrar. Lanza RUN_LIMIT si no cabe.
   */
  function admit({ model = null, inputBound, maxTokens, retry = false }) {
    if (used.providerCalls >= max.providerCalls) throw limitError('calls');
    if (used.inputTokens + inputBound > max.inputTokens) throw limitError('input');
    const output = Math.min(maxTokens, env.LLM_MAX_TOKENS, max.outputTokens - used.outputTokens);
    if (output < Math.min(MIN_OUTPUT_TOKENS, maxTokens)) throw limitError('output');
    const amountNano = model ? estimateNano(model, { inputTokens: inputBound, maxTokens: output }) : 0n;
    if (used.chargedNano + amountNano > max.costNano) throw limitError('cost');

    used.providerCalls += 1;
    used.retries += retry ? 1 : 0;
    used.inputTokens += inputBound;
    used.outputTokens += output;
    used.reservedNano += amountNano;
    used.chargedNano += amountNano;
    let open = true;
    const close = (input, spent, chargedNano) => {
      if (!open) return;
      open = false;
      used.inputTokens += input - inputBound;
      used.outputTokens += spent - output;
      used.chargedNano += chargedNano - amountNano;
    };
    return {
      maxTokens: output,
      amountNano,
      /** El intento no llegó a salir: no cuenta como llamada ni consume. */
      cancel() {
        if (!open) return;
        used.providerCalls -= 1;
        used.retries -= retry ? 1 : 0;
        used.reservedNano -= amountNano;
        close(0, 0, 0n);
      },
      /** `status` y `chargedNano` son los de la reconciliación del presupuesto. */
      close({ status, usage, chargedNano = amountNano } = {}) {
        if (status === 'released') return close(0, 0, 0n);
        const known = status !== 'uncertain';
        const input = known && isCount(usage?.prompt_tokens) ? usage.prompt_tokens : inputBound;
        const spent = known && isCount(usage?.completion_tokens) ? usage.completion_tokens : output;
        return close(input, spent, chargedNano);
      },
    };
  }

  const snapshot = () => ({
    providerCalls: used.providerCalls,
    retries: used.retries,
    inputTokens: used.inputTokens,
    outputTokens: used.outputTokens,
    reservedNano: used.reservedNano.toString(),
    chargedNano: used.chargedNano.toString(),
  });

  return { admit, snapshot };
}

module.exports = { MIN_OUTPUT_TOKENS, RUN_LIMITS, createMeter };
