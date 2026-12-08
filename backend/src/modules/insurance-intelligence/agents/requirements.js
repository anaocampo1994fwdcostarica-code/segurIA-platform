/** Los faltantes los determina el código a partir de lo que el titular asoció. */
function splitRequirements(requirements, items, metadata) {
  const assigned = new Map(items.map((item) => [item.requirementClauseId, item.documentId]));
  const provided = [];
  const missing = [];
  for (const item of requirements) {
    const document = metadata.get(assigned.get(item.id));
    const entry = { requirementClauseId: item.id, title: item.title, pageNumber: item.pageNumber, quote: item.text };
    if (document) provided.push({ ...entry, document });
    else missing.push(entry);
  }
  return { provided, missing };
}

module.exports = { splitRequirements };
