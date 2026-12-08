// Registro central de herramientas tipadas. La lista de acceso vive en cada herramienta; la
// identidad y el recurso salen SIEMPRE del alcance de la sesión, nunca de los argumentos.
const AppError = require('../../../shared/errors/AppError');
const { describeIssues, toFunction } = require('./contracts');
const { neutralize } = require('../text-safety');

const DEFAULT_TIMEOUT_MS = 5_000;
const DEFAULT_MAX_CHARS = 6_000;
const registry = new Map();

/**
 * @param {object} tool
 *  name, description, input (Zod estricto), output (Zod), agents (ids autorizados),
 *  run(args, run) → objeto, label (texto verificable para la interfaz), timeoutMs, maxChars,
 *  available(run) → boolean (reglas de acceso según el alcance), delegates (usa el presupuesto).
 */
function defineTool(tool) {
  if (registry.has(tool.name)) throw new Error(`Herramienta duplicada: ${tool.name}`);
  registry.set(
    tool.name,
    Object.freeze({ timeoutMs: DEFAULT_TIMEOUT_MS, maxChars: DEFAULT_MAX_CHARS, available: () => true, ...tool }),
  );
}

const getTool = (name) => registry.get(name);
const listTools = () => [...registry.values()];

/** Herramientas ofrecidas a un agente en esta ejecución: lista de acceso + alcance. */
const toolsFor = (agentId, names, run) =>
  names.map((name) => registry.get(name)).filter((tool) => tool?.agents.includes(agentId) && tool.available(run));

const describeTools = (tools) => tools.map((tool) => toFunction(tool.name, tool.description, tool.input));

function withTimeout(promise, ms) {
  let timer;
  const limit = new Promise((_, reject) => {
    timer = setTimeout(() => reject(Object.assign(new Error('timeout'), { code: 'TOOL_TIMEOUT' })), ms);
  });
  return Promise.race([promise, limit]).finally(() => clearTimeout(timer));
}

const failure = (code, message) => ({ ok: false, code, content: JSON.stringify({ error: message }) });

// Fallos que detienen la ejecución completa en lugar de volver al modelo como observación.
const fatal = (error) => error instanceof AppError && (error.code.startsWith('AI_') || error.status === 401);

/**
 * Valida y ejecuta una llamada. Nunca lanza por errores corregibles: devuelve una observación.
 * Los mensajes internos no se devuelven al modelo.
 */
async function executeTool(offered, name, args, run) {
  const tool = offered.find((item) => item.name === name);
  if (!tool)
    return failure(
      'UNKNOWN_TOOL',
      `La herramienta no existe o no está autorizada. Disponibles: ${offered.map((t) => t.name).join(', ')}`,
    );
  if (args === undefined) return failure('INVALID_ARGUMENTS', 'Los argumentos no son un objeto JSON');
  const parsed = tool.input.safeParse(args);
  if (!parsed.success) return failure('INVALID_ARGUMENTS', `Argumentos inválidos: ${describeIssues(parsed.error)}`);
  // Segunda comprobación de acceso, en el momento de ejecutar.
  if (!tool.agents.includes(run.agent.id) || !tool.available(run))
    return failure('NOT_AUTHORIZED', 'La herramienta no está autorizada en este contexto');
  try {
    // Una delegación se limita con el plazo total de la ejecución, no con uno propio.
    const timeoutMs = tool.delegates ? Math.max(run.shared.deadline - Date.now(), 1) : tool.timeoutMs;
    const result = await withTimeout(Promise.resolve(tool.run(parsed.data, run)), timeoutMs);
    const checked = tool.output.safeParse(result);
    if (!checked.success) return failure('INVALID_OUTPUT', 'La herramienta devolvió un resultado no válido');
    const content = neutralize(JSON.stringify(checked.data));
    if (content.length > tool.maxChars)
      return failure('OUTPUT_TOO_LARGE', 'El resultado es demasiado grande; haga una consulta más concreta');
    return { ok: true, content, data: checked.data };
  } catch (error) {
    if (fatal(error)) throw error;
    if (error.code === 'TOOL_TIMEOUT') return failure('TOOL_TIMEOUT', 'La herramienta tardó demasiado');
    if (error instanceof AppError && error.status === 404) return failure('NOT_FOUND', 'Recurso no encontrado');
    return failure('TOOL_ERROR', 'La herramienta no pudo completarse');
  }
}

module.exports = { defineTool, describeTools, executeTool, getTool, listTools, toolsFor };
