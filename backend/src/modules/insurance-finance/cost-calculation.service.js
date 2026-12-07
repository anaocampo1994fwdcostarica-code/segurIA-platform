// CostAdvisor: cálculo determinista en céntimos enteros (ADR 0012 y 0022). La IA nunca calcula.
// Supuesto declarado: deducible → copago porcentual y fijo → tope. Cada póliza puede usar otro
// orden, por lo que el resultado es una estimación que debe confirmar la aseguradora.
const toCents = (value) => Math.round(Number(value) * 100);
const fromCents = (cents) => (cents / 100).toFixed(2);

function estimate({ currency, amount, deductible, copayPercent = 0, copayFixed = '0', limit = null }) {
  const total = toCents(amount);
  const deductibleApplied = Math.min(total, toCents(deductible));
  const afterDeductible = total - deductibleApplied;
  // El porcentaje admite dos decimales: se calcula en centésimas para no usar punto flotante.
  const percent = Math.round((afterDeductible * Math.round(copayPercent * 100)) / 10_000);
  const copay = Math.min(afterDeductible, percent + toCents(copayFixed));
  const beforeLimit = afterDeductible - copay;
  const estimated = limit === null ? beforeLimit : Math.min(beforeLimit, toCents(limit));
  return {
    currency,
    amount: fromCents(total),
    deductibleApplied: fromCents(deductibleApplied),
    copayApplied: fromCents(copay),
    excessOverLimit: fromCents(beforeLimit - estimated),
    estimatedInsurer: fromCents(estimated),
    estimatedOutOfPocket: fromCents(total - estimated),
  };
}

module.exports = { estimate };
