// Relación entre una pregunta y las exclusiones citadas. Función pura, sin modelo.
// Solo es ESPECÍFICA cuando la persona nombra una situación concreta que la cláusula excluye.
// Compartir una palabra («accidente», «deporte») nunca basta: eso requiere revisión.
const { stripAccents } = require('./text-safety');

const plain = (value) =>
  stripAccents(String(value ?? '').toLowerCase())
    .replace(/\s+/g, ' ')
    .trim();

/**
 * [cómo lo pregunta la persona, cómo lo escribe la cláusula, calificativo de la cláusula]. Si la
 * cláusula califica el concepto («experimentales») y la pregunta no, no se concluye nada.
 */
const CONCEPTS = [
  [/(cirugia|operacion|tratamiento)s? (estetic|cosmetic)/, /(estetica|cosmetica|embellecimiento)/],
  [/bariatric|perdida de peso|bajar de peso|adelgaza|obesidad/, /bariatric|perdida de peso|obesidad/],
  [/fertilizacion|in vitro|inseminacion|reproduccion asistida/, /fertiliz|inseminacion|reproduccion asistida/],
  [/anticonceptiv/, /anticonceptiv/],
  [/vitaminas?|suplementos?/, /vitaminas|suplementos/],
  [/sin receta|venta libre/, /sin receta|venta libre/],
  [/experimental/, /experimental/],
  [/ortodoncia|frenillos/, /ortodoncia/],
  [/implantes? dental(es)?/, /implantes? dental/],
  [/anteojos|lentes de contacto/, /anteojos|lentes de contacto/],
  [/cirugia refractiva/, /cirugia refractiva/],
  [/aparatos? auditiv|audifonos? medicos?/, /aparatos auditivos/],
  [/quiroprac/, /quiroprac/],
  [/trasplante/, /trasplante/, /experimental|animal/],
  [/carreras?( \w+)? de velocidad/, /carreras de velocidad/],
  [/deportes? profesional/, /deportes profesionales/],
  [/suicid|autolesion/, /suicid|autolesion/],
  [/\bguerra\b|terrorismo/, /\bguerra\b|terrorismo/],
];

const EXCEPTION = /\b(?:salvo|excepto|a excepcion de|a menos que)\b/;
const NEGATION = new Set(['no', 'nunca', 'tampoco', 'sin', 'ni']);

/** Palabras que solo formulan la pregunta. Cualquier otra añade algo que la cláusula debe nombrar. */
const FILLER = new Set(
  (
    'a al como con cual cuando de del durante el en es esta estan este esto estoy hay la las le lo los me mi mis ' +
    'nos o para por puedo que se si sobre son su sus u un una unas unos voy y hola buenas buenos dias tardes gracias favor ' +
    'cobertura cubierta cubiertas cubierto cubiertos cubre cubren cubriria exclusion excluye excluyen incluye ' +
    'incluyen paga pagan pagaria reembolsa reembolsan poliza plan seguro ' +
    'comprar compra gasto gastos costo costos hacer hacerme realizarme necesito quiero ' +
    'tratamiento tratamientos'
  ).split(' '),
);

const words = (value) => value.match(/[a-z0-9]+/g) ?? [];
const singular = (word) => (word.length > 4 ? word.replace(/(es|s)$/, '') : word);

/**
 * La pregunta trata SOLO de lo excluido: quitado el concepto, no queda una negación ni una palabra
 * ajena a la cláusula. «Tengo obesidad, ¿me cubre una cirugía de vesícula?» no lo cumple.
 */
function onlyAboutConcept(question, concepts, clauseText) {
  const rest = words(
    concepts.reduce((text, [ask]) => text.replace(new RegExp(`\\w*(?:${ask.source})\\w*`, 'g'), ' '), question),
  );
  const written = new Set(words(clauseText.split(EXCEPTION)[0]).map(singular));
  // «Lesión por lentes de contacto» no es preguntar por los lentes, salvo que la cláusula trate de lesiones.
  if (/\b(accidentes?|lesion(es)?)\b/.test(clauseText)) written.add('lesion');
  return rest.every((word) => !NEGATION.has(word) && (FILLER.has(word) || written.has(singular(word))));
}

/** Lo que la cláusula deja a salvo («salvo…»): si la pregunta lo menciona, no se concluye nada. */
function exceptionMentioned(question, clause) {
  const exception = plain(clause).split(EXCEPTION)[1];
  if (!exception) return false;
  return (exception.match(/[a-zñ]{6,}/g) ?? [])
    .filter((word) => !['beneficio', 'cubierto', 'cubierta', 'contrate', 'indicado', 'expresamente'].includes(word))
    .some((word) => question.includes(word.slice(0, 6)));
}

/**
 * @param {string} message pregunta de la persona
 * @param {Array<{quote: string}>} exclusions cláusulas de exclusión del documento
 * @param {(clause) => boolean} isNear relación débil (palabra o servicio en común)
 * @returns {{specific: Array, ambiguous: Array, asked: RegExp[]}}
 */
function matchExclusions(message, exclusions, isNear) {
  const question = plain(message);
  const asked = CONCEPTS.filter(([ask]) => ask.test(question));
  const specific = [];
  const ambiguous = [];
  const near = [];
  for (const clause of exclusions) {
    const text = plain(clause.quote);
    const named = asked.filter(([, written]) => written.test(text));
    const conclusive =
      named.some(([, , qualifier]) => !qualifier?.test(text) || qualifier.test(question)) &&
      !exceptionMentioned(question, clause.quote) &&
      onlyAboutConcept(question, asked, text);
    if (named.length && conclusive) specific.push(clause);
    else if (named.length) ambiguous.push(clause);
    // Una palabra que solo aparece en la excepción («salvo… por accidente») no relaciona nada.
    else if (
      isNear({ ...clause, quote: clause.quote.split(/\b(?:salvo|excepto|a excepci[oó]n de|a menos que)\b/i)[0] })
    )
      near.push(clause);
  }
  // Primero lo que la persona nombró; después lo que solo comparte una palabra.
  ambiguous.push(...near);
  return { specific, ambiguous, asked: asked.map(([ask]) => ask) };
}

module.exports = { matchExclusions };
