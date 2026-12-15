// Estado de cada dato leído: confirmado si coincide con una cláusula confirmada vigente de su página.
// Una lectura confirmada anterior nunca oculta datos nuevos: solo cambia su rótulo.
const { normalize, numbersIn } = require('./text-safety');

function confirmationOf(current) {
  const isConfirmed = (page, quote) => {
    const wanted = normalize(quote);
    const numbers = numbersIn(quote);
    return current.some((clause) => {
      if (clause.pageNumber !== page) return false;
      const stored = normalize(clause.quote);
      if (stored.includes(wanted)) return true;
      const known = new Set(numbersIn(clause.quote));
      return wanted.includes(stored) && stored.length >= wanted.length * 0.8 && numbers.every((n) => known.has(n));
    });
  };
  /** Copia del valor con `confirmation` en todo objeto que cite una página. */
  const annotate = (value) => {
    if (Array.isArray(value)) return value.map(annotate);
    if (!value || Object.getPrototypeOf(value) !== Object.prototype) return value;
    const copy = Object.fromEntries(Object.entries(value).map(([key, item]) => [key, annotate(item)]));
    const page = value.page ?? value.pageNumber;
    if (typeof page === 'number' && typeof value.quote === 'string')
      copy.confirmation = isConfirmed(page, value.quote) ? 'confirmed' : 'pending';
    return copy;
  };
  return { isConfirmed, annotate };
}

module.exports = { confirmationOf };
