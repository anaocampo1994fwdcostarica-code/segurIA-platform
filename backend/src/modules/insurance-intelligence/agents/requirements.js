/** Los faltantes los determina el código a partir de lo que el titular asoció. */
function splitRequirements(requirements, items, metadata) {
  const assigned = new Map();
  for (const item of items) {
    if (!assigned.has(item.requirementClauseId)) assigned.set(item.requirementClauseId, []);
    assigned.get(item.requirementClauseId).push(item.documentId);
  }
  const provided = [];
  const missing = [];
  for (const item of requirements) {
    const documents = (assigned.get(item.id) ?? []).map((id) => metadata.get(id)).filter(Boolean);
    const entry = { requirementClauseId: item.id, title: item.title, pageNumber: item.pageNumber, quote: item.text };
    if (documents.length) provided.push({ ...entry, document: documents[0], documents });
    else missing.push(entry);
  }
  return { provided, missing };
}

module.exports = { splitRequirements };
