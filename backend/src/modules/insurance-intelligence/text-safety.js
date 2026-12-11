// Funciones puras de minimización, verificación de citas y control de salida.
const COMBINING = /\p{M}+/gu;
const stripAccents = (value) => value.normalize('NFD').replace(COMBINING, '');

/** Une una palabra partida con guion al final de línea; un «-» suelto (no aplica) se conserva. */
const dehyphenate = (value) => String(value).replace(/(?<=\p{L})-[ \t]*\n[ \t]*(?=\p{Ll})/gu, '');

/** Normalización común a ambos lados de una cita: Unicode, guiones de corte, espacios y mayúsculas. */
const normalize = (value) =>
  dehyphenate(value)
    .normalize('NFKC')
    // El texto no confiable viaja con «‹ ›»: se compara igual que el original.
    .replace(/‹/g, '<')
    .replace(/›/g, '>')
    .replace(/\s+/g, ' ')
    .trim()
    .toLowerCase();

const quoteMatches = (source, quote) => normalize(quote).length > 0 && normalize(source).includes(normalize(quote));

const escapeRegExp = (value) => value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

/** Minimización antes de enviar o guardar. No detecta nombres: solo se usan datos sintéticos. */
function redact(text, { policyNumber } = {}) {
  let result = String(text);
  if (policyNumber && policyNumber.length >= 4)
    result = result.replace(new RegExp(escapeRegExp(policyNumber), 'gi'), '[PÓLIZA]');
  return result
    .replace(/(?<![\p{L}\p{N}._%+-])[\p{L}\p{N}._%+-]{1,64}@[\p{L}\p{N}.-]{1,253}\.\p{L}{2,24}/gu, '[CORREO]')
    .replace(/\b\d-\d{4}-\d{4}\b/g, '[IDENTIFICACIÓN]')
    .replace(/(?<![\d.,])(?:\+?506[\s-]?)?[24678]\d{3}[\s-]\d{4}(?!\d|[.,]\d)/g, '[TELÉFONO]');
}

/** El contenido no confiable no puede abrir ni cerrar los delimitadores del prompt. */
const neutralize = (value) => String(value).replace(/</g, '‹').replace(/>/g, '›');

const FORBIDDEN =
  /(?<!\bno )(?<!\bno se )\b(garantiz\w*|garantia total|aprobad[oa]s?|se aprobara|queda aprobad\w*|diagnostic\w*|le pagaran|pagaremos|sin duda (?:esta|queda) cubiert\w*)\b/i;
const hasForbiddenLanguage = (value) => FORBIDDEN.test(stripAccents(String(value)));

/** Valor canónico: quita separadores de miles y ceros decimales, conserva los decimales. */
const canonical = (token) =>
  token
    .replace(/[.,\s](?=\d{3}(?!\d))/g, '')
    .replace(',', '.')
    .replace(/(\.\d*?)0+$/, '$1')
    .replace(/\.$/, '');
const numbersIn = (value) => (String(value).match(/\d+(?:(?:[.,]|[^\S\t](?=\d{3}(?!\d)))\d+)*/g) ?? []).map(canonical);

/** Toda cifra de la prosa generada debe constar en la evidencia citada. */
function numbersSupported(statement, evidence) {
  const allowed = new Set(evidence.flatMap(numbersIn));
  return numbersIn(statement).every((n) => allowed.has(n));
}

const STOPWORDS = new Set(
  'para pero como este esta estos estas cual cuales cuando donde poliza seguro cubre cubren cubierto cubierta cobertura tengo puedo sobre entre desde hasta tiene tienen incluye existe alguna algun'.split(
    ' ',
  ),
);
/** Raíces significativas para relacionar una pregunta con la evidencia (sin embeddings). */
const keywords = (value) =>
  new Set(
    stripAccents(String(value).toLowerCase())
      .split(/[^a-z0-9ñ]+/)
      .filter((word) => word.length >= 4 && !STOPWORDS.has(word))
      .map((word) => word.slice(0, 6)),
  );

module.exports = {
  dehyphenate,
  hasForbiddenLanguage,
  keywords,
  neutralize,
  normalize,
  numbersIn,
  numbersSupported,
  quoteMatches,
  redact,
  stripAccents,
};
