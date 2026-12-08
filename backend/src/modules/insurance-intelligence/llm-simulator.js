// Modo de pruebas SIN modelo de IA: reglas deterministas sobre el propio texto recibido.
// Solo lo invoca deepseek.service; toda respuesta queda marcada como simulada.
const { keywords, stripAccents } = require('./text-safety');
const { decide } = require('./agent-simulator');

const HEADINGS = [
  ['coverage', /^cobertura\b/],
  ['exclusion', /^exclusion\b/],
  ['deductible', /^deducible\b/],
  ['copay', /^copago\b/],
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
  const wanted = keywords(question);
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

function simulate(agent, input) {
  if (agent === 'policy_reader') {
    const clauses = readClauses(input.pages);
    return {
      summary: clauses.slice(0, 6).map((clause, index) => ({
        statement: clause.quote.slice(0, 400),
        clauseIndexes: [index],
      })),
      clauses,
    };
  }
  if (agent === 'cost_advisor') {
    return {
      explanation: [
        'La estimación aplica primero el deducible indicado, después el copago y por último el tope.',
        'Es un cálculo orientativo: la aseguradora determina el monto que corresponda.',
      ],
      citations: input.evidence.slice(0, 3).map(quoteOf),
    };
  }
  if (agent === 'document_check') {
    return {
      notes: input.evidence.slice(0, 10).map((item) => ({
        statement: `La póliza solicita: ${item.text.slice(0, 500)}`,
        citations: [quoteOf(item)],
      })),
    };
  }
  if (agent === 'financial_insights')
    return {
      summary:
        'Resumen informativo basado en los movimientos registrados; los cálculos se realizaron de forma determinista.',
      observations: [
        {
          statement: 'Los totales se muestran por moneda y período, sin conversión entre CRC y USD.',
          source: 'currencies',
        },
      ],
    };
  return answer(input);
}

module.exports = { answer, decide, readClauses, simulate };
