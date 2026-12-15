// Contrato de decisiones (ADR 0032). Cada turno del modelo es UNA llamada a función: una
// herramienta de dominio o una de las tres decisiones de control. Nada fuera de eso se ejecuta.
const { z } = require('zod');

const CONTROL = Object.freeze({
  FINAL: 'finalizar_respuesta',
  CLARIFY: 'pedir_aclaracion',
  ABSTAIN: 'abstenerse',
});

const clarifySchema = z.strictObject({ pregunta: z.string().trim().min(5).max(300) });
const abstainSchema = z.strictObject({ motivo: z.string().trim().min(5).max(300) });

/** Convierte un esquema Zod al formato `tools` del proveedor. */
function toFunction(name, description, schema) {
  const parameters = z.toJSONSchema(schema, { io: 'input' });
  delete parameters.$schema;
  return { type: 'function', function: { name, description, parameters } };
}

const controlTools = (finalSchema, finalDescription) => [
  toFunction(CONTROL.FINAL, finalDescription, finalSchema),
  toFunction(
    CONTROL.CLARIFY,
    'Pide UN dato que falta y que solo el titular puede aportar. No la uses si una herramienta puede obtenerlo.',
    clarifySchema,
  ),
  toFunction(CONTROL.ABSTAIN, 'Termina sin responder cuando la evidencia consultada no alcanza.', abstainSchema),
];

/** Argumentos del proveedor: texto JSON. Devuelve undefined si no es un objeto. */
function parseArguments(raw) {
  try {
    const value = JSON.parse(raw || '{}');
    return value && typeof value === 'object' && !Array.isArray(value) ? value : undefined;
  } catch {
    return undefined;
  }
}

const describeIssues = (error) =>
  error.issues
    .slice(0, 5)
    .map((issue) => `${issue.path.join('.') || 'entrada'}: ${issue.message}`)
    .join('; ');

module.exports = { CONTROL, abstainSchema, clarifySchema, controlTools, describeIssues, parseArguments, toFunction };
