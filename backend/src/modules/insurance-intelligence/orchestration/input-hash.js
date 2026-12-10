// Huellas canónicas de entrada (ADR 0034 §6). SHA-256 sobre JSON canónico; el material son
// identificadores, estados y agregados, nunca texto que el titular escribió.
const crypto = require('node:crypto');

const sha256 = (value) => crypto.createHash('sha256').update(value).digest('hex');

/** JSON con claves ordenadas: el mismo contenido produce siempre la misma cadena. */
function canonicalJson(value) {
  if (value === undefined) return 'null';
  if (value === null || typeof value !== 'object') return JSON.stringify(value);
  if (value instanceof Date) return JSON.stringify(value.toISOString());
  if (Array.isArray(value)) return `[${value.map(canonicalJson).join(',')}]`;
  const keys = Object.keys(value)
    .filter((key) => value[key] !== undefined)
    .sort();
  return `{${keys.map((key) => `${JSON.stringify(key)}:${canonicalJson(value[key])}`).join(',')}}`;
}

const inputHash = (material) => sha256(canonicalJson(material));

/** Clave de idempotencia: un evento repetido para lo mismo colapsa en un solo trabajo. */
const idempotencyKey = ({ agent, agentVersion, subjectType, subjectId, subjectKey, inputHash: hash }) =>
  sha256([agent, agentVersion, subjectType, subjectId ?? '', subjectKey ?? '', hash].join('\u001f'));

/**
 * Huella de un objeto plano (filtros de finanzas). Debe coincidir con la clave de sujeto que usan
 * las lecturas de negocio: claves ordenadas, sin valores vacíos.
 */
function canonicalKey(value) {
  const entries = Object.entries(value ?? {})
    .filter(([, v]) => v !== undefined && v !== null && v !== '')
    .sort(([a], [b]) => (a < b ? -1 : 1));
  return sha256(JSON.stringify(entries));
}

const normalizeText = (text) =>
  String(text ?? '')
    .trim()
    .toLowerCase()
    .replace(/\s+/g, ' ');

/** Clave de una estimación de gasto: importe, moneda y escenario normalizado. */
const scenarioKey = ({ amount, currency, scenario }) =>
  sha256(canonicalJson({ amount: String(amount), currency, scenario: normalizeText(scenario) }));

/** Huella de un conjunto de ids (cláusulas vigentes, documentos…): sin importar el orden. */
const fingerprintIds = (ids) => sha256(canonicalJson([...ids].sort()));

module.exports = {
  canonicalJson,
  canonicalKey,
  fingerprintIds,
  idempotencyKey,
  inputHash,
  normalizeText,
  scenarioKey,
  sha256,
};
