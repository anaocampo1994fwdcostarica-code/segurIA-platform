// Registro central de herramientas tipadas. La lista de acceso vive en cada herramienta; la
// identidad y el recurso salen SIEMPRE del alcance de la sesión, nunca de los argumentos.
const AppError = require('../../../shared/errors/AppError');
const { CONTROL, describeIssues, toFunction } = require('./contracts');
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

const failure = (code, message, extra = {}) => ({
  ok: false,
  code,
  content: JSON.stringify({ error: message, codigo: code, ...extra }),
});
const CONTROL_NAMES = Object.values(CONTROL);

/**
 * Error de protocolo ESTRUCTURADO: dice qué falló, qué funciones son válidas en este turno y
 * qué hacer. Sin detalles internos.
 */
function unknownTool(offered, name) {
  const valid = [...offered.map((tool) => tool.name), ...CONTROL_NAMES];
  return failure(
    'UNKNOWN_TOOL',
    `La herramienta ${JSON.stringify(neutralize(String(name).slice(0, 40)))} no existe o no está autorizada en este turno. Disponibles: ${valid.join(', ')}`,
    {
      herramientas_validas: valid,
      accion: offered.length
        ? 'Llame a una función de la lista, tal como está escrita.'
        : 'Ya no hay herramientas de consulta: finalice con lo obtenido o abstenga.',
    },
  );
}

const parameterNames = (tool) => Object.keys(tool.input.shape ?? {});

/**
 * Comprueba una llamada ANTES de ejecutarla: existencia, JSON y esquema. Devuelve el error
 * estructurado o la herramienta con sus argumentos ya validados.
 */
function inspectCall(offered, name, args) {
  const tool = offered.find((item) => item.name === name);
  if (!tool) return { failure: unknownTool(offered, name) };
  if (args === undefined)
    return {
      tool,
      failure: failure('INVALID_ARGUMENTS', 'Los argumentos no son un objeto JSON válido', {
        parametros: parameterNames(tool),
        accion: 'Reenvíe la llamada con un objeto JSON bien formado.',
      }),
    };
  const parsed = tool.input.safeParse(args);
  if (!parsed.success)
    return {
      tool,
      failure: failure('INVALID_ARGUMENTS', `Argumentos inválidos: ${describeIssues(parsed.error)}`, {
        parametros: parameterNames(tool),
      }),
    };
  return { tool, args: parsed.data };
}

// Fallos que detienen la ejecución completa en lugar de volver al modelo como observación.
const fatal = (error) => error instanceof AppError && (error.code.startsWith('AI_') || error.status === 401);

/**
 * Valida y ejecuta una llamada. Nunca lanza por errores corregibles: devuelve una observación.
 * Los mensajes internos no se devuelven al modelo.
 */
async function executeTool(offered, name, args, run) {
  const inspected = inspectCall(offered, name, args);
  if (inspected.failure) return inspected.failure;
  const { tool, args: valid } = inspected;
  // Segunda comprobación de acceso, en el momento de ejecutar.
  if (!tool.agents.includes(run.agent.id) || !tool.available(run))
    return failure('NOT_AUTHORIZED', 'La herramienta no está autorizada en este contexto');
  try {
    // Una delegación se limita con el plazo total de la ejecución, no con uno propio.
    const timeoutMs = tool.delegates ? Math.max(run.shared.deadline - Date.now(), 1) : tool.timeoutMs;
    const result = await withTimeout(Promise.resolve(tool.run(valid, run)), timeoutMs);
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

module.exports = { defineTool, describeTools, executeTool, getTool, inspectCall, listTools, toolsFor };
