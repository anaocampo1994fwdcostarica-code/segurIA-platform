// Verificación de citas: existencia en la evidencia de la ejecución y correspondencia literal.
// El modelo solo ve alias (C1, K1), nunca identificadores.
const { quoteMatches } = require('./text-safety');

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

module.exports = { verifyCitations };
