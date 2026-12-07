// Contexto autorizado y verificación de citas: existencia, autorización, versión y
// correspondencia literal. El modelo solo ve alias (C1, K1), nunca identificadores.
const clauses = require('../insurance-policies/clause.service');
const knowledge = require('../knowledge/knowledge.service');
const { keywords, quoteMatches } = require('./text-safety');

const MAX_ITEMS = 40;
const MAX_CHARS = 12_000;

const fromClause = (c, index) => ({
  ref: `C${index + 1}`,
  type: 'clause',
  id: c.id,
  kind: c.clauseType,
  title: c.title,
  text: c.quote,
  pageNumber: c.pageNumber,
  sectionRef: c.sectionRef,
  sourceUrl: null,
  verifiedAt: null,
});

const fromArticle = (a, index) => ({
  ref: `K${index + 1}`,
  type: 'knowledge',
  id: a.id,
  kind: 'knowledge',
  title: a.title,
  text: a.content.slice(0, 1500),
  pageNumber: null,
  sectionRef: a.source?.name ?? null,
  sourceUrl: a.source?.referenceUrl ?? null,
  verifiedAt: a.verifiedAt,
});

/** Solo cláusulas CONFIRMADAS de la versión propia y Knowledge publicado visible. */
async function buildEvidence(ctx, version, { types, question = '', withKnowledge = false, clauseIds } = {}) {
  const all = await clauses.listForVersion(ctx, version.policyId, version.versionId);
  let selected = all.filter((c) => c.confirmed && (!types || types.includes(c.clauseType)));
  if (clauseIds) selected = selected.filter((c) => clauseIds.includes(c.id));
  const wanted = keywords(question);
  const score = (text) => [...keywords(text)].filter((word) => wanted.has(word)).length;
  const items = selected.sort((a, b) => score(b.quote) - score(a.quote)).map(fromClause);
  if (withKnowledge) {
    const articles = await knowledge.listForContext(ctx, version);
    items.push(
      ...articles
        .filter((a) => score(`${a.title} ${a.content}`) > 0)
        .slice(0, 5)
        .map(fromArticle),
    );
  }
  let size = 0;
  return items.filter((item) => (size += item.text.length) <= MAX_CHARS).slice(0, MAX_ITEMS);
}

const describe = (items) => items.map((item) => `[${item.ref}] (${item.kind}) ${item.text}`).join('\n');

/** Devuelve las citas verificadas, o null si alguna no corresponde a la evidencia entregada. */
function verifyCitations(citations, evidence) {
  const byRef = new Map(evidence.map((item) => [item.ref, item]));
  const verified = [];
  for (const { ref, quote } of citations) {
    const source = byRef.get(ref);
    if (!source || !quoteMatches(source.text, quote)) return null;
    const { type, id, title, pageNumber, sectionRef, sourceUrl, verifiedAt } = source;
    verified.push({ ref, type, id, quote, title, pageNumber, sectionRef, sourceUrl, verifiedAt });
  }
  return verified;
}

module.exports = { buildEvidence, describe, verifyCitations };
