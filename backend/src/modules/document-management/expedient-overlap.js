// ¿Qué páginas originales aporta cada documento? Sirve para no repetirlas en el expediente de un
// reembolso cuando se asocian PDF consolidados junto a sus originales. Función pura.
const ALL = '*';

/**
 * Originales y páginas de un documento. `manifests` mapea cada consolidado propio a su manifiesto.
 * Un documento que no es consolidado aporta todas sus páginas.
 */
function sourcePages(documentId, manifests, into = new Map(), seen = new Set()) {
  const manifest = manifests.get(documentId);
  if (!manifest || seen.has(documentId)) {
    add(into, documentId, [ALL]);
    return into;
  }
  seen.add(documentId);
  for (const entry of manifest.documents) {
    const included = entry.pages.filter((page) => page.included);
    if (!included.length) continue;
    if (included.length === entry.pages.length) sourcePages(entry.documentId, manifests, into, seen);
    else
      add(
        into,
        entry.documentId,
        included.map((page) => page.sourcePage),
      );
  }
  return into;
}

function add(map, documentId, pages) {
  const set = map.get(documentId) ?? new Set();
  for (const page of pages) set.add(page);
  map.set(documentId, set);
}

/**
 * 'none': nada se repite. 'all': todo lo que aporta el candidato ya está. 'partial': se repite solo
 * una parte, así que excluirlo perdería páginas.
 */
function overlap(candidateId, includedIds, manifests) {
  const present = new Map();
  for (const id of includedIds) sourcePages(id, manifests, present);
  let shared = false;
  let missing = false;
  for (const [documentId, pages] of sourcePages(candidateId, manifests)) {
    const have = present.get(documentId);
    if (have) shared = true;
    if (!have || (!have.has(ALL) && [...pages].some((page) => !have.has(page)))) missing = true;
  }
  if (!shared) return 'none';
  return missing ? 'partial' : 'all';
}

module.exports = { overlap, sourcePages };
