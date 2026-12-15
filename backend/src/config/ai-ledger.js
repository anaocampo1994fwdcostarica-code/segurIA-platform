// Libros de gasto de IA en archivo (ADR 0035): AI_EXTERNAL_LEDGER_FILE y AI_SHARED_LEDGER_FILE.
// Funciones puras: deciden qué archivo usar (o ninguno) a partir del valor configurado.
//
// Regla: un valor explícito manda. Vacío o `off` (sin distinguir mayúsculas) apaga el libro. Sin
// valor, en APP_ENV=demo el libro queda APAGADO: la demo se ejecuta en un servidor sin el archivo
// local ni la línea base que crea `npm run ai:ledger -- init`, y un libro ausente falla cerrado
// (bloquea toda la IA con «presupuesto agotado» sin haber gastado nada). Render, además, no inyecta
// las variables con valor vacío, de modo que «vacío» no basta para apagarlo allí. El tope que
// sigue vigente en la demo es AI_BUDGET_USD, llevado en la tabla ai_budget de la base.
// Fuera de la demo se conserva el comportamiento anterior: con DeepSeek real y fuera de pruebas
// se usa el archivo por omisión.
const OFF_VALUES = new Set(['', 'off']);

/**
 * @param {string | undefined} value valor configurado (undefined si la variable no existe)
 * @param {{ appEnv: string, nodeEnv: string, llmProvider: string }} context
 * @param {() => string} defaultFile ruta por omisión (se evalúa solo si hace falta)
 * @returns {string} ruta del libro, o '' si está apagado
 */
function resolveLedgerFile(value, { appEnv, nodeEnv, llmProvider }, defaultFile) {
  if (value !== undefined) {
    const trimmed = value.trim();
    return OFF_VALUES.has(trimmed.toLowerCase()) ? '' : trimmed;
  }
  if (appEnv === 'demo') return '';
  return llmProvider === 'deepseek' && nodeEnv !== 'test' ? defaultFile() : '';
}

module.exports = { resolveLedgerFile };
