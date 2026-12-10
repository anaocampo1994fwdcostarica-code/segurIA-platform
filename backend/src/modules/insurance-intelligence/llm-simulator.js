// Modo de pruebas SIN modelo de IA: reglas deterministas sobre el propio texto recibido.
// Solo lo invoca deepseek.service; toda respuesta queda marcada como simulada.
const { keywords, stripAccents } = require('./text-safety');
const { decide } = require('./agent-simulator');
const { routeQuestion } = require('./agents/routing');

const HEADINGS = [
  ['coverage', /^cobertura\b/],
  ['exclusion', /^exclusion\b/],
  ['deductible', /^deducible\b/],
  ['copay', /^(copago|coaseguro)\b/],
  ['limit', /^limite\b/],
  ['requirement', /^requisito\b/],
  ['waiting_period', /^(periodo|plazo) de (espera|carencia)\b/],
];

function readClauses(pages) {
  const clauses = [];
  for (const { pageNumber, text } of pages) {
    for (const raw of text.split('\n')) {
      const line = raw.trim();
      const plain = stripAccents(line.toLowerCase());
      const match = HEADINGS.find(([, pattern]) => pattern.test(plain));
      if (!match || line.length < 20 || clauses.length >= 60) continue;
      const money = /\b(CRC|USD)\s?(\d+(?:\.\d{1,2})?)\b/.exec(line);
      const body = line.slice(line.indexOf(':') + 1).trim();
      clauses.push({
        clauseType: match[0],
        title: (body || line).slice(0, 80),
        sectionRef: null,
        pageNumber,
        quote: line.slice(0, 2000),
        amount: money ? Number(money[2]) : null,
        currency: money ? money[1] : null,
      });
    }
  }
  return clauses;
}

const quoteOf = (item) => ({ ref: item.ref, quote: item.text.slice(0, 500) });

function related(question, evidence) {
  // «Exclusión» clasifica la consulta, pero no prueba que una cláusula trate el tema concreto.
  // Una pregunta general («¿qué exclusiones tiene?») no trae otro tema: ahí la categoría sí vale.
  const all = keywords(question);
  // Pregunta general sin tema propio («¿qué cubre mi seguro?»): se resume lo recuperado del
  // tipo que pide la consulta, en vez de abstenerse por no hallar palabras en común.
  if (all.size === 0) {
    const { types } = routeQuestion(question);
    const general = evidence.filter((item) => item.kind !== 'knowledge' && (!types || types.includes(item.kind)));
    return general.slice(0, 4);
  }
  const topics = [...all].filter((word) => word !== 'exclus');
  const wanted = topics.length ? new Set(topics) : all;
  return evidence
    .map((item) => ({ item, score: [...keywords(item.text)].filter((word) => wanted.has(word)).length }))
    .filter(({ score }) => score > 0)
    .sort((a, b) => b.score - a.score)
    .slice(0, 4)
    .map(({ item }) => item);
}

function answer({ question, evidence }) {
  const matches = related(question, evidence);
  return {
    outcome: matches.length ? 'answered' : 'insufficient_info',
    points: matches.map((item) => ({
      statement: `${item.ref.startsWith('K') ? 'El material de consulta indica' : 'La póliza indica'}: ${item.text.slice(0, 500)}`,
      citations: [quoteOf(item)],
    })),
    notFound: matches.length ? [] : ['No se encontró un fragmento relacionado con la consulta.'],
    needsConfirmation: [],
  };
}

module.exports = { answer, decide, readClauses };
