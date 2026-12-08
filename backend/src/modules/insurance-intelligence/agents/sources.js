// Memoria semántica: fuentes vivas y autorizadas (cláusulas confirmadas y Knowledge publicado),
// recuperadas con PostgreSQL. Sin embeddings. Conservan procedencia, versión y vigencia.
const clauses = require('../../insurance-policies/clause.service');
const knowledge = require('../../knowledge/knowledge.service');
const { keywords, redact } = require('../text-safety');

const SHOWN_CHARS = 600;

// El texto verificable es exactamente el que se muestra al modelo: minimizado y recortado.
const fromClause = (c, version) => ({
  type: 'clause',
  id: c.id,
  kind: c.clauseType,
  title: c.title,
  text: redact(c.quote, version).slice(0, SHOWN_CHARS),
  pageNumber: c.pageNumber,
  sectionRef: c.sectionRef,
  sourceUrl: null,
  verifiedAt: null,
});

const fromArticle = (a, version) => ({
  type: 'knowledge',
  id: a.id,
  kind: 'knowledge',
  title: a.title,
  text: redact(a.content, version).slice(0, SHOWN_CHARS),
  pageNumber: null,
  sectionRef: a.source?.name ?? null,
  sourceUrl: a.source?.referenceUrl ?? null,
  verifiedAt: a.verifiedAt,
});

const score = (wanted, text) => [...keywords(text)].filter((word) => wanted.has(word)).length;

async function confirmedClauses(ctx, version, types) {
  const all = await clauses.listForVersion(ctx, version.policyId, version.versionId);
  return all.filter((c) => c.confirmed && (!types || types.includes(c.clauseType)));
}

async function searchClauses(ctx, version, { types, query = '', limit = 8 } = {}) {
  const wanted = keywords(query);
  const rows = await confirmedClauses(ctx, version, types);
  return rows
    .sort((a, b) => score(wanted, b.quote) - score(wanted, a.quote))
    .slice(0, limit)
    .map((c) => fromClause(c, version));
}

async function searchKnowledge(ctx, version, { query = '', limit = 4 } = {}) {
  const wanted = keywords(query);
  const articles = await knowledge.listForContext(ctx, version);
  return articles
    .filter((a) => score(wanted, `${a.title} ${a.content}`) > 0)
    .slice(0, limit)
    .map((a) => fromArticle(a, version));
}

/**
 * Fuentes actuales de unas referencias. Devuelve null si alguna ya no existe, no está
 * confirmada, cambió de visibilidad o pertenece a otra versión.
 */
async function liveSources(ctx, version, { clauseIds = [], articleIds = [] }) {
  if (clauseIds.length + articleIds.length === 0) return null;
  const rows = new Map((await confirmedClauses(ctx, version)).map((c) => [c.id, c]));
  const articles = articleIds.length ? await knowledge.listForContext(ctx, version) : [];
  const byArticle = new Map(articles.map((a) => [a.id, a]));
  const items = [
    ...[...clauseIds].sort().map((id) => rows.has(id) && fromClause(rows.get(id), version)),
    ...[...articleIds].sort().map((id) => byArticle.has(id) && fromArticle(byArticle.get(id), version)),
  ];
  return items.every(Boolean) ? items : null;
}

/** Lo que identifica el contenido de las fuentes para invalidar recuerdos. */
const signature = (items) => items.map((item) => [item.id, item.text]);

module.exports = { confirmedClauses, liveSources, searchClauses, searchKnowledge, signature };
