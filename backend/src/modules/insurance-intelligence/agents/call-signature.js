// Firma canónica de una llamada a herramienta: dos llamadas con argumentos EQUIVALENTES
// (otro orden de claves, mayúsculas, acentos, espacios, puntuación de borde, lista en otro
// orden) producen la misma firma. Sirve para no repetir consultas ni ciclar sin progreso.
const { stripAccents } = require('../text-safety');

const EDGE_PUNCTUATION = /^[\s.,;:!?¿¡"'()[\]]+|[\s.,;:!?¿¡"'()[\]]+$/g;

const text = (value) => stripAccents(value).toLowerCase().replace(/\s+/g, ' ').replace(EDGE_PUNCTUATION, '');

function canonical(value) {
  if (typeof value === 'string') return text(value);
  if (typeof value === 'number' || typeof value === 'boolean') return String(value);
  if (Array.isArray(value)) {
    const items = value.map(canonical);
    // Un conjunto de textos no depende del orden en que se enumeró.
    return items.every((item) => typeof item === 'string') ? [...new Set(items)].sort() : items;
  }
  if (value && typeof value === 'object')
    return Object.fromEntries(
      Object.keys(value)
        .sort()
        .filter((key) => value[key] !== undefined && value[key] !== null)
        .map((key) => [key, canonical(value[key])]),
    );
  return null;
}

/** `tool.signature(args)` permite a una herramienta declarar qué argumentos cambian su resultado. */
const callSignature = (tool, args) =>
  `${tool.name}:${JSON.stringify(canonical(tool.signature ? tool.signature(args) : args))}`;

module.exports = { callSignature, canonical };
