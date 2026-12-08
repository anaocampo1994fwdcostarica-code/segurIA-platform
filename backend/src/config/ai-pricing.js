// Precios conocidos del proveedor en nano-USD por token (1 USD = 1 000 000 000 nano-USD).
// Siempre se cobra la tarifa PICO: la estimación nunca queda por debajo en hora valle.
// Fuente: api-docs.deepseek.com/quick_start/pricing, consultada el 2026-12-07.
const PRICES = Object.freeze({
  'deepseek-flash': Object.freeze({ input: 300n, cached: 6n, output: 1200n }),
});

// Margen por los tokens de formato que el proveedor añade a los mensajes.
const OVERHEAD_TOKENS = 256;

/** Cota alta de tokens de entrada: un byte UTF-8 nunca produce más de un token. */
const inputTokenBound = (...texts) =>
  texts.reduce((sum, text) => sum + Buffer.byteLength(text, 'utf8'), OVERHEAD_TOKENS);

/** Costo máximo posible de un intento, antes de llamar al proveedor. */
const estimateNano = (model, { inputTokens, maxTokens }) =>
  BigInt(inputTokens) * PRICES[model].input + BigInt(maxTokens) * PRICES[model].output;

const isCount = (value) => Number.isSafeInteger(value) && value >= 0;

/** Costo según el consumo informado; null si no es legible (se trata como incierto). */
function costNano(model, usage) {
  const input = usage?.prompt_tokens;
  const output = usage?.completion_tokens;
  if (!isCount(input) || !isCount(output)) return null;
  const reported = usage.prompt_cache_hit_tokens;
  const cached = isCount(reported) && reported <= input ? reported : 0;
  const price = PRICES[model];
  return BigInt(cached) * price.cached + BigInt(input - cached) * price.input + BigInt(output) * price.output;
}

/** "0.10" → 100000000n sin pasar por coma flotante. */
function usdToNano(value) {
  const [whole, fraction = ''] = value.split('.');
  return BigInt(whole) * 1_000_000_000n + BigInt(fraction.padEnd(9, '0'));
}

module.exports = { PRICES, costNano, estimateNano, inputTokenBound, usdToNano };
