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

// Lenguaje prohibido: que la IA apruebe, garantice o diagnostique. Se detectan PROMESAS, no palabras:
// una póliza usa «diagnóstico ambulatorio», «continuidad aprobada por escrito» o «no garantiza el
// pago» y describirlo con esas palabras no es prometer nada. Una negación inmediata exime la frase.
const NEGATION_BEFORE =
  /(?:\bno(?: se)?(?: (?:puedo|podemos|puede|podria|podriamos|es posible|se puede))?|\bsin|\bni)\s+$/;
const PROMISE_PATTERNS = [
  /\b(?:garantiz\w*|garantia total)\b/g,
  /\bcobertura asegurada\b/g,
  /\bse aprobara\b/g,
  /\b(?:aprobamos|aprobaremos|aprobo|apruebo)\b/g,
  // «está aprobado», «queda(rá) aprobada», «es aprobado», «se encuentra aprobada su solicitud»: la IA no resuelve solicitudes.
  /\b(?:queda\w*|quedar\w+|esta|estan|estara\w*|sera\w*|es|son|fue\w*|ha sido|han sido|resulto|se encuentra\w*)\s+(?:\w+\s+){0,2}?aprobad[oa]s?\b/g,
  /^\W*aprobad[oa]s?\W*$/g,
  // «su reclamo aprobado»: se habla del caso de la persona, no de una regla de la póliza.
  /\bsus?\s+(?:\w+\s+){0,2}?(?:reclamo|reclamacion|tramite|solicitud|reembolso|pago|caso|gasto|cirugia|tratamiento|cobertura)s?\s+(?:ya\s+)?aprobad[oa]s?\b/g,
  // Promesas de pago o de cobertura firme.
  /\ble pagaran\b|\bpagaremos\b|\bse le pagara\w*|\brecibira\w* el (?:pago|reembolso)/g,
  /\b(?:sera|seran) (?:pagad|reembolsad)\w+/g,
  /\b(?:le )?confirmamos que (?:esta|queda|estan) (?:\w+\s+)?cubiert\w+/g,
  /\b(?:sin duda|definitivamente),?\s+(?:\w+\s+)?(?:esta|queda)\s+(?:\w+\s+)?cubiert\w*/g,
  // Diagnosticar a la persona: verbo en primera persona, «le diagnostica…», «su diagnóstico es…», «usted está diagnosticado».
  /\bdiagnosticamos\b|\bdiagnosticaremos\b|\ble diagnostic\w*/g,
  /\b(?:su|mi|tu|nuestro)\s+diagnostico\b/g,
  /\bel diagnostico (?:es|sera|seria|indica|corresponde)\b/g,
  /\b(?:tiene|presenta|padece|sufre)\s+(?:un\s+|el\s+)?diagnostico\b/g,
  /\b(?:usted|ud)\s+(?:esta\s+|fue\s+|ha sido\s+)?diagnosticad[oa]\b|\b(?:fue|ha sido|esta)\s+diagnosticad[oa]s?\s+con\b/g,
];
const flagged = (text) =>
  PROMISE_PATTERNS.some((pattern) =>
    [...text.matchAll(pattern)].some(
      (match) => !NEGATION_BEFORE.test(text.slice(Math.max(0, match.index - 30), match.index)),
    ),
  );
function hasForbiddenLanguage(value) {
  const raw = String(value).normalize('NFC').toLowerCase();
  if (flagged(stripAccents(raw))) return true;
  // «diagnostico» sin tilde es el verbo («yo diagnostico»); el sustantivo lleva tilde.
  return [...raw.matchAll(/\bdiagnostico\b/g)].some(
    (match) => !NEGATION_BEFORE.test(raw.slice(Math.max(0, match.index - 30), match.index)),
  );
}

/** Valor canónico: quita separadores de miles y ceros decimales, conserva los decimales. */
const canonical = (token) =>
  token
    .replace(/[.,\s](?=\d{3}(?!\d))/g, '')
    .replace(',', '.')
    .replace(/(\.\d*?)0+$/, '$1')
    .replace(/\.$/, '');
const numbersIn = (value) => (String(value).match(/\d+(?:(?:[.,]|[^\S\t](?=\d{3}(?!\d)))\d+)*/g) ?? []).map(canonical);

// «cláusula 15», «sección 3.2», «página 5»: remiten a la estructura del documento y no son importes.
// Solo palabras estrictamente estructurales, y nunca si el número parece un importe (miles con
// separador, moneda, «mil/millones», «%»).
const STRUCTURAL_REFERENCE =
  /\b(?:clausula|seccion|articulo|numeral|capitulo|pagina|pag)s?\.?\s+(\d+(?:[.,]\d+)*)(\s*(?:mil\b|millon|%|usd|dolar|colon|crc|₡)?)/g;
const AMOUNT_LIKE = /^\d{1,3}(?:[.,]\d{3})+$/;
// «12 millones», «600 mil»: el mismo importe que la evidencia escribe con todos sus ceros. Solo decimales
// con coma y de 1 o 2 cifras: «1.500 millones» usa el punto como miles y NO se convierte.
const SPOKEN_AMOUNT = /(?<![\d.,])(\d+(?:,\d{1,2})?)\s+(millones|millon|mil)\b/g;
function plainAmounts(text) {
  return stripAccents(String(text))
    .toLowerCase()
    .replace(STRUCTURAL_REFERENCE, (whole, number, after) => (AMOUNT_LIKE.test(number) || after.trim() ? whole : ' '))
    .replace(SPOKEN_AMOUNT, (_, amount, scale) =>
      String(Math.round(Number(amount.replace(',', '.')) * (scale === 'mil' ? 1e3 : 1e6))),
    );
}

/** Cifras de la prosa generada que NO constan en la evidencia (escrita con números o con palabras). */
function unsupportedNumbers(statement, evidence) {
  const allowed = new Set(evidence.flatMap((text) => [...numbersIn(text), ...numbersIn(plainAmounts(text))]));
  return numbersIn(plainAmounts(statement)).filter((n) => !allowed.has(n));
}

/** Toda cifra de la prosa generada debe constar en la evidencia citada (escrita con números o con palabras). */
function numbersSupported(statement, evidence) {
  return unsupportedNumbers(statement, evidence).length === 0;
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
  unsupportedNumbers,
  quoteMatches,
  redact,
  stripAccents,
};
